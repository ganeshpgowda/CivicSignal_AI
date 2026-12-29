from __future__ import annotations

import io

from PIL import Image

from app.intelligence.duplicate_detection import find_duplicates, haversine_meters
from app.intelligence.image_analysis import analyze_image_bytes, hash_similarity
from app.intelligence.priority_engine import calculate_priority
from app.intelligence.recurring_issues import detect_recurring_hotspots
from app.intelligence.text_analysis import analyze_report_text
from app.schemas import DuplicateRequest, PriorityRequest, ReportRecord


def _make_sample_image_bytes(color: tuple[int, int, int] = (120, 120, 120)) -> bytes:
    img = Image.new("RGB", (64, 64), color=color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_haversine_distance() -> None:
    # MG Road Metro Exit B to Church Street signal (~210m)
    dist = haversine_meters(12.9756, 77.6066, 12.9742, 77.6054)
    assert 150 <= dist <= 260


def test_image_analysis_and_hash_similarity() -> None:
    raw = _make_sample_image_bytes((40, 40, 40))
    res = analyze_image_bytes(raw)
    assert res["width"] == 64
    assert res["height"] == 64
    assert res["exposure_label"] == "dark"
    assert len(res["perceptual_hash"]) == 16
    assert hash_similarity(res["perceptual_hash"], res["perceptual_hash"]) == 1.0


def test_text_analysis_extracts_category_and_urgency() -> None:
    res = analyze_report_text(
        "Burst water pipe flooding road",
        "Clean water is gushing near school gate and urgent valve shutoff is needed.",
    )
    assert res["suggested_category"] == "water_leak"
    assert "burst" in res["urgency_signals"]
    assert len(res["keywords"]) > 0


def test_duplicate_detection_finds_nearby_match() -> None:
    existing = [
        ReportRecord(
            id="REP-1",
            tracking_code="CS-1",
            title="Deep pothole near metro exit",
            description="Large pothole causing two-wheelers to swerve.",
            category="pothole",
            latitude=12.9756,
            longitude=77.6066,
            image_hash="0000ffff0000ffff",
        )
    ]
    req = DuplicateRequest(
        title="Large pothole at metro exit",
        description="Two-wheelers swerving around deep pothole.",
        category="pothole",
        latitude=12.9748,
        longitude=77.6061,
        image_hash="0000ffff0000ffff",
        existing_reports=existing,
    )
    res = find_duplicates(req)
    assert len(res["matches"]) == 1
    assert res["matches"][0]["report_id"] == "REP-1"
    assert res["matches"][0]["image_similarity"] == 1.0


def test_recurring_hotspot_detection() -> None:
    reports = [
        ReportRecord(
            id="R1",
            title="Pothole A",
            description="Crack",
            category="pothole",
            latitude=12.9756,
            longitude=77.6066,
            ward="Ward 111",
        ),
        ReportRecord(
            id="R2",
            title="Pothole B",
            description="Deep rut",
            category="pothole",
            latitude=12.9745,
            longitude=77.6058,
            ward="Ward 111",
        ),
        ReportRecord(
            id="R3",
            title="Far Bench",
            description="Broken wood",
            category="public_infra",
            latitude=12.9100,
            longitude=77.6500,
            ward="Ward 99",
        ),
    ]
    res = detect_recurring_hotspots(reports, radius_meters=400, min_samples=2)
    assert res["total_clustered_reports"] == 2
    assert len(res["clusters"]) == 1
    assert res["clusters"][0]["top_category"] == "pothole"


def test_explainable_priority_engine() -> None:
    res = calculate_priority(
        PriorityRequest(
            title="Burst pipe flooding school crossing",
            description="Urgent water leak near primary school entrance.",
            category="water_leak",
            nearby_open_count=2,
            elapsed_hours=10,
            near_critical_facility=True,
        )
    )
    assert res["score"] >= 80
    assert res["level"] == "critical"
    assert res["human_review_required"] is True
    assert len(res["factors"]) == 5
