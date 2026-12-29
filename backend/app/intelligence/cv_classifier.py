"""P2a: Modular AI Image Intelligence service.

Model evaluation & selection:
- Primary optional model: openai/clip-vit-base-patch32 (MIT License)
  - Size: ~605 MB (FP32) / ~300 MB (FP16 on CUDA) — fits comfortably in 6 GB VRAM.
  - CPU fallback: supported automatically when CUDA is unavailable.
  - Why zero-shot CLIP: standard ImageNet CNNs do NOT include pothole, water leak,
    broken streetlight, or overflowing garbage classes. CLIP compares uploaded photos
    against explicit visual prompts for our target infrastructure categories PLUS an
    'unrelated scene' rejection prompt so non-infrastructure photos return 'uncertain'
    instead of forced false positives.
- Runtime honesty guarantee:
  - When torch/transformers are not installed (or ENABLE_CLIP_VISION is false),
    returns status='unavailable' with predictions=[] — NEVER fabricates predictions.
  - Reuses existing analyze_image_bytes() for real local image-quality metrics.
"""

from __future__ import annotations

import io
import os
from typing import Any, Literal

from PIL import Image

from app.intelligence.image_analysis import analyze_image_bytes

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB
CONFIDENCE_THRESHOLD = 0.35
CLIP_MODEL_ID = os.getenv("VISION_MODEL_ID", "openai/clip-vit-base-patch32")

# Zero-shot prompt mapping (explicitly documents what prompts are evaluated)
INFRASTRUCTURE_PROMPTS: list[tuple[str, str]] = [
    ("pothole", "a road surface with a deep pothole or crater in asphalt"),
    ("damaged_road", "a cracked, broken, or rutted asphalt road surface"),
    ("garbage", "overflowing garbage bins, piles of street waste, or illegal litter dumping"),
    ("streetlight", "a broken, damaged, or unlit street light pole along a road"),
    ("water_leak", "a leaking water pipe, burst main, or water flooding onto a street or footpath"),
    ("other_scene", "an unrelated indoor room, portrait, document, or normal street without damage"),
]

# Lazy singleton cache so the model loads at most once per process
_CLIP_MODEL: Any = None
_CLIP_PROCESSOR: Any = None
_CLIP_DEVICE: str = "cpu"


def _is_clip_enabled() -> bool:
    return os.getenv("ENABLE_CLIP_VISION", "true").strip().lower() in ("1", "true", "yes")


def _try_load_clip() -> tuple[Any, Any, str] | None:
    """Loads openai/clip-vit-base-patch32 lazily if torch + transformers are installed."""
    global _CLIP_MODEL, _CLIP_PROCESSOR, _CLIP_DEVICE
    if not _is_clip_enabled():
        return None
    if _CLIP_MODEL is not None and _CLIP_PROCESSOR is not None:
        return _CLIP_MODEL, _CLIP_PROCESSOR, _CLIP_DEVICE

    try:
        import torch  # type: ignore
        from transformers import CLIPModel, CLIPProcessor  # type: ignore
    except ImportError:
        return None

    device = "cuda" if torch.cuda.is_available() else "cpu"
    processor = CLIPProcessor.from_pretrained(CLIP_MODEL_ID)
    model = CLIPModel.from_pretrained(CLIP_MODEL_ID).to(device)
    model.eval()

    _CLIP_MODEL = model
    _CLIP_PROCESSOR = processor
    _CLIP_DEVICE = device
    return model, processor, device


