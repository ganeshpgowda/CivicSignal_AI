from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.db.models import InfrastructureReport
from app.db.seed import seed_database
from app.db.session import build_engine, get_db
from app.main import app

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _setup_geo_client(tmp_path: Path):
    db_file = tmp_path / "p2c_geo_test.db"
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
        secret_key="test-secret-key-for-p2c-geo-tests-only",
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
    return TestClient(app), TestSession, eng


def test_heatmap_clusters_hotspots_and_privacy(tmp_path: Path) -> None:
    client, _TestSession, eng = _setup_geo_client(tmp_path)
    try:
        citizen_tok = client.post(
            "/api/v1/auth/login", json={"identifier": "CIT-1001", "password": "Citizen@2026"}
        ).json()["access_token"]
        admin_tok = client.post(
            "/api/v1/auth/login", json={"identifier": "ADM-0001", "password": "Admin@2026"}
        ).json()["access_token"]

        c_headers = {"Authorization": f"Bearer {citizen_tok}"}
        a_headers = {"Authorization": f"Bearer {admin_tok}"}

        # Heatmap
        h_citizen = client.get("/api/v1/geo/heatmap", headers=c_headers)
        h_admin = client.get("/api/v1/geo/heatmap", headers=a_headers)
        assert h_citizen.status_code == 200 and h_admin.status_code == 200
        assert h_citizen.json()["coordinates_generalized"] is True
        assert h_admin.json()["coordinates_generalized"] is False
        assert h_citizen.json()["total_reports"] == 8
        assert len(h_citizen.json()["cells"]) >= 1
        assert all(0.0 <= c["intensity"] <= 1.0 for c in h_citizen.json()["cells"])

        # Clusters (CS-2026-1001 & CS-2026-1006 are nearby potholes in Ward 111)
        cl_citizen = client.get("/api/v1/geo/clusters?radius_meters=500&min_samples=2", headers=c_headers)
        cl_admin = client.get("/api/v1/geo/clusters?radius_meters=500&min_samples=2", headers=a_headers)
        assert cl_citizen.status_code == 200 and cl_admin.status_code == 200
        assert cl_citizen.json()["coordinates_generalized"] is True
        assert cl_admin.json()["coordinates_generalized"] is False
        assert len(cl_citizen.json()["clusters"]) >= 1
        top_cluster = cl_citizen.json()["clusters"][0]
        assert top_cluster["requires_human_review"] is True
        assert top_cluster["report_count"] >= 2
        assert "label" in top_cluster and "category_distribution" in top_cluster

        # Hotspots
        hs = client.get("/api/v1/geo/hotspots?window_days=30", headers=c_headers)
        assert hs.status_code == 200
        assert len(hs.json()["hotspots"]) >= 1
        h0 = hs.json()["hotspots"][0]
        assert h0["requires_human_review"] is True
        assert "observed" in h0["observed_vs_predicted_note"].lower()
        assert h0["trend"] in ("increasing", "stable", "decreasing", "new")
        assert "avg_priority_score" in h0["severity_summary"]
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_geo_filters_bounds_date_and_empty_region(tmp_path: Path) -> None:
    client, _TestSession, eng = _setup_geo_client(tmp_path)
    try:
        # Category filter
        cat_res = client.get("/api/v1/geo/ward-summary?category=pothole")
        assert cat_res.status_code == 200
        assert cat_res.json()["total_reports"] == 2
        assert len(cat_res.json()["wards"]) >= 1
        assert len(cat_res.json()["departments"]) >= 1

        # Status filter
        st_res = client.get("/api/v1/geo/ward-summary?status=resolved")
        assert st_res.status_code == 200
        assert st_res.json()["total_reports"] == 1

        # Ward filter
        w_res = client.get("/api/v1/geo/heatmap?ward=Ward%20111%20%E2%80%94%20Shanthala%20Nagar")
        assert w_res.status_code == 200
        assert w_res.json()["total_reports"] == 2

        # Empty geographic region (middle of Indian Ocean)
        empty_res = client.get("/api/v1/geo/heatmap?min_lat=0&max_lat=1&min_lng=70&max_lng=71")
        assert empty_res.status_code == 200
        assert empty_res.json()["total_reports"] == 0
        assert empty_res.json()["cells"] == []

        empty_cl = client.get("/api/v1/geo/clusters?min_lat=0&max_lat=1&min_lng=70&max_lng=71")
        assert empty_cl.status_code == 200
        assert empty_cl.json()["clusters"] == []

        # Date range filter (future range -> empty)
        future = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
        date_empty = client.get("/api/v1/geo/ward-summary", params={"date_from": future})
        assert date_empty.status_code == 200
        assert date_empty.json()["total_reports"] == 0

        # Invalid geographic bounds & invalid date range -> 400 / 422
        assert client.get("/api/v1/geo/heatmap?min_lat=20&max_lat=10").status_code == 400
        assert client.get("/api/v1/geo/clusters?min_lng=80&max_lng=70").status_code == 400
        assert client.get("/api/v1/geo/heatmap?min_lat=95").status_code == 422
        assert client.get("/api/v1/geo/trends?date_from=not-a-date").status_code == 400
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_trends_and_archived_reports_excluded(tmp_path: Path) -> None:
    client, TestSession, eng = _setup_geo_client(tmp_path)
    try:
        # Archive one report and verify geo analytics exclude it
        with TestSession() as db:
            rep = db.scalar(
                select(InfrastructureReport).where(
                    InfrastructureReport.tracking_code == "CS-2026-1007"
                )
            )
            assert rep is not None
            rep.is_archived = True
            db.commit()

        tr = client.get("/api/v1/geo/trends?window_days=30&bucket_days=7")
        assert tr.status_code == 200
        data = tr.json()
        assert data["window_days"] == 30
        assert data["bucket_days"] == 7
        assert data["total_reports_in_window"] == 7
        assert len(data["buckets"]) >= 4
        assert sum(b["total_reports"] for b in data["buckets"]) == 7

        ws = client.get("/api/v1/geo/ward-summary")
        assert ws.status_code == 200
        assert ws.json()["total_reports"] == 7
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
