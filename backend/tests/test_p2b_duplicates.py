from __future__ import annotations

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.db.models import InfrastructureReport, ReportImage
from app.db.seed import seed_database
from app.db.session import build_engine, get_db
from app.intelligence.duplicate_detection import P0_DUPLICATE_CONFIG, find_duplicates
from app.main import app
from app.schemas import DuplicateRequest, ReportRecord

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _make_record(
    rid: str,
    title: str,
    desc: str,
    category: str = "pothole",
    lat: float | None = 12.9756,
    lng: float | None = 77.6066,
    image_hash: str | None = None,
) -> ReportRecord:
    return ReportRecord(
        id=rid,
        tracking_code=f"CS-{rid}",
        title=title,
        description=desc,
        category=category,  # type: ignore[arg-type]
        latitude=lat,
        longitude=lng,
        image_hash=image_hash,
    )


def test_similar_reports_nearby_match() -> None:
    existing = [
        _make_record(
            "R1",
            "Deep pothole near metro exit",
            "Large crater causing two-wheelers to swerve dangerously.",
            lat=12.9756,
            lng=77.6066,
        )
    ]
    res = find_duplicates(
        DuplicateRequest(
            title="Large pothole at metro exit",
            description="Two-wheelers swerving around deep pothole crater.",
            category="pothole",
            latitude=12.9749,
            longitude=77.6061,
            existing_reports=existing,
        )
    )
    assert res["requires_human_review"] is True
    assert len(res["matches"]) == 1
    m = res["matches"][0]
    assert m["report_id"] == "R1"
    assert m["distance_meters"] is not None and m["distance_meters"] < 150
    assert m["text_similarity"] > 0.2
    assert m["image_similarity"] is None
    assert m["combined_score"] >= P0_DUPLICATE_CONFIG["min_combined_score"]
    assert m["requires_human_review"] is True


def test_similar_text_at_distant_location() -> None:
    existing = [
        _make_record(
            "DIST-1",
            "Deep pothole near metro bus bay exit",
            "Large pothole causing two-wheelers to swerve sharply.",
            lat=12.9756,
            lng=77.6066,
        )
    ]
    # ~10 km away, very high text similarity
    res = find_duplicates(
        DuplicateRequest(
            title="Deep pothole near metro bus bay exit",
            description="Large pothole causing two-wheelers to swerve sharply.",
            category="pothole",
            latitude=13.0650,
            longitude=77.6066,
            existing_reports=existing,
        )
    )
    assert len(res["matches"]) == 1
    assert res["matches"][0]["distance_meters"] > 9000
    assert res["matches"][0]["text_similarity"] >= 0.9


def test_similar_images_with_different_descriptions() -> None:
    shared_hash = "a5a5c3c3f0f01234"
    existing = [
        _make_record(
            "IMG-1",
            "Broken asphalt",
            "Surface failure outside shop.",
            lat=12.9756,
            lng=77.6066,
            image_hash=shared_hash,
        )
    ]
    res = find_duplicates(
        DuplicateRequest(
            title="Hazardous road depression",
            description="Needs urgent crew patch.",
            category="pothole",
            latitude=12.9755,
            longitude=77.6065,
            image_hash=shared_hash,
            existing_reports=existing,
        )
    )
    assert len(res["matches"]) == 1
    assert res["matches"][0]["image_similarity"] == 1.0
    assert any("dHash" in r for r in res["matches"][0]["reasons"])


def test_different_images_and_unrelated_descriptions_no_match() -> None:
    existing = [
        _make_record(
            "UNREL-1",
            "Broken streetlight pole",
            "Dark pedestrian lane near park.",
            category="streetlight",
            lat=12.9100,
            lng=77.6800,
            image_hash="0000000000000000",
        )
    ]
    res = find_duplicates(
        DuplicateRequest(
            title="Overflowing garbage bin",
            description="Waste spilling behind vegetable market.",
            category="garbage",
            latitude=12.9756,
            longitude=77.6066,
            image_hash="ffffffffffffffff",
            existing_reports=existing,
        )
    )
    assert res["matches"] == []


