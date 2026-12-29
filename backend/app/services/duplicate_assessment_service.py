"""P2b: Database-backed duplicate candidate assessment service.

Compares an incoming report (or existing report) against active, non-archived
database reports using the single P0 duplicate-detection engine and stored
ReportImage perceptual hashes. Never merges or deletes reports.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import InfrastructureReport
from app.intelligence.duplicate_detection import P0_DUPLICATE_CONFIG, find_duplicates
from app.schemas import CategorySlug, DuplicateRequest, ReportRecord


def _report_to_record(report: InfrastructureReport) -> ReportRecord:
    first_hash: str | None = None
    for img in report.images:
        if img.perceptual_hash:
            first_hash = img.perceptual_hash
            break
    return ReportRecord(
        id=report.id,
        tracking_code=report.tracking_code,
        title=report.title,
        description=report.description,
        category=report.category,  # type: ignore[arg-type]
        latitude=report.latitude,
        longitude=report.longitude,
        ward=report.ward,
        status=report.status,
        image_hash=first_hash,
    )


def check_duplicates_against_db(
    db: Session,
    *,
    title: str,
    description: str,
    category: CategorySlug,
    latitude: float | None = None,
    longitude: float | None = None,
    image_hash: str | None = None,
    exclude_id: str | None = None,
) -> dict[str, Any]:
    """Queries active database reports and evaluates possible duplicate candidates."""
    active_reports = db.scalars(
        select(InfrastructureReport).where(
            InfrastructureReport.is_archived.is_(False),
            InfrastructureReport.status.notin_(["resolved", "dismissed"]),
        )
    ).all()

    return find_duplicates(
        DuplicateRequest(
            title=title,
            description=description,
            category=category,
            latitude=latitude,
            longitude=longitude,
            image_hash=image_hash,
            exclude_id=exclude_id,
            max_distance_meters=int(P0_DUPLICATE_CONFIG["max_distance_meters"]),
            min_combined_score=float(P0_DUPLICATE_CONFIG["min_combined_score"]),
            existing_reports=[_report_to_record(r) for r in active_reports],
        )
    )
