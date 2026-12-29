from __future__ import annotations

import io
import math
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.db.base import utc_now
from app.db.models import InfrastructureReport, ReportImage
from app.db.seed import seed_database
from app.db.session import build_engine, get_db
from app.intelligence.duplicate_detection import (
    P0_DUPLICATE_CONFIG,
    find_duplicates,
    haversine_meters,
)
from app.intelligence.image_analysis import compute_dhash, hash_similarity
from app.main import app
from app.schemas import DuplicateRequest, ReportRecord
from app.services.report_service import recompute_report_priority

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _make_image_bytes(fmt: str = "PNG", pattern: int = 0) -> bytes:
    img = Image.new("RGB", (64, 64), (240, 240, 240))
    draw = ImageDraw.Draw(img)
    if pattern == 0:
        draw.rectangle([4, 4, 30, 30], fill=(20, 40, 120))
        draw.ellipse([28, 28, 58, 58], fill=(200, 50, 40))
    else:
        draw.polygon([(0, 64), (32, 8), (64, 64)], fill=(30, 140, 70))
        draw.line([(0, 0), (64, 64)], fill=(10, 10, 10), width=4)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def _lat_offset_for_meters(lat: float, target_meters: float) -> float:
    return lat + (target_meters / 111_195.0)


def _setup_isolated_env(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "p2b1_test.db"
    img_dir = tmp_path / "report_images"
    monkeypatch.setenv("REPORT_IMAGES_DIR", str(img_dir))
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
        secret_key="test-secret-key-for-p2b1-corrections-only",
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

    def override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app), TestSession, eng, img_dir


