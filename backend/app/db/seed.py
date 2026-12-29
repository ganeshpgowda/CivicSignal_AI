"""Idempotent database seed script for CivicSignal AI (P1a).

- Always safe to re-run: never creates duplicate records.
- Never overwrites existing user passwords.
- NEVER creates demo accounts when environment=production or enable_demo_seed=False.
- Stores bcrypt password hashes only.
- Preserves the 8 existing sample reports and P0 priority calculation logic.
"""

from __future__ import annotations

import json
from datetime import timedelta

import bcrypt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, settings as default_settings
from app.db.base import utc_now
from app.db.models import (
    AuditEvent,
    Department,
    InfrastructureReport,
    PriorityAssessment,
    ReportConfirmation,
    StatusHistory,
    User,
)
from app.intelligence.priority_engine import calculate_priority
from app.schemas import CategorySlug, PriorityRequest

DEPARTMENTS_DATA = [
    {"slug": "roads", "name": "Roads & Bridges Division", "short_name": "Roads", "sla_hours": 48},
    {"slug": "water", "name": "Water Supply & Sewerage Board", "short_name": "Water Board", "sla_hours": 12},
    {"slug": "electrical", "name": "Electrical & Streetlighting Cell", "short_name": "Electrical", "sla_hours": 36},
    {"slug": "sanitation", "name": "Solid Waste Management", "short_name": "Sanitation", "sla_hours": 24},
    {"slug": "parks_assets", "name": "Public Assets & Parks Dept.", "short_name": "Public Assets", "sla_hours": 72},
]

CATEGORY_TO_DEPT: dict[CategorySlug, str] = {
    "pothole": "roads",
    "water_leak": "water",
    "streetlight": "electrical",
    "garbage": "sanitation",
    "public_infra": "parks_assets",
}

