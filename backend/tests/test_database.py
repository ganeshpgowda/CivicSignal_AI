from __future__ import annotations

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.db.models import (
    AuditEvent,
    Department,
    InfrastructureReport,
    PriorityAssessment,
    ReportConfirmation,
    StatusHistory,
    User,
)
from app.db.seed import hash_password, seed_database
from app.db.session import build_engine

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _run_alembic_upgrade(db_url: str) -> None:
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")


def _make_dev_settings(db_url: str) -> Settings:
    return Settings(
        environment="test",
        database_url=db_url,
        secret_key="test-secret-key-not-for-production-use",
        enable_demo_seed=True,
        demo_citizen_id="CIT-1001",
        demo_citizen_email="citizen@civicsignal.in",
        demo_citizen_password="Citizen@2026",
        demo_admin_id="ADM-0001",
        demo_admin_email="admin@civicsignal.in",
        demo_admin_password="Admin@2026",
    )


def test_alembic_migration_on_fresh_and_existing_db(tmp_path: Path) -> None:
    db_file = tmp_path / "fresh_test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    # Upgrade fresh SQLite database
    _run_alembic_upgrade(db_url)
    eng = build_engine(db_url)
    tables = set(inspect(eng).get_table_names())
    expected = {
        "users",
        "departments",
        "infrastructure_reports",
        "priority_assessments",
        "status_history",
        "report_confirmations",
        "report_images",
        "resolution_evidence",
        "audit_events",
        "alembic_version",
    }
    assert expected.issubset(tables)

    # Re-running upgrade on an existing DB should be a clean no-op
    _run_alembic_upgrade(db_url)
    eng.dispose()


def test_database_constraints_and_foreign_keys(tmp_path: Path) -> None:
    db_file = tmp_path / "constraints_test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    _run_alembic_upgrade(db_url)

    eng = build_engine(db_url)
    Session = sessionmaker(bind=eng, expire_on_commit=False)

    with Session() as db:
        # Confirm SQLite foreign keys are enforced
        fk_state = db.execute(text("PRAGMA foreign_keys")).scalar()
        assert fk_state == 1

        # Foreign-key violation must fail
        bad_report = InfrastructureReport(
            tracking_code="CS-BAD-FK",
            reporter_id="non-existent-user-id",
            title="Bad FK",
            description="Testing FK enforcement",
            category="pothole",
            latitude=12.97,
            longitude=77.60,
            address="Test",
            ward="Ward 1",
        )
        db.add(bad_report)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Seed valid baseline user & report
        user = User(
            login_id="CIT-9001",
            email="test9001@example.com",
            password_hash=hash_password("Secret@123"),
            full_name="Test Citizen",
            role="citizen",
        )
        db.add(user)
        db.flush()

        report = InfrastructureReport(
            tracking_code="CS-UNIQ-1",
            reporter_id=user.id,
            title="Valid report",
            description="Valid description",
            category="pothole",
            latitude=12.97,
            longitude=77.60,
            address="Test",
            ward="Ward 1",
        )
        db.add(report)
        db.commit()

        # Duplicate tracking_code must fail
        dup_report = InfrastructureReport(
            tracking_code="CS-UNIQ-1",
            reporter_id=user.id,
            title="Duplicate tracking code",
            description="Should fail",
            category="pothole",
            latitude=12.97,
            longitude=77.60,
            address="Test",
            ward="Ward 1",
        )
        db.add(dup_report)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Unique (report_id, user_id) confirmation constraint
        db.add(ReportConfirmation(report_id=report.id, user_id=user.id))
        db.commit()
        db.add(ReportConfirmation(report_id=report.id, user_id=user.id))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Priority score bounds constraint (0–100)
        db.add(
            PriorityAssessment(
                report_id=report.id,
                score=150,
                level="critical",
                suggested_category="pothole",
                factors_json="[]",
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Append-only guard on StatusHistory
        hist = StatusHistory(
            report_id=report.id,
            changed_by_id=user.id,
            changed_by_name="Test Citizen",
            role="citizen",
            new_status="open",
            note="Initial",
        )
        db.add(hist)
        db.commit()
        hist.note = "Tampered"
        with pytest.raises(ValueError, match="append-only"):
            db.commit()
        db.rollback()

        # Append-only guard on AuditEvent
        evt = AuditEvent(
            actor_id=user.id,
            actor_name="Test Citizen",
            actor_role="citizen",
            action="test.created",
            entity_type="report",
            entity_id=report.id,
        )
        db.add(evt)
        db.commit()
        db.delete(evt)
        with pytest.raises(ValueError, match="append-only"):
            db.commit()
        db.rollback()

    eng.dispose()


def test_seed_idempotency_and_production_safety(tmp_path: Path) -> None:
    db_file = tmp_path / "seed_test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    _run_alembic_upgrade(db_url)

    eng = build_engine(db_url)
    Session = sessionmaker(bind=eng, expire_on_commit=False)

    # 1. Production mode must NEVER create demo accounts
    prod_cfg = Settings(
        environment="production",
        database_url=db_url,
        secret_key="a" * 40,
        enable_demo_seed=True,  # forced false in prod by seed guard
        demo_citizen_id="CIT-1001",
        demo_citizen_email="citizen@civicsignal.in",
        demo_citizen_password="Citizen@2026",
        demo_admin_id="ADM-0001",
        demo_admin_email="admin@civicsignal.in",
        demo_admin_password="Admin@2026",
    )
    with Session() as db:
        first_prod = seed_database(db, prod_cfg)
        assert first_prod["departments"] == 5
        assert first_prod["users"] == 0
        assert first_prod["reports"] == 0

    # 2. Dev/Test seed creates 2 demo users & 8 sample reports once
    dev_cfg = _make_dev_settings(db_url)
    with Session() as db:
        first_dev = seed_database(db, dev_cfg)
        assert first_dev["departments"] == 0
        assert first_dev["users"] == 2
        assert first_dev["reports"] == 8

        # Store existing admin hash to confirm re-seeding never overwrites passwords
        admin = db.scalar(select(User).where(User.login_id == "ADM-0001"))
        assert admin is not None
        assert admin.password_hash != "Admin@2026"
        assert admin.password_hash.startswith("$2")
        original_hash = admin.password_hash

        # Re-run seed — must be 100% idempotent
        second_dev = seed_database(db, dev_cfg)
        assert second_dev == {"departments": 0, "users": 0, "reports": 0, "confirmations": 0}

        admin_after = db.scalar(select(User).where(User.login_id == "ADM-0001"))
        assert admin_after is not None
        assert admin_after.password_hash == original_hash

        all_reports = db.scalars(select(InfrastructureReport)).all()
        assert len(all_reports) == 8
        assert all(r.is_sample_data is True for r in all_reports)
        assert len(db.scalars(select(Department)).all()) == 5

    eng.dispose()