def test_unauthenticated_check_duplicates_returns_401(tmp_path: Path, monkeypatch) -> None:
    client, _TestSession, eng, _img_dir = _setup_isolated_env(tmp_path, monkeypatch)
    try:
        res = client.post(
            "/api/v1/reports/check-duplicates",
            json={
                "title": "Deep pothole near metro",
                "description": "Large pothole near MG Road",
                "category": "pothole",
                "latitude": 12.9756,
                "longitude": 77.6066,
            },
        )
        assert res.status_code == 401
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_report_image_upload_auth_persistence_and_duplicate_match(
    tmp_path: Path, monkeypatch
) -> None:
    client, TestSession, eng, img_dir = _setup_isolated_env(tmp_path, monkeypatch)
    try:
        # Log in citizen 1 (owner), register citizen 2 (non-owner), log in admin
        c1_tok = client.post(
            "/api/v1/auth/login", json={"identifier": "CIT-1001", "password": "Citizen@2026"}
        ).json()["access_token"]
        c1_headers = {"Authorization": f"Bearer {c1_tok}"}

        c2_reg = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Other Citizen",
                "email": "other.citizen@civicsignal.in",
                "password": "OtherPassword@2026",
            },
        )
        assert c2_reg.status_code == 201
        c2_headers = {"Authorization": f"Bearer {c2_reg.json()['access_token']}"}

        admin_tok = client.post(
            "/api/v1/auth/login", json={"identifier": "ADM-0001", "password": "Admin@2026"}
        ).json()["access_token"]
        admin_headers = {"Authorization": f"Bearer {admin_tok}"}

        # Citizen 1 creates a report
        create_res = client.post(
            "/api/v1/reports",
            headers=c1_headers,
            json={
                "title": "Fresh asphalt collapse near bus bay",
                "description": "Deep road cavity affecting morning commute.",
                "category": "pothole",
                "latitude": 12.9756,
                "longitude": 77.6066,
                "address": "MG Road Bus Bay",
                "ward": "Ward 111",
            },
        )
        assert create_res.status_code == 201
        report_id = create_res.json()["id"]
        tracking_code = create_res.json()["tracking_code"]

        png_bytes = _make_image_bytes("PNG", pattern=0)
        expected_hash = compute_dhash(Image.open(io.BytesIO(png_bytes)).convert("RGB"))

        # Citizen 2 MUST be blocked (403) from uploading to Citizen 1's report
        forbid = client.post(
            f"/api/v1/reports/{report_id}/images",
            headers=c2_headers,
            files={"file": ("attack.png", png_bytes, "image/png")},
        )
        assert forbid.status_code == 403

        # Invalid/empty/oversized uploads rejected cleanly without invalidating the report
        empty_res = client.post(
            f"/api/v1/reports/{report_id}/images",
            headers=c1_headers,
            files={"file": ("empty.png", b"", "image/png")},
        )
        assert empty_res.status_code == 400

        corrupt_res = client.post(
            f"/api/v1/reports/{report_id}/images",
            headers=c1_headers,
            files={"file": ("fake.jpg", b"not-an-image-at-all", "image/jpeg")},
        )
        assert corrupt_res.status_code == 400

        big_res = client.post(
            f"/api/v1/reports/{report_id}/images",
            headers=c1_headers,
            files={"file": ("huge.png", b"x" * (5 * 1024 * 1024 + 1), "image/png")},
        )
        assert big_res.status_code == 413

        # Report still intact & accessible after failed image uploads
        still_there = client.get(f"/api/v1/reports/{report_id}", headers=c1_headers)
        assert still_there.status_code == 200
        assert still_there.json()["tracking_code"] == tracking_code

        # Owner uploads valid PNG — server computes dHash & persists ReportImage
        upload_res = client.post(
            f"/api/v1/reports/{report_id}/images",
            headers=c1_headers,
            files={"file": ("../../evil-name.png", png_bytes, "image/png")},
        )
        assert upload_res.status_code == 201, upload_res.text
        body = upload_res.json()
        assert body["perceptual_hash"] == expected_hash
        assert body["mime_type"] == "image/png"
        assert "evil-name" not in body["url"]
        assert body["requires_human_review"] is True

        # Safe file serving works and blocks traversal
        assert client.get(body["url"]).status_code == 200
        assert client.get("/api/v1/report-images/..%2F..%2Fsecret.png").status_code in (400, 404)

        # Persisted in ReportImage table
        with TestSession() as db:
            img_rows = db.scalars(
                select(ReportImage).where(ReportImage.report_id == report_id)
            ).all()
            assert len(img_rows) == 1
            assert img_rows[0].perceptual_hash == expected_hash
            assert (img_dir / img_rows[0].file_path).is_file()
            count_before = db.scalar(select(func.count(InfrastructureReport.id)))

        # Duplicate check reads persisted hash & respects privacy for citizen vs admin
        dup_payload = {
            "title": "Unrelated roadway phrasing",
            "description": "Completely different description words.",
            "category": "pothole",
            "latitude": 12.9768,  # ~133m away (citizen sees rounded 150m, admin sees exact ~133m)
            "longitude": 77.6066,
            "image_hash": expected_hash,
        }
        c_dup = client.post("/api/v1/reports/check-duplicates", headers=c1_headers, json=dup_payload)
        a_dup = client.post("/api/v1/reports/check-duplicates", headers=admin_headers, json=dup_payload)
        assert c_dup.status_code == 200 and a_dup.status_code == 200

        c_match = next(m for m in c_dup.json()["matches"] if m["report_id"] == report_id)
        a_match = next(m for m in a_dup.json()["matches"] if m["report_id"] == report_id)

        assert c_match["image_similarity"] == 1.0
        assert a_match["image_similarity"] == 1.0
        assert c_match["distance_meters"] % 50 == 0
        assert any("rounded to 50m" in r for r in c_match["reasons"])
        assert a_match["distance_meters"] == haversine_meters(12.9768, 77.6066, 12.9756, 77.6066)

        # Privacy check: NO email, raw coords, file paths, or admin fields in response
        forbidden_keys = {
            "reporter_email",
            "reporter_name",
            "latitude",
            "longitude",
            "file_path",
            "admin_override_score",
            "admin_override_reason",
        }
        for key in forbidden_keys:
            assert key not in c_match

        # Confirm zero auto-merge or deletion
        with TestSession() as db:
            count_after = db.scalar(select(func.count(InfrastructureReport.id)))
            assert count_after == count_before

        # Admin can also attach WEBP to any citizen's report
        webp_bytes = _make_image_bytes("WEBP", pattern=1)
        admin_up = client.post(
            f"/api/v1/reports/{report_id}/images",
            headers=admin_headers,
            files={"file": ("admin-proof.webp", webp_bytes, "image/webp")},
        )
        assert admin_up.status_code == 201
        assert admin_up.json()["mime_type"] == "image/webp"
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_boundary_750m_and_beyond() -> None:
    base_lat, base_lng = 12.9756, 77.6066
    existing = [
        ReportRecord(
            id="B-750",
            tracking_code="CS-B-750",
            title="Alpha beta gamma",
            description="Delta epsilon zeta",
            category="pothole",
            latitude=base_lat,
            longitude=base_lng,
        )
    ]

    # Pick coordinate within 750m (e.g. 749m) and just beyond 750m (e.g. 755m)
    lat_in = _lat_offset_for_meters(base_lat, 749)
    lat_out = _lat_offset_for_meters(base_lat, 755)
    assert haversine_meters(base_lat, base_lng, lat_in, base_lng) <= 750
    assert haversine_meters(base_lat, base_lng, lat_out, base_lng) > 750

    # With same text to clear min_combined_score=0.30 when near_enough is True
    res_in = find_duplicates(
        DuplicateRequest(
            title="Alpha beta gamma",
            description="Delta epsilon zeta",
            category="pothole",
            latitude=lat_in,
            longitude=base_lng,
            existing_reports=existing,
        )
    )
    assert len(res_in["matches"]) == 1
    assert res_in["matches"][0]["distance_meters"] <= 750

    # Beyond 750m with low text similarity -> excluded
    res_out = find_duplicates(
        DuplicateRequest(
            title="Completely different title",
            description="Totally unrelated words here",
            category="pothole",
            latitude=lat_out,
            longitude=base_lng,
            existing_reports=existing,
        )
    )
    assert res_out["matches"] == []


