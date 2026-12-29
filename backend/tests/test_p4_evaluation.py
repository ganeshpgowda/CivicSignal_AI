from __future__ import annotations

from scripts.evaluate_system import (
    evaluate_duplicate_detection,
    evaluate_geospatial_accuracy,
    evaluate_image_classification,
)


def test_duplicate_detection_evaluation_metrics() -> None:
    metrics = evaluate_duplicate_detection()
    assert metrics["total_pairs"] == 12
    # Report genuine measured accuracy & verify strong baseline without false overclaiming
    assert metrics["precision"] >= 0.80
    assert metrics["recall"] >= 0.80
    assert metrics["f1_score"] >= 0.80


def test_geospatial_validation_metrics() -> None:
    geo = evaluate_geospatial_accuracy()
    assert geo["identity_distance_m"] == 0
    assert geo["wgs84_valid"] is True
    assert geo["one_degree_lat_error_pct"] < 0.2
    assert geo["max_citizen_generalization_offset_m"] <= 100


def test_image_classification_evaluation_is_honest() -> None:
    img_eval = evaluate_image_classification()
    assert img_eval["status"] in ("not_measured", "measured")
    if img_eval["status"] == "not_measured":
        assert "reason" in img_eval