SAMPLE_REPORTS_DATA = [
    {
        "tracking_code": "CS-2026-1001",
        "title": "Deep pothole near MG Road Metro Exit B",
        "description": "Large pothole (~1m wide) in the left lane directly after the metro bus bay. Two-wheelers are swerving sharply during evening rush hour.",
        "category": "pothole",
        "status": "triaged",
        "latitude": 12.9756,
        "longitude": 77.6066,
        "address": "MG Road, near Metro Exit B, Ashok Nagar",
        "ward": "Ward 111 — Shanthala Nagar",
        "cluster_id": "CLU-01",
        "hours_ago": 6,
        "nearby_open": 1,
    },
    {
        "tracking_code": "CS-2026-1002",
        "title": "Continuous water main leak flooding footpath",
        "description": "Clean drinking water has been gushing from a cracked valve near 12th Main junction for over 10 hours, submerging the pedestrian crossing.",
        "category": "water_leak",
        "status": "in_progress",
        "latitude": 12.9718,
        "longitude": 77.6412,
        "address": "100 Feet Road, 12th Main Junction, Indiranagar",
        "ward": "Ward 80 — Hoysala Nagar",
        "cluster_id": "CLU-02",
        "hours_ago": 11,
        "nearby_open": 1,
    },
    {
        "tracking_code": "CS-2026-1003",
        "title": "Four consecutive streetlights out on school lane",
        "description": "Entire stretch from the community park gate to the primary school entrance is completely dark after 6:30 PM.",
        "category": "streetlight",
        "status": "open",
        "latitude": 12.9631,
        "longitude": 77.6004,
        "address": "Richmond Road Cross, near Baldwin Gate",
        "ward": "Ward 117 — Shanthi Nagar",
        "cluster_id": None,
        "hours_ago": 18,
        "nearby_open": 0,
    },
    {
        "tracking_code": "CS-2026-1004",
        "title": "Overflowing community waste bin attracting stray animals",
        "description": "Garbage has not been cleared for three days behind the vegetable market. Waste is spilling onto the storm drain grate.",
        "category": "garbage",
        "status": "open",
        "latitude": 12.9345,
        "longitude": 77.6245,
        "address": "80 Feet Road, 4th Block Market, Koramangala",
        "ward": "Ward 151 — Koramangala",
        "cluster_id": None,
        "hours_ago": 27,
        "nearby_open": 0,
    },
    {
        "tracking_code": "CS-2026-1005",
        "title": "Collapsed footpath slabs outside bus shelter",
        "description": "Three concrete slabs have caved in leaving exposed rebar right where commuters step off the bus.",
        "category": "public_infra",
        "status": "resolved",
        "latitude": 12.9592,
        "longitude": 77.6476,
        "address": "Old Airport Road, Domlur Flyover Bus Bay",
        "ward": "Ward 112 — Domlur",
        "cluster_id": None,
        "hours_ago": 96,
        "nearby_open": 0,
    },
    {
        "tracking_code": "CS-2026-1006",
        "title": "Cracked asphalt near Church Street signal",
        "description": "Cluster of deep ruts forming in the left lane approaching the signal. Very close to the Metro Exit B pothole.",
        "category": "pothole",
        "status": "open",
        "latitude": 12.9742,
        "longitude": 77.6054,
        "address": "MG Road & Church Street Signal",
        "ward": "Ward 111 — Shanthala Nagar",
        "cluster_id": "CLU-01",
        "hours_ago": 14,
        "nearby_open": 1,
    },
    {
        "tracking_code": "CS-2026-1007",
        "title": "Damaged park bench and loose railing",
        "description": "Wooden slats broken on two benches near the jogging track; corner railing is wobbly.",
        "category": "public_infra",
        "status": "open",
        "latitude": 12.9765,
        "longitude": 77.5929,
        "address": "Cubbon Park, North Jogging Loop",
        "ward": "Ward 110 — Sampangiram Nagar",
        "cluster_id": None,
        "hours_ago": 42,
        "nearby_open": 0,
    },
    {
        "tracking_code": "CS-2026-1008",
        "title": "Standing water accumulation near subway entrance",
        "description": "Water collecting along the curb after overnight leak from uphill pipe junction.",
        "category": "water_leak",
        "status": "triaged",
        "latitude": 12.9711,
        "longitude": 77.6426,
        "address": "CMH Road & 100ft Rd Corner, Indiranagar",
        "ward": "Ward 80 — Hoysala Nagar",
        "cluster_id": "CLU-02",
        "hours_ago": 8,
        "nearby_open": 1,
    },
]


