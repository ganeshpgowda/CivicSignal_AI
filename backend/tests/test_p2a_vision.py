from __future__ import annotations

import io
from pathlib import Path
from unittest.mock import patch

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.db.seed import seed_database
from app.db.session import build_engine, get_db
from app.main import app

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _make_image_bytes(fmt: str = "PNG") -> bytes:
    img = Image.new("RGB", (48, 48), color=(90, 110, 130))
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture()
def vision_client(tmp_path: Path):
    db_file = tmp_path / "p2a_test.db"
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
        secret_key="test-secret-key-for-p2a-vision-tests-only",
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
    login_res = client.post(
        "/api/v1/auth/login", json={"identifier": "CIT-1001", "password": "Citizen@2026"}
    )
    assert login_res.status_code == 200
    headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}
    try:
        yield client, headers
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_vision_requires_authentication(vision_client) -> None:
    client, _ = vision_client
    res = client.post(
        "/api/v1/images/analyze",
        files={"file": ("road.png", _make_image_bytes("PNG"), "image/png")},
    )
    assert res.status_code == 401


@pytest.mark.parametrize("fmt,ext,mime", [("JPEG", "jpg", "image/jpeg"), ("PNG", "png", "image/png"), ("WEBP", "webp", "image/webp")])
def test_vision_accepts_valid_formats_and_reports_honest_status(
    vision_client, fmt: str, ext: str, mime: str
) -> None:
    client, headers = vision_client
    with patch(
        "app.intelligence.cv_classifier._run_clip_inference",
        side_effect=LookupError("CLIP not installed"),
    ):
        res = client.post(
            "/api/v1/images/analyze",
            headers=headers,
            files={"file": (f"sample.{ext}", _make_image_bytes(fmt), mime)},
        )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["status"] == "unavailable"
    assert body["predictions"] == []
    assert body["requires_human_review"] is True
    assert body["quality"]["format"] == fmt


def test_vision_rejects_invalid_empty_and_oversized(vision_client) -> None:
    client, headers = vision_client

    # Empty file
    assert (
        client.post(
            "/api/v1/images/analyze",
            headers=headers,
            files={"file": ("empty.png", b"", "image/png")},
        ).status_code
        == 400
    )

    # Spoofed non-image bytes
    assert (
        client.post(
            "/api/v1/images/analyze",
            headers=headers,
            files={"file": ("spoof.jpg", b"not-an-image", "image/jpeg")},
        ).status_code
        == 400
    )

    # Oversized (> 5 MB)
    huge = b"0" * (5 * 1024 * 1024 + 10)
    assert (
        client.post(
            "/api/v1/images/analyze",
            headers=headers,
            files={"file": ("big.png", huge, "image/png")},
        ).status_code
        == 413
    )


def test_vision_success_uncertain_empty_and_error_states(vision_client) -> None:
    client, headers = vision_client
    png = _make_image_bytes("PNG")

    # Success (>= 0.35 confidence on target class)
    with patch(
        "app.intelligence.cv_classifier._run_clip_inference",
        return_value=[
            {"label": "pothole", "confidence": 0.84},
            {"label": "damaged_road", "confidence": 0.11},
            {"label": "other_scene", "confidence": 0.05},
        ],
    ):
        res = client.post(
            "/api/v1/images/analyze",
            headers=headers,
            files={"file": ("p.png", png, "image/png")},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "success"
    assert body["predictions"][0]["label"] == "pothole"
    assert body["requires_human_review"] is True

    # Empty predictions -> uncertain
    with patch("app.intelligence.cv_classifier._run_clip_inference", return_value=[]):
        res = client.post(
            "/api/v1/images/analyze",
            headers=headers,
            files={"file": ("e.png", png, "image/png")},
        )
    assert res.status_code == 200 and res.json()["status"] == "uncertain"

    # Low-confidence -> uncertain
    with patch(
        "app.intelligence.cv_classifier._run_clip_inference",
        return_value=[{"label": "garbage", "confidence": 0.21}],
    ):
        res = client.post(
            "/api/v1/images/analyze",
            headers=headers,
            files={"file": ("l.png", png, "image/png")},
        )
    assert res.status_code == 200 and res.json()["status"] == "uncertain"

    # Runtime inference exception -> error (never fabricates predictions)
    with patch(
        "app.intelligence.cv_classifier._run_clip_inference",
        side_effect=RuntimeError("CUDA out of memory"),
    ):
        res = client.post(
            "/api/v1/images/analyze",
            headers=headers,
            files={"file": ("x.png", png, "image/png")},
        )
    assert res.status_code == 200
    assert res.json()["status"] == "error"
    assert res.json()["predictions"] == []