def test_boundary_min_combined_score_030_and_thresholds() -> None:
    assert P0_DUPLICATE_CONFIG["max_distance_meters"] == 750
    assert P0_DUPLICATE_CONFIG["min_combined_score"] == 0.30
    assert P0_DUPLICATE_CONFIG["text_only_threshold"] == 0.42
    assert P0_DUPLICATE_CONFIG["image_only_threshold"] == 0.78

    # Construct an exact combined_score == 0.30 boundary with same category (0.20)
    # and geo_score contributing 0.10 (i.e. 0.45 * geo_score = 0.10 => dist ~= 583m)
    base_lat, base_lng = 12.9756, 77.6066
    existing = [
        ReportRecord(
            id="SCORE-30",
            tracking_code="CS-S30",
            title="Unmatched words alpha",
            description="Beta gamma",
            category="pothole",
            latitude=base_lat,
            longitude=base_lng,
        )
    ]
    # geo_score at 583m is ~0.2226 -> 0.45 * 0.2226 + 0.20 = 0.300
    lat_583 = _lat_offset_for_meters(base_lat, 583)
    res_hit = find_duplicates(
        DuplicateRequest(
            title="Zeta theta lambda",
            description="Sigma omega kappa",
            category="pothole",
            latitude=lat_583,
            longitude=base_lng,
            existing_reports=existing,
        )
    )
    assert len(res_hit["matches"]) == 1
    assert math.isclose(res_hit["matches"][0]["combined_score"], 0.30, abs_tol=0.005)

    # Just below 0.30 (600m -> 0.45*(150/750)+0.20 = 0.290 < 0.30) -> excluded
    lat_600 = _lat_offset_for_meters(base_lat, 600)
    res_miss = find_duplicates(
        DuplicateRequest(
            title="Zeta theta lambda",
            description="Sigma omega kappa",
            category="pothole",
            latitude=lat_600,
            longitude=base_lng,
            existing_reports=existing,
        )
    )
    assert res_miss["matches"] == []

    # Verify image_only_threshold=0.78 behavior: exact 64-bit hash with 14 differing bits
    # gives similarity = 1 - 14/64 = 0.78125 -> rounded 0.781 >= 0.78.
    h_base = "0000000000000000"
    h_78 = f"{(1 << 14) - 1:016x}"
    assert hash_similarity(h_base, h_78) >= 0.78

    img_existing = [
        ReportRecord(
            id="IMG-78",
            tracking_code="CS-I78",
            title="Surface problem",
            description="Minor crack",
            category="pothole",
            latitude=base_lat,
            longitude=base_lng,
            image_hash=h_base,
        )
    ]
    # Distant (>750m) same-category report with img_sim >= 0.78:
    # combined = 0.25*0.781 + 0.15 = 0.345 >= 0.30 -> MATCHES
    res_img_match = find_duplicates(
        DuplicateRequest(
            title="Completely unrelated wording",
            description="Different description tokens",
            category="pothole",
            latitude=base_lat + 0.05,
            longitude=base_lng,
            image_hash=h_78,
            existing_reports=img_existing,
        )
    )
    assert len(res_img_match["matches"]) == 1
    assert res_img_match["matches"][0]["image_similarity"] >= 0.78

    # Distant (>750m) DIFFERENT category with img_sim >= 0.78:
    # combined = 0.25*0.781 = 0.195 < 0.30 -> EXCLUDED by hard min_combined_score gate
    res_img_hard_gate = find_duplicates(
        DuplicateRequest(
            title="Completely unrelated wording",
            description="Different description tokens",
            category="garbage",
            latitude=base_lat + 0.05,
            longitude=base_lng,
            image_hash=h_78,
            existing_reports=img_existing,
        )
    )
    assert res_img_hard_gate["matches"] == []


def test_similarity_note_never_renders_nonem_away(tmp_path: Path, monkeypatch) -> None:
    _client, TestSession, eng, _img_dir = _setup_isolated_env(tmp_path, monkeypatch)
    try:
        with TestSession() as db:
            # Grab an existing sample report and clear coords temporarily on a new non-persisted match path
            r1 = db.scalar(
                select(InfrastructureReport).where(
                    InfrastructureReport.tracking_code == "CS-2026-1001"
                )
            )
            assert r1 is not None
            r2 = InfrastructureReport(
                tracking_code="CS-2026-9999",
                reporter_id=r1.reporter_id,
                title=r1.title,
                description=r1.description,
                category=r1.category,
                status="open",
                latitude=None,  # type: ignore[arg-type]
                longitude=None,  # type: ignore[arg-type]
                address="Unknown location",
                ward="Ward 111",
                is_sample_data=False,
                is_archived=False,
                created_at=utc_now(),
            )
            # Evaluate similarity_note directly via recompute_report_priority with a stubbed report
            # (skipping DB flush of NULL lat/lng since schema enforces NOT NULL coordinates).
            assessment = recompute_report_priority(db, r2, exclude_self=True)
            assert assessment.similarity_note is not None
            assert "Nonem away" not in assessment.similarity_note
            assert "Location unavailable for distance comparison" in assessment.similarity_note
            db.rollback()
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
