"""Domain services for report persistence, P0-aligned scoring, privacy & audit logging."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.base import utc_now
from app.db.models import (
    AuditEvent,
    InfrastructureReport,
    PriorityAssessment,
    ReportConfirmation,
    User,
)
from app.intelligence.duplicate_detection import P0_DUPLICATE_CONFIG, find_duplicates
from app.intelligence.priority_engine import calculate_priority
from app.schemas import CategorySlug, DuplicateRequest, PriorityRequest, ReportRecord

# Reuse P0 single source of truth from duplicate_detection.py
P0_DUPLICATE_MAX_DISTANCE_METERS = int(P0_DUPLICATE_CONFIG["max_distance_meters"])
P0_DUPLICATE_MIN_COMBINED_SCORE = float(P0_DUPLICATE_CONFIG["min_combined_score"])
P0_CONFIRMATION_BOOST_PER_VOTE = 1
P0_MAX_CONFIRMATION_BOOST = 6


def mask_email(email: str) -> str:
    trimmed = email.strip()
    if "@" not in trimmed:
        return "hidden"
    local, domain = trimmed.split("@", 1)
    prefix = local[: min(2, len(local))]
    return f"{prefix}***@{domain}"


def generalize_coord(value: float) -> float:
    return round(value, 3)


def generate_tracking_code(db: Session) -> str:
    """Generates a sequential server-side tracking code (CS-YYYY-NNNN)."""
    year = datetime.now(timezone.utc).year
    prefix = f"CS-{year}-"
    existing_codes = db.scalars(
        select(InfrastructureReport.tracking_code).where(
            InfrastructureReport.tracking_code.like(f"{prefix}%")
        )
    ).all()
    max_num = 1000
    for code in existing_codes:
        m = re.search(r"-(\d+)$", code)
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"{prefix}{max_num + 1}"


def record_audit_event(
    db: Session,
    *,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: str,
    details: dict[str, Any] | None = None,
) -> None:
    """Appends an immutable audit event. Strips credential-like keys defensively."""
    safe_details: dict[str, Any] = {}
    blocked = {"password", "password_hash", "token", "access_token", "secret", "secret_key"}
    for k, v in (details or {}).items():
        if k.lower() not in blocked:
            safe_details[k] = v

    db.add(
        AuditEvent(
            actor_id=actor.id if actor else None,
            actor_name=actor.full_name if actor else "System",
            actor_role=actor.role if actor else "system",
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details_json=json.dumps(safe_details),
            created_at=utc_now(),
        )
    )


def _to_iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def _to_record(r: InfrastructureReport) -> ReportRecord:
    first_hash = next((img.perceptual_hash for img in r.images if img.perceptual_hash), None)
    return ReportRecord(
        id=r.id,
        tracking_code=r.tracking_code,
        title=r.title,
        description=r.description,
        category=r.category,  # type: ignore[arg-type]
        latitude=r.latitude,
        longitude=r.longitude,
        ward=r.ward,
        status=r.status,
        image_hash=first_hash,
    )


def recompute_report_priority(
    db: Session,
    report: InfrastructureReport,
    *,
    exclude_self: bool = True,
) -> PriorityAssessment:
    """Recomputes explainable priority & similarity matches using established P0 logic."""
    other_reports = db.scalars(
        select(InfrastructureReport).where(
            InfrastructureReport.is_archived.is_(False),
            InfrastructureReport.status.notin_(["resolved", "dismissed"]),
        )
    ).all()

    report_img_hash = next((img.perceptual_hash for img in report.images if img.perceptual_hash), None)
    dup_res = find_duplicates(
        DuplicateRequest(
            title=report.title,
            description=report.description,
            category=report.category,  # type: ignore[arg-type]
            latitude=report.latitude,
            longitude=report.longitude,
            image_hash=report_img_hash,
            exclude_id=report.id if exclude_self else None,
            max_distance_meters=P0_DUPLICATE_MAX_DISTANCE_METERS,
            min_combined_score=P0_DUPLICATE_MIN_COMBINED_SCORE,
            existing_reports=[_to_record(r) for r in other_reports],
        )
    )
    matches = dup_res["matches"]

    confirm_count = int(
        db.scalar(
            select(func.count(ReportConfirmation.id)).where(
                ReportConfirmation.report_id == report.id
            )
        )
        or 0
    )

    now = utc_now()
    created = report.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    elapsed_hours = max(0.0, (now - created).total_seconds() / 3600.0)

    cat_slug: CategorySlug = report.category  # type: ignore[assignment]
    priority = calculate_priority(
        PriorityRequest(
            title=report.title,
            description=report.description,
            category=cat_slug,
            nearby_open_count=len(matches),
            elapsed_hours=elapsed_hours,
        )
    )

    # Apply P0 confirmation boost (+1 per confirmation, capped at +6)
    boost = min(P0_MAX_CONFIRMATION_BOOST, confirm_count * P0_CONFIRMATION_BOOST_PER_VOTE)
    score = min(100, priority["score"] + boost)
    factors = list(priority["factors"])
    if confirm_count > 0:
        factors[2] = {
            **factors[2],
            "score": min(20, factors[2]["score"] + boost),
            "explanation": f"{len(matches)} similar active report(s) + {confirm_count} community confirmation(s) (+{boost} pts).",
        }

    if score >= 80:
        level = "critical"
    elif score >= 60:
        level = "high"
    elif score >= 38:
        level = "medium"
    else:
        level = "low"

    if matches:
        top_match = matches[0]
        top_dist = top_match["distance_meters"]
        dist_note = (
            f"{top_dist}m away"
            if top_dist is not None
            else "Location unavailable for distance comparison"
        )
        similarity_note = (
            f"Potential similarity match (requires human review): {len(matches)} nearby report(s). "
            f"Closest: {top_match['tracking_code']} ({round(top_match['combined_score'] * 100)}% similarity, "
            f"{dist_note})."
        )
    else:
        similarity_note = None

    existing = report.priority_assessment
    if existing is None:
        existing = PriorityAssessment(
            report_id=report.id,
            score=score,
            level=level,
            suggested_category=cat_slug,
            source=priority["engine"],
            factors_json=json.dumps(factors),
            duplicate_candidate_ids_json=json.dumps([m["report_id"] for m in matches]),
            similarity_note=similarity_note,
        )
        db.add(existing)
    else:
        # Preserve admin override score & reason if present
        if existing.admin_override_score is not None:
            existing.score = existing.admin_override_score
            if existing.score >= 80:
                existing.level = "critical"
            elif existing.score >= 60:
                existing.level = "high"
            elif existing.score >= 38:
                existing.level = "medium"
            else:
                existing.level = "low"
        else:
            existing.score = score
            existing.level = level
        existing.factors_json = json.dumps(factors)
        existing.duplicate_candidate_ids_json = json.dumps([m["report_id"] for m in matches])
        existing.similarity_note = similarity_note

    return existing


def serialize_report(
    db: Session,
    report: InfrastructureReport,
    viewer: User | None,
) -> dict[str, Any]:
    """Serializes a report with strict server-side privacy redaction for non-admins."""
    is_admin = viewer is not None and viewer.role == "admin"
    lat = report.latitude if is_admin else generalize_coord(report.latitude)
    lng = report.longitude if is_admin else generalize_coord(report.longitude)
    reporter_email = (
        report.reporter.email if is_admin else mask_email(report.reporter.email)
    )

    confirm_count = int(
        db.scalar(
            select(func.count(ReportConfirmation.id)).where(
                ReportConfirmation.report_id == report.id
            )
        )
        or 0
    )

    pa = report.priority_assessment
    factors = json.loads(pa.factors_json) if pa else []
    dup_ids = json.loads(pa.duplicate_candidate_ids_json) if pa else []

    sorted_history = sorted(
        report.status_history,
        key=lambda h: (
            h.created_at.replace(tzinfo=timezone.utc)
            if h.created_at.tzinfo is None
            else h.created_at
        ),
    )

    return {
        "id": report.id,
        "tracking_code": report.tracking_code,
        "title": report.title,
        "description": report.description,
        "category": report.category,
        "status": report.status,
        "assigned_department_slug": report.assigned_department_slug,
        "verification_status": report.verification_status,
        "verified_at": _to_iso(report.verified_at),
        "latitude": lat,
        "longitude": lng,
        "coordinates_generalized": not is_admin,
        "address": report.address,
        "ward": report.ward,
        "reporter_name": report.reporter.full_name,
        "reporter_email": reporter_email,
        "cluster_id": report.cluster_id,
        "confirmations_count": confirm_count,
        "is_sample_data": report.is_sample_data,
        "is_archived": report.is_archived,
        "created_at": _to_iso(report.created_at) or "",
        "updated_at": _to_iso(report.updated_at) or "",
        "assessment": {
            "score": pa.score if pa else 0,
            "level": pa.level if pa else "low",
            "suggested_category": pa.suggested_category if pa else report.category,
            "source": pa.source if pa else "python-explainable-priority-v1",
            "factors": factors,
            "duplicate_candidate_ids": dup_ids,
            "similarity_note": pa.similarity_note if pa else None,
            "admin_override_score": pa.admin_override_score if pa else None,
            "admin_override_reason": pa.admin_override_reason if pa else None,
            "reviewed_at": _to_iso(pa.reviewed_at) if pa else None,
        },
        "status_history": [
            {
                "id": h.id,
                "previous_status": h.previous_status,
                "new_status": h.new_status,
                "changed_by_name": h.changed_by_name,
                "role": h.role,
                "note": h.note,
                "created_at": _to_iso(h.created_at) or "",
            }
            for h in sorted_history
        ],
        "resolution_evidence": [
            {
                "id": ev.id,
                # Never expose filesystem paths — return safe public API URL only
                "url": f"/api/v1/evidence/{ev.file_path}",
                "mime_type": ev.mime_type,
                "caption": ev.caption,
                "uploaded_at": _to_iso(ev.uploaded_at) or "",
            }
            for ev in report.resolution_evidence
        ],
    }