def test_missing_image_missing_coords_and_corrupt_hash_safe() -> None:
    existing = [
        _make_record(
            "SAFE-1",
            "Burst water pipe flooding road",
            "Clean drinking water gushing near school gate.",
            category="water_leak",
            lat=None,
            lng=None,
            image_hash="not-valid-hex!!!",
        )
    ]
    res = find_duplicates(
        DuplicateRequest(
            title="Burst water pipe flooding road",
            description="Clean drinking water gushing near school gate.",
            category="water_leak",
            latitude=None,
            longitude=None,
            image_hash="also-bad-hash",
            existing_reports=existing,
        )
    )
    assert len(res["matches"]) == 1
    m = res["matches"][0]
    assert m["distance_meters"] is None
    assert m["image_similarity"] is None
    assert any("Location unavailable" in r for r in m["reasons"])


def test_multiple_candidates_sorted_descending() -> None:
    existing = [
        _make_record(
            "M1",
            "Deep pothole near metro",
            "Evening rush hour hazard",
            lat=12.9756,
            lng=77.6066,
        ),
        _make_record(
            "M2",
            "Small road crack",
            "Minor wear near crossing",
            lat=12.9720,
            lng=77.6030,
        ),
    ]
    res = find_duplicates(
        DuplicateRequest(
            title="Deep pothole near metro",
            description="Evening rush hour hazard",
            category="pothole",
            latitude=12.9756,
            longitude=77.6066,
            existing_reports=existing,
        )
    )
    assert len(res["matches"]) == 2
    assert res["matches"][0]["report_id"] == "M1"
    assert res["matches"][0]["combined_score"] >= res["matches"][1]["combined_score"]


def test_threshold_boundary_excludes_far_low_similarity() -> None:
    existing = [
        _make_record(
            "BND-1",
            "Alpha road issue",
            "Beta gamma delta",
            lat=12.9756,
            lng=77.6066,
        )
    ]
    # ~1 km away (beyond 750m P0 threshold) with unrelated text
    res = find_duplicates(
        DuplicateRequest(
            title="Zeta street surface",
            description="Epsilon lambda omega",
            category="pothole",
            latitude=12.9850,
            longitude=77.6066,
            existing_reports=existing,
        )
    )
    assert res["matches"] == []


def test_db_check_duplicates_endpoint_and_no_auto_merge(tmp_path: Path) -> None:
    db_file = tmp_path / "p2b_test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    eng = build_engine(db_url)
    TestSession = sessionmaker(bind=eng, autocommit=False, autoflush=False, expire_on_commit=False)

    cfg = Settings(
        environment="test",
        database_url=db_url,
        secret_key="test-secret-key-for-p2b-duplicate-tests-only",
        enable_demo_seed=True,
        demo_citizen_id="CIT-1001",
        demo_citizen_email="citizen@civicsignal.in",
        demo_citizen_password="Citizen@2026",
        demo_admin_id="ADM-0001",
        demo_admin_email="admin@civicsignal.in",
        demo_admin_password="Admin@2026",
    )
    with TestSession() as db:
        seed_database(db, cfg)
        # Attach a stored perceptual hash to CS-2026-1001 to verify DB image-hash comparison
        rep1 = db.scalar(
            select(InfrastructureReport).where(
                InfrastructureReport.tracking_code == "CS-2026-1001"
            )
        )
        assert rep1 is not None
        db.add(
            ReportImage(
                report_id=rep1.id,
                file_path="seed-check.png",
                mime_type="image/png",
                size_bytes=128,
                perceptual_hash="0f0f0f0f0f0f0f0f",
            )
        )
        db.commit()
        count_before = db.scalar(select(func.count(InfrastructureReport.id)))

    def override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    try:
        login = client.post(
            "/api/v1/auth/login", json={"identifier": "CIT-1001", "password": "Citizen@2026"}
        )
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        res = client.post(
            "/api/v1/reports/check-duplicates",
            headers=headers,
            json={
                "title": "Deep pothole near MG Road Metro",
                "description": "Large pothole in the left lane near metro exit.",
                "category": "pothole",
                "latitude": 12.9754,
                "longitude": 77.6064,
                "image_hash": "0f0f0f0f0f0f0f0f",
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["requires_human_review"] is True
        assert len(data["matches"]) >= 1
        top = data["matches"][0]
        assert top["tracking_code"] == "CS-2026-1001"
        assert top["image_similarity"] == 1.0
        assert top["requires_human_review"] is True

        # Confirm zero automatic merging or deletion occurred
        with TestSession() as db:
            count_after = db.scalar(select(func.count(InfrastructureReport.id)))
            assert count_after == count_before
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