def validate_image_bytes(image_bytes: bytes) -> tuple[Image.Image, str]:
    """Validates actual binary image content, format (JPEG/PNG/WEBP), and 5 MB limit."""
    if not image_bytes:
        raise ValueError("Uploaded image file is empty.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise OverflowError("Image exceeds the 5 MB maximum upload size.")

    try:
        with Image.open(io.BytesIO(image_bytes)) as probe:
            probe.verify()
        image = Image.open(io.BytesIO(image_bytes))
        fmt = (image.format or "").upper()
        rgb = image.convert("RGB")
    except Exception as exc:
        raise ValueError("Uploaded file is not a valid image.") from exc

    if fmt not in ALLOWED_FORMATS:
        raise ValueError(
            f"Unsupported image format '{fmt}'. Allowed formats: JPEG, PNG, WEBP."
        )
    return rgb, fmt


def _run_clip_inference(image: Image.Image) -> list[dict[str, Any]]:
    """Runs zero-shot CLIP scoring. Returns None-equivalent via RuntimeError if unavailable."""
    loaded = _try_load_clip()
    if loaded is None:
        raise LookupError(
            "Local CLIP vision runtime (torch + transformers) is not installed in this environment."
        )

    import torch  # type: ignore

    model, processor, device = loaded
    labels = [label for label, _ in INFRASTRUCTURE_PROMPTS]
    texts = [prompt for _, prompt in INFRASTRUCTURE_PROMPTS]

    inputs = processor(text=texts, images=image, return_tensors="pt", padding=True).to(device)
    with torch.no_grad():
        outputs = model(**inputs)
        probs = outputs.logits_per_image.softmax(dim=1).squeeze(0).tolist()

    scored = [
        {"label": label, "confidence": round(float(prob), 4)}
        for label, prob in zip(labels, probs)
    ]
    scored.sort(key=lambda item: item["confidence"], reverse=True)
    return scored


def analyze_infrastructure_image(image_bytes: bytes) -> dict[str, Any]:
    """Runs validated image-quality inspection + optional local zero-shot CLIP classification.

    Never fabricates predictions. Returns clear status:
    - 'success': model returned infrastructure prediction >= CONFIDENCE_THRESHOLD
    - 'uncertain': model ran, but output was empty, low-confidence, or matched 'other_scene'
    - 'unavailable': optional ML runtime (torch/transformers) is not installed or disabled
    - 'error': inference raised an unexpected runtime error
    """
    rgb_image, img_format = validate_image_bytes(image_bytes)
    quality_raw = analyze_image_bytes(image_bytes)

    quality = {
        "width": quality_raw["width"],
        "height": quality_raw["height"],
        "format": img_format,
        "sharpness_score": quality_raw["sharpness_score"],
        "is_blurry": quality_raw["is_blurry"],
        "brightness": quality_raw["brightness"],
        "exposure_label": quality_raw["exposure_label"],
        "edge_density": quality_raw["edge_density"],
        "perceptual_hash": quality_raw["perceptual_hash"],
        "visual_notes": quality_raw["visual_notes"],
    }

    status: Literal["success", "uncertain", "unavailable", "error"]
    try:
        raw_predictions = _run_clip_inference(rgb_image)
    except LookupError as exc:
        return {
            "status": "unavailable",
            "model": CLIP_MODEL_ID,
            "predictions": [],
            "quality": quality,
            "explanation": (
                f"{exc} Image quality inspection succeeded; you may continue submitting "
                "your report manually."
            ),
            "requires_human_review": True,
        }
    except Exception:
        return {
            "status": "error",
            "model": CLIP_MODEL_ID,
            "predictions": [],
            "quality": quality,
            "explanation": (
                "Vision inference encountered an unexpected error. "
                "You may continue submitting your report manually."
            ),
            "requires_human_review": True,
        }

    if not raw_predictions:
        return {
            "status": "uncertain",
            "model": CLIP_MODEL_ID,
            "predictions": [],
            "quality": quality,
            "explanation": "Model returned no predictions for this image. Manual review required.",
            "requires_human_review": True,
        }

    top = raw_predictions[0]
    infra_predictions = [p for p in raw_predictions if p["label"] != "other_scene"][:3]

    if top["label"] == "other_scene" or top["confidence"] < CONFIDENCE_THRESHOLD:
        status = "uncertain"
        explanation = (
            "The model could not reliably identify infrastructure damage in this image "
            f"(top visual match: '{top['label']}' at {round(top['confidence'] * 100)}%). "
            "Human review is required."
        )
    else:
        status = "success"
        explanation = (
            f"Model detected visual features consistent with '{top['label'].replace('_', ' ')}' "
            f"({round(top['confidence'] * 100)}% confidence). This is a visual possibility only "
            "and requires human verification."
        )

    return {
        "status": status,
        "model": CLIP_MODEL_ID,
        "predictions": infra_predictions,
        "quality": quality,
        "explanation": explanation,
        "requires_human_review": True,
    }
