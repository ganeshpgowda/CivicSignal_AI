"""CivicSignal AI — Measurable Accuracy & Validation Harness.

Computes genuine, reproducible metrics without fabricating AI results:
1. Image classification evaluation (only when labelled dataset + CLIP runtime exist).
2. Duplicate detection Precision / Recall / F1 over a hand-labelled 12-pair test suite.
3. Geospatial Haversine & coordinate privacy generalization error checks.

Run from backend/:
    .\\.venv\\Scripts\\python.exe scripts\\evaluate_system.py
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.intelligence.cv_classifier import INFRASTRUCTURE_PROMPTS, _try_load_clip, analyze_infrastructure_image
from app.intelligence.duplicate_detection import find_duplicates, haversine_meters
from app.schemas import DuplicateRequest, ReportRecord
from app.services.report_service import generalize_coord

IMAGE_DATASET_DIR = BACKEND_DIR / "evaluation" / "image_dataset"

# Hand-labelled duplicate detection benchmark pairs (expected_match: True/False)
LABELED_DUPLICATE_PAIRS: list[dict[str, Any]] = [
    {
        "name": "nearby_identical_pothole",
        "expected_match": True,
        "query": dict(title="Deep pothole near MG Road Metro", description="Large pothole in left lane near exit B", category="pothole", latitude=12.9756, longitude=77.6066, image_hash=None),
        "candidate": ReportRecord(id="C1", tracking_code="CS-C1", title="Deep pothole near MG Road Metro", description="Large pothole in left lane near exit B", category="pothole", latitude=12.9754, longitude=77.6065, image_hash=None),
    },
    {
        "name": "nearby_paraphrased_same_issue",
        "expected_match": True,
        "query": dict(title="Road crater outside metro gate", description="Bikes swerving around deep asphalt hole", category="pothole", latitude=12.9756, longitude=77.6066, image_hash=None),
        "candidate": ReportRecord(id="C2", tracking_code="CS-C2", title="Deep pothole near metro exit", description="Two-wheelers swerving around road cavity", category="pothole", latitude=12.9751, longitude=77.6062, image_hash=None),
    },
    {
        "name": "nearby_same_image_different_text",
        "expected_match": True,
        "query": dict(title="Broken road surface", description="Urgent patch needed near shop", category="pothole", latitude=12.9756, longitude=77.6066, image_hash="a5a5c3c3f0f01234"),
        "candidate": ReportRecord(id="C3", tracking_code="CS-C3", title="Hazardous asphalt depression", description="Commuters slowing down sharply", category="pothole", latitude=12.9755, longitude=77.6065, image_hash="a5a5c3c3f0f01234"),
    },
    {
        "name": "distant_exact_same_text_same_cat",
        "expected_match": True,
        "query": dict(title="Continuous water main leak flooding footpath", description="Clean drinking water gushing from cracked valve", category="water_leak", latitude=13.0600, longitude=77.6412, image_hash=None),
        "candidate": ReportRecord(id="C4", tracking_code="CS-C4", title="Continuous water main leak flooding footpath", description="Clean drinking water gushing from cracked valve", category="water_leak", latitude=12.9718, longitude=77.6412, image_hash=None),
    },
    {
        "name": "distant_same_image_same_cat",
        "expected_match": True,
        "query": dict(title="Overflowing bin", description="Trash piled near wall", category="garbage", latitude=13.0400, longitude=77.6245, image_hash="0f0f0f0f0f0f0f0f"),
        "candidate": ReportRecord(id="C5", tracking_code="CS-C5", title="Market waste dump", description="Rotting bags blocking drain", category="garbage", latitude=12.9345, longitude=77.6245, image_hash="0f0f0f0f0f0f0f0f"),
    },
    {
        "name": "missing_coords_identical_text",
        "expected_match": True,
        "query": dict(title="Burst pipe flooding road", description="Heavy water flow near school entrance", category="water_leak", latitude=None, longitude=None, image_hash=None),
        "candidate": ReportRecord(id="C6", tracking_code="CS-C6", title="Burst pipe flooding road", description="Heavy water flow near school entrance", category="water_leak", latitude=None, longitude=None, image_hash=None),
    },
    {
        "name": "same_location_different_category_and_text",
        "expected_match": False,
        "query": dict(title="Broken streetlight pole dark road", description="Bulb off since last night", category="streetlight", latitude=12.9756, longitude=77.6066, image_hash="0000000000000000"),
        "candidate": ReportRecord(id="C7", tracking_code="CS-C7", title="Overflowing market waste bin", description="Stray dogs scattering garbage", category="garbage", latitude=12.9756, longitude=77.6066, image_hash="ffffffffffffffff"),
    },
    {
        "name": "distant_unrelated_issues",
        "expected_match": False,
        "query": dict(title="Damaged park bench railing", description="Loose wooden slats on jogging loop", category="public_infra", latitude=12.9100, longitude=77.5929, image_hash=None),
        "candidate": ReportRecord(id="C8", tracking_code="CS-C8", title="Water pipe leakage", description="Valve flooding pedestrian crossing", category="water_leak", latitude=12.9950, longitude=77.6412, image_hash=None),
    },
    {
        "name": "beyond_750m_same_cat_different_text",
        "expected_match": False,
        "query": dict(title="Cracked speed breaker hump", description="Paint faded near hospital turn", category="pothole", latitude=12.9860, longitude=77.6066, image_hash=None),
        "candidate": ReportRecord(id="C9", tracking_code="CS-C9", title="Deep pothole near metro", description="Left lane hazard after bus bay", category="pothole", latitude=12.9756, longitude=77.6066, image_hash=None),
    },
    {
        "name": "different_images_same_cat_far",
        "expected_match": False,
        "query": dict(title="Broken pavement tiles", description="Pedestrians tripping outside shop", category="public_infra", latitude=13.0200, longitude=77.6000, image_hash="0000000000000000"),
        "candidate": ReportRecord(id="C10", tracking_code="CS-C10", title="Bent bus stop railing", description="Loose iron handrail near gate", category="public_infra", latitude=12.9400, longitude=77.6400, image_hash="ffffffffffffffff"),
    },
    {
        "name": "missing_coords_unrelated_text",
        "expected_match": False,
        "query": dict(title="Dark lane near temple", description="Three LED lamps flickering", category="streetlight", latitude=None, longitude=None, image_hash=None),
        "candidate": ReportRecord(id="C11", tracking_code="CS-C11", title="Storm drain overflowing", description="Plastic bags clogging grate", category="garbage", latitude=None, longitude=None, image_hash=None),
    },
    {
        "name": "corrupt_hash_far_different_text",
        "expected_match": False,
        "query": dict(title="Loose signboard frame", description="Metal frame tilting in wind", category="public_infra", latitude=12.9900, longitude=77.5900, image_hash="not-hex"),
        "candidate": ReportRecord(id="C12", tracking_code="CS-C12", title="Fallen tree branch", description="Blocking narrow footpath lane", category="public_infra", latitude=12.9300, longitude=77.6400, image_hash="also-bad"),
    },
]


def evaluate_duplicate_detection() -> dict[str, Any]:
    tp = fp = tn = fn = 0
    details: list[dict[str, Any]] = []

    for case in LABELED_DUPLICATE_PAIRS:
        res = find_duplicates(
            DuplicateRequest(
                **case["query"],
                existing_reports=[case["candidate"]],
            )
        )
        predicted = len(res["matches"]) > 0
        expected = bool(case["expected_match"])
        if predicted and expected:
            tp += 1
        elif predicted and not expected:
            fp += 1
        elif not predicted and not expected:
            tn += 1
        else:
            fn += 1

        details.append(
            {
                "case": case["name"],
                "expected": expected,
                "predicted": predicted,
                "correct": predicted == expected,
                "combined_score": res["matches"][0]["combined_score"] if res["matches"] else 0.0,
            }
        )

    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    accuracy = (tp + tn) / len(LABELED_DUPLICATE_PAIRS)

    return {
        "total_pairs": len(LABELED_DUPLICATE_PAIRS),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "accuracy": round(accuracy, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "details": details,
    }


def evaluate_geospatial_accuracy() -> dict[str, Any]:
    # Known reference: MG Road Metro (12.9756, 77.6066) vs Church St Signal (12.9742, 77.6054)
    d_zero = haversine_meters(12.9756, 77.6066, 12.9756, 77.6066)
    d_mg_church = haversine_meters(12.9756, 77.6066, 12.9742, 77.6054)
    # Theoretical 1° latitude arc ~ 111,195 m
    d_one_deg_lat = haversine_meters(12.0, 77.0, 13.0, 77.0)
    # Max coordinate generalization displacement at Bengaluru latitude (round to 3 decimals => <= 0.0005 deg per axis)
    max_gen_error_m = haversine_meters(12.9750, 77.6060, generalize_coord(12.97549), generalize_coord(77.60649))

    return {
        "identity_distance_m": d_zero,
        "mg_road_to_church_st_m": d_mg_church,
        "one_degree_latitude_m": d_one_deg_lat,
        "one_degree_lat_error_pct": round(abs(d_one_deg_lat - 111195.0) / 111195.0 * 100.0, 3),
        "max_citizen_generalization_offset_m": max_gen_error_m,
        "wgs84_valid": d_zero == 0 and 150 <= d_mg_church <= 260 and max_gen_error_m <= 100,
    }


def evaluate_image_classification() -> dict[str, Any]:
    if _try_load_clip() is None:
        return {
            "status": "not_measured",
            "reason": "Optional CLIP runtime (torch + transformers) is not installed in backend/.venv.",
            "dataset_dir": str(IMAGE_DATASET_DIR),
        }

    labels = [label for label, _ in INFRASTRUCTURE_PROMPTS]
    samples: list[tuple[str, Path]] = []
    for label in labels:
        folder = IMAGE_DATASET_DIR / label
        if folder.is_dir():
            for p in folder.iterdir():
                if p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}:
                    samples.append((label, p))

    if not samples:
        return {
            "status": "not_measured",
            "reason": "CLIP is available, but no labelled test images were found in evaluation/image_dataset/.",
            "dataset_dir": str(IMAGE_DATASET_DIR),
        }

    confusion: dict[str, dict[str, int]] = {
        lbl: {pred: 0 for pred in labels} for lbl in labels
    }
    correct = 0
    for truth, img_path in samples:
        res = analyze_infrastructure_image(img_path.read_bytes())
        pred = res["predictions"][0]["label"] if res["predictions"] else "other_scene"
        if pred not in confusion[truth]:
            pred = "other_scene"
        confusion[truth][pred] += 1
        if pred == truth:
            correct += 1

    return {
        "status": "measured",
        "total_images": len(samples),
        "accuracy": round(correct / len(samples), 4),
        "confusion_matrix": confusion,
    }


def run_all_evaluations() -> dict[str, Any]:
    return {
        "image_classification": evaluate_image_classification(),
        "duplicate_detection": evaluate_duplicate_detection(),
        "geospatial_validation": evaluate_geospatial_accuracy(),
    }


if __name__ == "__main__":
    print(json.dumps(run_all_evaluations(), indent=2))