def hash_password(plain_password: str) -> str:
    return bcrypt.hashpw(plain_password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def seed_database(db: Session, cfg: Settings | None = None) -> dict[str, int]:
    """Idempotently seeds departments, optional dev/demo accounts, and sample reports."""
    active_cfg = cfg or default_settings
    created_counts = {"departments": 0, "users": 0, "reports": 0, "confirmations": 0}

    # 1. Seed 5 municipal departments
    for d in DEPARTMENTS_DATA:
        existing = db.scalar(select(Department).where(Department.slug == d["slug"]))
        if existing is None:
            db.add(Department(**d))
            created_counts["departments"] += 1
    db.flush()

    # 2. Seed demo accounts ONLY in explicit development/demo/test mode
    citizen_user: User | None = None
    admin_user: User | None = None
    if active_cfg.environment != "production" and active_cfg.enable_demo_seed:
        citizen_user = db.scalar(select(User).where(User.login_id == active_cfg.demo_citizen_id))
        if citizen_user is None:
            citizen_user = User(
                login_id=active_cfg.demo_citizen_id,
                email=active_cfg.demo_citizen_email,
                password_hash=hash_password(active_cfg.demo_citizen_password),
                full_name="Ananya Rao",
                role="citizen",
            )
            db.add(citizen_user)
            created_counts["users"] += 1

        admin_user = db.scalar(select(User).where(User.login_id == active_cfg.demo_admin_id))
        if admin_user is None:
            admin_user = User(
                login_id=active_cfg.demo_admin_id,
                email=active_cfg.demo_admin_email,
                password_hash=hash_password(active_cfg.demo_admin_password),
                full_name="Priya Menon",
                role="admin",
                department_slug="roads",
            )
            db.add(admin_user)
            created_counts["users"] += 1
        db.flush()

    # 3. Seed 8 sample reports ONLY if demo mode is enabled and citizen reporter exists
    if citizen_user is not None:
        now = utc_now()
        for item in SAMPLE_REPORTS_DATA:
            existing_report = db.scalar(
                select(InfrastructureReport).where(
                    InfrastructureReport.tracking_code == item["tracking_code"]
                )
            )
            if existing_report is not None:
                continue

            created_at = now - timedelta(hours=item["hours_ago"])
            category: CategorySlug = item["category"]
            report = InfrastructureReport(
                tracking_code=item["tracking_code"],
                reporter_id=citizen_user.id,
                title=item["title"],
                description=item["description"],
                category=category,
                status=item["status"],
                assigned_department_slug=CATEGORY_TO_DEPT[category],
                verification_status="verified" if item["status"] == "resolved" else "not_required",
                verified_by_id=admin_user.id if (item["status"] == "resolved" and admin_user) else None,
                verified_at=now if item["status"] == "resolved" else None,
                latitude=item["latitude"],
                longitude=item["longitude"],
                address=item["address"],
                ward=item["ward"],
                cluster_id=item["cluster_id"],
                is_sample_data=True,
                created_at=created_at,
                updated_at=now if item["status"] == "resolved" else created_at,
            )
            db.add(report)
            db.flush()

            # Compute P0-aligned explainable priority assessment
            priority_result = calculate_priority(
                PriorityRequest(
                    title=item["title"],
                    description=item["description"],
                    category=category,
                    nearby_open_count=item["nearby_open"],
                    elapsed_hours=float(item["hours_ago"]),
                    near_critical_facility=False,
                )
            )
            db.add(
                PriorityAssessment(
                    report_id=report.id,
                    score=priority_result["score"],
                    level=priority_result["level"],
                    suggested_category=category,
                    source=priority_result["engine"],
                    factors_json=json.dumps(priority_result["factors"]),
                    duplicate_candidate_ids_json="[]",
                )
            )

            # Initial append-only status history
            db.add(
                StatusHistory(
                    report_id=report.id,
                    changed_by_id=citizen_user.id,
                    changed_by_name=citizen_user.full_name,
                    role="citizen",
                    previous_status=None,
                    new_status="open",
                    note="Initial sample report seeded (P1a).",
                    created_at=created_at,
                )
            )
            if item["status"] != "open" and admin_user is not None:
                db.add(
                    StatusHistory(
                        report_id=report.id,
                        changed_by_id=admin_user.id,
                        changed_by_name=admin_user.full_name,
                        role="admin",
                        previous_status="open",
                        new_status=item["status"],
                        note=f"Sample report transitioned to {item['status']}.",
                        created_at=now,
                    )
                )

            db.add(
                AuditEvent(
                    actor_id=citizen_user.id,
                    actor_name=citizen_user.full_name,
                    actor_role="citizen",
                    action="report.seeded",
                    entity_type="infrastructure_report",
                    entity_id=report.id,
                    details_json=json.dumps({"tracking_code": report.tracking_code}),
                    created_at=created_at,
                )
            )

            # Add one demo confirmation on CS-2026-1001 for relational verification
            if item["tracking_code"] == "CS-2026-1001":
                db.add(ReportConfirmation(report_id=report.id, user_id=citizen_user.id))
                created_counts["confirmations"] += 1

            created_counts["reports"] += 1

    db.commit()
    return created_counts


if __name__ == "__main__":
    from app.db.session import SessionLocal

    with SessionLocal() as session:
        summary = seed_database(session)
        print("Seed completed:", summary)
