"""Module 10: Local Image Analysis using OpenCV + ImageHash (Pillow fallback).

Performs honest, explainable visual pattern & quality analysis to assist human
administrators reviewing uploaded infrastructure photographs. Does NOT fabricate
deep-learning classification claims.
"""

from __future__ import annotations

import io
from typing import Any

import numpy as np
from PIL import Image

try:
    import cv2  # type: ignore

    HAS_OPENCV = True
except ImportError:
    cv2 = None
    HAS_OPENCV = False

try:
    import imagehash  # type: ignore

    HAS_IMAGEHASH = True
except ImportError:
    imagehash = None
    HAS_IMAGEHASH = False


def compute_dhash(image: Image.Image, hash_size: int = 8) -> str:
    """Computes a perceptual difference hash (dHash) for duplicate comparison."""
    if HAS_IMAGEHASH:
        return str(imagehash.dhash(image, hash_size=hash_size))

    # Pure Pillow/NumPy fallback dHash (64-bit hex string)
    gray = image.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    pixels = np.asarray(gray, dtype=np.int16)
    diff = pixels[:, 1:] > pixels[:, :-1]
    bits = diff.flatten()
    hex_chars = []
    for i in range(0, len(bits), 4):
        nibble = int("".join("1" if b else "0" for b in bits[i : i + 4]), 2)
        hex_chars.append(f"{nibble:x}")
    return "".join(hex_chars)


def hash_similarity(hash_a: str, hash_b: str) -> float:
    """Returns normalized similarity [0.0, 1.0] between two hex perceptual hashes."""
    if not hash_a or not hash_b or len(hash_a) != len(hash_b):
        return 0.0
    try:
        int_a = int(hash_a, 16)
        int_b = int(hash_b, 16)
    except ValueError:
        return 0.0
    xor_val = int_a ^ int_b
    hamming_distance = xor_val.bit_count()
    total_bits = len(hash_a) * 4
    return round(max(0.0, 1.0 - (hamming_distance / total_bits)), 3)


def analyze_image_bytes(image_bytes: bytes) -> dict[str, Any]:
    """Runs OpenCV visual quality & pattern inspection on uploaded image bytes."""
    image = Image.open(io.BytesIO(image_bytes))
    img_format = image.format or "UNKNOWN"
    rgb_image = image.convert("RGB")
    width, height = rgb_image.size
    rgb_array = np.asarray(rgb_image)

    # Dominant average color (fast & deterministic)
    mean_rgb = rgb_array.reshape(-1, 3).mean(axis=0)
    dominant_rgb = [int(round(c)) for c in mean_rgb]

    phash = compute_dhash(rgb_image)

    if HAS_OPENCV:
        gray = cv2.cvtColor(rgb_array, cv2.COLOR_RGB2GRAY)
        sharpness_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        edges = cv2.Canny(gray, 100, 200)
        edge_density = float(np.count_nonzero(edges) / edges.size)
        engine = "opencv + imagehash" if HAS_IMAGEHASH else "opencv + fallback-dhash"
    else:
        # Pure NumPy gradient-magnitude fallback when OpenCV wheel is unavailable
        gray = np.asarray(rgb_image.convert("L"), dtype=np.float64)
        gx = np.diff(gray, axis=1)
        gy = np.diff(gray, axis=0)
        lap = np.diff(gray, n=2, axis=0)[:, :-2] + np.diff(gray, n=2, axis=1)[:-2, :]
        sharpness_score = float(np.var(lap)) if lap.size else 0.0
        grad_mag = np.sqrt(gx[:-1, :] ** 2 + gy[:, :-1] ** 2)
        edge_density = float(np.mean(grad_mag > 35)) if grad_mag.size else 0.0
        engine = "pillow + numpy fallback (install opencv-python-headless for full cv2)"

    brightness = float(np.mean(gray))
    dark_region_ratio = float(np.mean(gray < 65))
    is_blurry = sharpness_score < 85.0

    if brightness < 75:
        exposure_label = "dark"
    elif brightness > 195:
        exposure_label = "overexposed"
    else:
        exposure_label = "balanced"

    notes: list[str] = []
    if is_blurry:
        notes.append("Low sharpness detected — image may be blurry; consider requesting a clearer photo.")
    else:
        notes.append("Image sharpness is adequate for visual inspection.")

    if exposure_label == "dark":
        notes.append("Low average brightness — likely captured at night or in heavy shadow.")
    elif exposure_label == "overexposed":
        notes.append("High average brightness — glare or overexposure may hide fine surface cracks.")

    if edge_density >= 0.14:
        notes.append("High edge/texture density observed (common in cracked asphalt, debris, or rubble).")
    if dark_region_ratio >= 0.35:
        notes.append("Large dark region ratio — may indicate potholes, shadows, or nighttime outage.")

    return {
        "engine": engine,
        "width": width,
        "height": height,
        "format": img_format,
        "sharpness_score": round(sharpness_score, 2),
        "is_blurry": is_blurry,
        "brightness": round(brightness, 2),
        "exposure_label": exposure_label,
        "edge_density": round(edge_density, 4),
        "dark_region_ratio": round(dark_region_ratio, 4),
        "dominant_rgb": dominant_rgb,
        "perceptual_hash": phash,
        "visual_notes": notes,
        "disclaimer": (
            "Computer-vision quality and pattern analysis only. "
            "Human administrator review is required to confirm infrastructure damage."
        ),
    }
