from __future__ import annotations

import io
from datetime import timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.core.security import create_access_token
from app.db.seed import seed_database
from app.db.session import build_engine, get_db
from app.main import app

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _make_png_bytes(color: tuple[int, int, int] = (80, 120, 200)) -> bytes:
    img = Image.new("RGB", (32, 32), color=color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture()
def api_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "p1b_test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir()
    monkeypatch.setenv("UPLOAD_DIR", str(upload_dir))

    # Run full Alembic migration chain including P1b audit triggers
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    eng = build_engine(db_url)
    TestSession = sessionmaker(bind=eng, autocommit=False, autoflush=False, expire_on_commit=False)

    cfg = Settings(
        environment="test",
        database_url=db_url,
        secret_key="test-secret-key-for-p1b-integration-tests-only",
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
    client = TestClient(app)
    try:
        yield client, TestSession
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def _login(client: TestClient, identifier: str, password: str) -> dict:
    res = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert res.status_code == 200, res.text
    return res.json()


def test_auth_register_login_jwt_and_role_tampering(api_env) -> None:
    client, _ = api_env

    # Register must ignore client-supplied role='admin' and never return password_hash
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "New Citizen",
            "email": "new@civicsignal.in",
            "password": "Password@123",
            "role": "admin",
        },
    )
    assert reg.status_code == 201, reg.text
    data = reg.json()
    assert data["user"]["role"] == "citizen"
    assert "password_hash" not in data["user"]

    # Login by login_id and by email
    by_id = _login(client, data["user"]["login_id"], "Password@123")
    by_email = _login(client, "new@civicsignal.in", "Password@123")
    assert by_id["user"]["id"] == by_email["user"]["id"]

    # Invalid password rejected
    bad = client.post(
        "/api/v1/auth/login",
        json={"identifier": "new@civicsignal.in", "password": "wrong"},
    )
    assert bad.status_code == 401

    # Missing, invalid, and expired tokens rejected
    assert client.get("/api/v1/auth/me").status_code == 401
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code
        == 401
    )
    expired_token, _ = create_access_token(
        subject=data["user"]["id"],
        role="citizen",
        expires_delta=timedelta(seconds=-10),
    )
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_token}"}).status_code
        == 401
    )

    # Valid token works
    me = client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {by_id['access_token']}"}
    )
    assert me.status_code == 200
    assert me.json()["email"] == "new@civicsignal.in"


def test_reports_crud_privacy_confirm_and_admin_workflow(api_env) -> None:
    client, _ = api_env
    cit = _login(client, "CIT-1001", "Citizen@2026")
    adm = _login(client, "ADM-0001", "Admin@2026")
    cit_h = {"Authorization": f"Bearer {cit['access_token']}"}
    adm_h = {"Authorization": f"Bearer {adm['access_token']}"}

    # Departments endpoint works
    depts = client.get("/api/v1/departments")
    assert depts.status_code == 200
    assert len(depts.json()) == 5

    # Citizen creates a report (server assigns tracking code & priority)
    created = client.post(
        "/api/v1/reports",
        headers=cit_h,
        json={
            "title": "Burst pipe near school crossing",
            "description": "Urgent potable water leak flooding the pedestrian crossing.",
            "category": "water_leak",
            "latitude": 12.97184,
            "longitude": 77.64123,
            "address": "100ft Rd Junction",
            "ward": "Ward 80 — Hoysala Nagar",
        },
    )
    assert created.status_code == 201, created.text
    report = created.json()
    rid = report["id"]
    tracking = report["tracking_code"]
    assert tracking.startswith("CS-")
    assert report["assessment"]["score"] > 0

    # Privacy redaction for unauthenticated / citizen viewers vs admin
    pub_view = client.get(f"/api/v1/reports/{tracking}").json()
    assert pub_view["coordinates_generalized"] is True
    assert "***" in pub_view["reporter_email"]
    adm_view = client.get(f"/api/v1/reports/{rid}", headers=adm_h).json()
    assert adm_view["coordinates_generalized"] is False
    assert adm_view["reporter_email"] == "citizen@civicsignal.in"

    # Filtering works
    water_list = client.get("/api/v1/reports?category=water_leak&status=open").json()
    assert any(r["id"] == rid for r in water_list)

    # Community confirmation uniqueness & priority recalculation
    c1 = client.post(f"/api/v1/reports/{rid}/confirm", headers=cit_h)
    assert c1.status_code == 200
    assert c1.json()["confirmations_count"] == 1
    c2 = client.post(f"/api/v1/reports/{rid}/confirm", headers=cit_h)
    assert c2.status_code == 409

    # Citizen blocked from admin endpoints
    assert (
        client.patch(f"/api/v1/reports/{rid}/status", headers=cit_h, json={"status": "resolved"}).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/reports/{rid}/department", headers=cit_h, json={"department_slug": "roads"}
        ).status_code
        == 403
    )
    assert client.get("/api/v1/audit-trail", headers=cit_h).status_code == 403

    # Admin updates status, assigns department, overrides priority, verifies
    st = client.patch(
        f"/api/v1/reports/{rid}/status",
        headers=adm_h,
        json={"status": "in_progress", "note": "Crew dispatched."},
    )
    assert st.status_code == 200 and st.json()["status"] == "in_progress"

    dept = client.patch(
        f"/api/v1/reports/{rid}/department",
        headers=adm_h,
        json={"department_slug": "water"},
    )
    assert dept.status_code == 200 and dept.json()["assigned_department_slug"] == "water"

    # Priority override requires reason (min length 3)
    bad_ovr = client.patch(
        f"/api/v1/reports/{rid}/priority-override",
        headers=adm_h,
        json={"score": 95, "reason": ""},
    )
    assert bad_ovr.status_code == 422

    ovr = client.patch(
        f"/api/v1/reports/{rid}/priority-override",
        headers=adm_h,
        json={"score": 95, "reason": "Flooding main school gate"},
    )
    assert ovr.status_code == 200 and ovr.json()["assessment"]["score"] == 95

    ver = client.patch(
        f"/api/v1/reports/{rid}/verify",
        headers=adm_h,
        json={"verification_status": "verified", "note": "Inspected on site."},
    )
    assert ver.status_code == 200 and ver.json()["verification_status"] == "verified"

    # Audit trail pagination & UTC descending order
    audit = client.get("/api/v1/audit-trail?limit=10&offset=0", headers=adm_h)
    assert audit.status_code == 200
    audit_data = audit.json()
    assert audit_data["total"] >= 5
    timestamps = [item["created_at"] for item in audit_data["items"]]
    assert timestamps == sorted(timestamps, reverse=True)


def test_evidence_upload_validation_and_path_traversal(api_env) -> None:
    client, _ = api_env
    cit = _login(client, "CIT-1001", "Citizen@2026")
    adm = _login(client, "ADM-0001", "Admin@2026")
    cit_h = {"Authorization": f"Bearer {cit['access_token']}"}
    adm_h = {"Authorization": f"Bearer {adm['access_token']}"}

    report_id = client.get("/api/v1/reports").json()[0]["id"]

    # Non-admin blocked
    png = _make_png_bytes()
    assert (
        client.post(
            f"/api/v1/reports/{report_id}/evidence",
            headers=cit_h,
            files={"file": ("fix.png", png, "image/png")},
        ).status_code
        == 403
    )

    # Spoofed non-image bytes rejected even with .png name & image/png MIME
    assert (
        client.post(
            f"/api/v1/reports/{report_id}/evidence",
            headers=adm_h,
            files={"file": ("evil.png", b"not an image", "image/png")},
        ).status_code
        == 400
    )

    # Valid PNG accepted with UUID filename (no filesystem path leaked)
    ok = client.post(
        f"/api/v1/reports/{report_id}/evidence",
        headers=adm_h,
        files={"file": ("../../etc/passwd.png", png, "image/png")},
        data={"caption": "Patched road surface"},
    )
    assert ok.status_code == 201, ok.text
    url = ok.json()["url"]
    assert url.startswith("/api/v1/evidence/")
    assert "passwd" not in url and ".." not in url
    assert client.get(url).status_code == 200

    # Path traversal blocked
    assert client.get("/api/v1/evidence/..%2F..%2Fsecret.png").status_code in (400, 404)


def test_sqlite_db_level_append_only_triggers(api_env) -> None:
    _, TestSession = api_env
    with TestSession() as db:
        # Raw SQL UPDATE/DELETE must be aborted by SQLite triggers
        with pytest.raises(IntegrityError):
            db.execute(text("UPDATE status_history SET note = 'tampered'"))
            db.commit()
        db.rollback()

        with pytest.raises(IntegrityError):
            db.execute(text("DELETE FROM status_history"))
            db.commit()
        db.rollback()

        with pytest.raises(IntegrityError):
            db.execute(text("UPDATE audit_events SET action = 'tampered'"))
            db.commit()
        db.rollback()

        with pytest.raises(IntegrityError):
            db.execute(text("DELETE FROM audit_events"))
            db.commit()
        db.rollback()


def test_existing_intelligence_endpoints_regression(api_env) -> None:
    client, _ = api_env
    assert client.get("/api/v1/health").status_code == 200
    assert (
        client.post(
            "/api/v1/analyze/text",
            json={"title": "Dark street", "description": "Four broken streetlights near school."},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/analyze/image",
            files={"file": ("sample.png", _make_png_bytes(), "image/png")},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/priority/score",
            json={"title": "Burst pipe", "description": "Urgent water leak", "category": "water_leak"},
        ).status_code
        == 200
    )
