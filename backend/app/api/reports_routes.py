from __future__ import annotations

import io
import json
import os
import re
import uuid
from datetime import timezone
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from PIL import Image
from sqlalchemy import desc, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api_schemas import (
    AuditEventOut,
    AuditTrailPage,
    ConfirmResponse,
    CreateReportRequest,
    DepartmentAssignRequest,
    DepartmentOut,
    EvidenceOut,
    PriorityOverrideRequest,
    ReportImageOut,
    ReportOut,
    StatusUpdateRequest,
    VerificationRequest,
)
from app.core.security import (
    get_optional_user,
    require_admin,
    require_citizen_or_admin,
)
from app.db.base import utc_now
from app.db.models import (
    AuditEvent,
    Department,
    InfrastructureReport,
    PriorityAssessment,
    ReportConfirmation,
    ReportImage,
    ResolutionEvidence,
    StatusHistory,
    User,
)
from app.db.session import get_db
from app.intelligence.image_analysis import compute_dhash
from app.services.duplicate_assessment_service import check_duplicates_against_db
from app.services.report_service import (
    generate_tracking_code,
    recompute_report_priority,
    record_audit_event,
    serialize_report,
)
from app.schemas import CategorySlug, DuplicateResponse
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/v1", tags=["Reports & Operations"])

CATEGORY_TO_DEFAULT_DEPT = {
    "pothole": "roads",
    "water_leak": "water",
    "streetlight": "electrical",
    "garbage": "sanitation",
    "public_infra": "parks_assets",
}

MAX_EVIDENCE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_IMAGE_FORMATS = {"JPEG": (".jpg", "image/jpeg"), "PNG": (".png", "image/png"), "WEBP": (".webp", "image/webp")}
_SAFE_FILENAME_RE = re.compile(r"^[0-9a-f]{32}\.(jpg|png|webp)$")


def _evidence_dir() -> Path:
    configured = os.getenv("UPLOAD_DIR", "")
    base = Path(configured) if configured else Path(__file__).resolve().parents[2] / "uploads" / "evidence"
    base.mkdir(parents=True, exist_ok=True)
    return base.resolve()


def _report_images_dir() -> Path:
    configured = os.getenv("REPORT_IMAGES_DIR", "")
    base = Path(configured) if configured else Path(__file__).resolve().parents[2] / "uploads" / "report_images"
    base.mkdir(parents=True, exist_ok=True)
    return base.resolve()


def _round_distance_50m(distance_meters: int | None) -> int | None:
    if distance_meters is None:
        return None
    return int(round(distance_meters / 50.0) * 50)


def _validate_and_decode_image(content: bytes) -> tuple[str, str, str, str]:
    """Validates actual image bytes (never trusts filename/MIME) and computes server-side dHash.

    Returns (ext, mime_type, fmt, perceptual_hash).
    """
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > MAX_EVIDENCE_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 5 MB maximum size.")
    try:
        with Image.open(io.BytesIO(content)) as img:
            img.verify()
        with Image.open(io.BytesIO(content)) as img2:
            fmt = (img2.format or "").upper()
            if fmt not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(
                    status_code=400,
                    detail=f"Unsupported image format '{fmt}'. Allowed: JPEG, PNG, WEBP.",
                )
            phash = compute_dhash(img2.convert("RGB"))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.") from exc

    ext, mime_type = ALLOWED_IMAGE_FORMATS[fmt]
    return ext, mime_type, fmt, phash


def _get_report_or_404(db: Session, id_or_tracking: str) -> InfrastructureReport:
    report = db.scalar(
        select(InfrastructureReport).where(
            or_(
                InfrastructureReport.id == id_or_tracking,
                func.lower(InfrastructureReport.tracking_code) == id_or_tracking.strip().lower(),
            ),
            InfrastructureReport.is_archived.is_(False),
        )
    )
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    return report


# ---------------------------------------------------------------------------
# Departments
# ---------------------------------------------------------------------------
@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(db: Annotated[Session, Depends(get_db)]) -> list[DepartmentOut]:
    depts = db.scalars(
        select(Department).where(Department.is_active.is_(True)).order_by(Department.name)
    ).all()
    return [
        DepartmentOut(
            slug=d.slug,
            name=d.name,
            short_name=d.short_name,
            sla_hours=d.sla_hours,
            is_active=d.is_active,
        )
        for d in depts
    ]


# ---------------------------------------------------------------------------
# P2b Database-Backed Duplicate Check (advisory only — never blocks/merges)
# ---------------------------------------------------------------------------
class CheckDuplicatesRequest(BaseModel):
    title: str = ""
    description: str = ""
    category: CategorySlug
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    image_hash: str | None = None
    exclude_id: str | None = None


@router.post("/reports/check-duplicates", response_model=DuplicateResponse)
def check_duplicates_endpoint(
    req: CheckDuplicatesRequest,
    current_user: Annotated[User, Depends(require_citizen_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> DuplicateResponse:
    """Checks an incoming report against active DB records using P0 thresholds.

    Internal matching uses exact Haversine distance. For citizen callers, returned
    distances are rounded to the nearest 50m to reduce coordinate-triangulation risk.
    """
    result = check_duplicates_against_db(
        db,
        title=req.title,
        description=req.description,
        category=req.category,
        latitude=req.latitude,
        longitude=req.longitude,
        image_hash=req.image_hash,
        exclude_id=req.exclude_id,
    )
    if current_user.role != "admin":
        for match in result["matches"]:
            raw_dist = match["distance_meters"]
            if raw_dist is not None:
                rounded = _round_distance_50m(raw_dist)
                match["distance_meters"] = rounded
                match["reasons"] = [
                    f"~{rounded}m away (rounded to 50m for privacy)"
                    if r.endswith("m away (Haversine)")
                    else r
                    for r in match["reasons"]
                ]
    return DuplicateResponse(**result)


# ---------------------------------------------------------------------------
# Reports CRUD & Confirmation
# ---------------------------------------------------------------------------
@router.get("/reports", response_model=list[ReportOut])
def list_reports(
    db: Annotated[Session, Depends(get_db)],
    viewer: Annotated[User | None, Depends(get_optional_user)],
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    department: str | None = Query(default=None),
    ward: str | None = Query(default=None),
) -> list[dict]:
    stmt = select(InfrastructureReport).where(InfrastructureReport.is_archived.is_(False))
    if category:
        stmt = stmt.where(InfrastructureReport.category == category)
    if status_filter:
        stmt = stmt.where(InfrastructureReport.status == status_filter)
    if department:
        stmt = stmt.where(InfrastructureReport.assigned_department_slug == department)
    if ward:
        stmt = stmt.where(InfrastructureReport.ward == ward)

    reports = db.scalars(stmt.order_by(desc(InfrastructureReport.created_at))).all()
    return [serialize_report(db, r, viewer) for r in reports]


@router.get("/reports/{id_or_tracking}", response_model=ReportOut)
def get_report(
    id_or_tracking: str,
    db: Annotated[Session, Depends(get_db)],
    viewer: Annotated[User | None, Depends(get_optional_user)],
) -> dict:
    report = _get_report_or_404(db, id_or_tracking)
    return serialize_report(db, report, viewer)


@router.post("/reports", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def create_report(
    req: CreateReportRequest,
    current_user: Annotated[User, Depends(require_citizen_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    try:
        tracking_code = generate_tracking_code(db)
        default_dept = CATEGORY_TO_DEFAULT_DEPT[req.category]
        now = utc_now()

        report = InfrastructureReport(
            tracking_code=tracking_code,
            reporter_id=current_user.id,
            title=req.title.strip(),
            description=req.description.strip(),
            category=req.category,
            status="open",
            assigned_department_slug=default_dept,
            verification_status="not_required",
            latitude=req.latitude,
            longitude=req.longitude,
            address=req.address.strip(),
            ward=req.ward.strip() or "Ward — Pending Assignment",
            is_sample_data=False,
            is_archived=False,
            created_at=now,
            updated_at=now,
        )
        db.add(report)
        db.flush()

        recompute_report_priority(db, report, exclude_self=True)

        db.add(
            StatusHistory(
                report_id=report.id,
                changed_by_id=current_user.id,
                changed_by_name=current_user.full_name,
                role=current_user.role,
                previous_status=None,
                new_status="open",
                note="Initial report submitted.",
                created_at=now,
            )
        )
        record_audit_event(
            db,
            actor=current_user,
            action="report.created",
            entity_type="infrastructure_report",
            entity_id=report.id,
            details={"tracking_code": tracking_code, "category": req.category},
        )
        db.commit()
        db.refresh(report)
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save report; transaction rolled back.",
        ) from exc

    return serialize_report(db, report, current_user)


@router.post("/reports/{report_id}/confirm", response_model=ConfirmResponse)
def confirm_report(
    report_id: str,
    current_user: Annotated[User, Depends(require_citizen_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> ConfirmResponse:
    report = _get_report_or_404(db, report_id)
    try:
        db.add(ReportConfirmation(report_id=report.id, user_id=current_user.id))
        db.flush()
        assessment = recompute_report_priority(db, report, exclude_self=True)
        record_audit_event(
            db,
            actor=current_user,
            action="report.confirmed",
            entity_type="infrastructure_report",
            entity_id=report.id,
            details={"tracking_code": report.tracking_code},
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already confirmed this report.",
        ) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to confirm report.",
        ) from exc

    total = int(
        db.scalar(
            select(func.count(ReportConfirmation.id)).where(
                ReportConfirmation.report_id == report.id
            )
        )
        or 0
    )
    return ConfirmResponse(
        report_id=report.id,
        tracking_code=report.tracking_code,
        confirmations_count=total,
        priority_score=assessment.score,
        priority_level=assessment.level,  # type: ignore[arg-type]
        message="Community confirmation recorded.",
    )


# ---------------------------------------------------------------------------
# Administrative Mutations (require_admin strictly enforced)
# ---------------------------------------------------------------------------
@router.patch("/reports/{report_id}/status", response_model=ReportOut)
def update_status(
    report_id: str,
    req: StatusUpdateRequest,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    report = _get_report_or_404(db, report_id)
    prev_status = report.status
    now = utc_now()
    try:
        report.status = req.status
        if req.status == "resolved":
            report.verification_status = "pending_verification"
        report.updated_at = now

        note = req.note.strip() or f"Status changed from {prev_status} to {req.status}."
        db.add(
            StatusHistory(
                report_id=report.id,
                changed_by_id=admin.id,
                changed_by_name=admin.full_name,
                role="admin",
                previous_status=prev_status,
                new_status=req.status,
                note=note,
                created_at=now,
            )
        )
        record_audit_event(
            db,
            actor=admin,
            action="report.status_updated",
            entity_type="infrastructure_report",
            entity_id=report.id,
            details={"from": prev_status, "to": req.status, "note": note},
        )
        db.commit()
        db.refresh(report)
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update status.",
        ) from exc

    return serialize_report(db, report, admin)


@router.patch("/reports/{report_id}/department", response_model=ReportOut)
def assign_department(
    report_id: str,
    req: DepartmentAssignRequest,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    report = _get_report_or_404(db, report_id)
    dept = db.scalar(select(Department).where(Department.slug == req.department_slug))
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")

    prev_dept = report.assigned_department_slug
    now = utc_now()
    try:
        report.assigned_department_slug = dept.slug
        report.updated_at = now
        note = req.note.strip() or f"Assigned to {dept.name}."

        db.add(
            StatusHistory(
                report_id=report.id,
                changed_by_id=admin.id,
                changed_by_name=admin.full_name,
                role="admin",
                previous_status=report.status,
                new_status=report.status,
                note=note,
                created_at=now,
            )
        )
        record_audit_event(
            db,
            actor=admin,
            action="report.department_assigned",
            entity_type="infrastructure_report",
            entity_id=report.id,
            details={"from": prev_dept, "to": dept.slug},
        )
        db.commit()
        db.refresh(report)
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to assign department.",
        ) from exc

    return serialize_report(db, report, admin)


@router.patch("/reports/{report_id}/priority-override", response_model=ReportOut)
def override_priority(
    report_id: str,
    req: PriorityOverrideRequest,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    report = _get_report_or_404(db, report_id)
    now = utc_now()
    level = (
        "critical" if req.score >= 80 else "high" if req.score >= 60 else "medium" if req.score >= 38 else "low"
    )
    try:
        pa = report.priority_assessment
        if pa is None:
            pa = PriorityAssessment(
                report_id=report.id,
                score=req.score,
                level=level,
                suggested_category=report.category,
                factors_json="[]",
            )
            db.add(pa)
        pa.admin_override_score = req.score
        pa.admin_override_reason = req.reason.strip()
        pa.score = req.score
        pa.level = level
        pa.reviewed_by_id = admin.id
        pa.reviewed_at = now
        report.updated_at = now

        note = f"Priority overridden to {req.score}/100: {req.reason.strip()}"
        db.add(
            StatusHistory(
                report_id=report.id,
                changed_by_id=admin.id,
                changed_by_name=admin.full_name,
                role="admin",
                previous_status=report.status,
                new_status=report.status,
                note=note,
                created_at=now,
            )
        )
        record_audit_event(
            db,
            actor=admin,
            action="report.priority_overridden",
            entity_type="infrastructure_report",
            entity_id=report.id,
            details={"override_score": req.score, "reason": req.reason.strip()},
        )
        db.commit()
        db.refresh(report)
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to override priority.",
        ) from exc

    return serialize_report(db, report, admin)


@router.patch("/reports/{report_id}/verify", response_model=ReportOut)
def verify_report(
    report_id: str,
    req: VerificationRequest,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    report = _get_report_or_404(db, report_id)
    prev_status = report.status
    now = utc_now()
    try:
        report.verification_status = req.verification_status
        report.verified_by_id = admin.id
        report.verified_at = now
        if req.verification_status == "reopened":
            report.status = "in_progress"
        report.updated_at = now

        note = req.note.strip() or f"Resolution marked {req.verification_status} by administrator."
        db.add(
            StatusHistory(
                report_id=report.id,
                changed_by_id=admin.id,
                changed_by_name=admin.full_name,
                role="admin",
                previous_status=prev_status,
                new_status=report.status,
                note=note,
                created_at=now,
            )
        )
        record_audit_event(
            db,
            actor=admin,
            action="report.verification_updated",
            entity_type="infrastructure_report",
            entity_id=report.id,
            details={"verification_status": req.verification_status, "note": note},
        )
        db.commit()
        db.refresh(report)
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to verify report.",
        ) from exc

    return serialize_report(db, report, admin)


# ---------------------------------------------------------------------------
# Citizen / Admin Report Image Attachment (server-side dHash persistence)
# ---------------------------------------------------------------------------
@router.post(
    "/reports/{report_id}/images",
    response_model=ReportImageOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_report_image(
    report_id: str,
    current_user: Annotated[User, Depends(require_citizen_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    file: UploadFile = File(...),
) -> ReportImageOut:
    """Attaches a validated photograph to a report, computes dHash server-side,
    persists ReportImage metadata, and recomputes advisory similarity matches.
    """
    report = _get_report_or_404(db, report_id)

    # Citizens may only attach images to their own reports; admins may attach to any.
    if current_user.role != "admin" and report.reporter_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to attach images to this report.",
        )

    content = await file.read()
    ext, mime_type, _fmt, phash = _validate_and_decode_image(content)

    safe_name = f"{uuid.uuid4().hex}{ext}"
    target_dir = _report_images_dir()
    target_path = (target_dir / safe_name).resolve()
    if target_path.parent != target_dir:
        raise HTTPException(status_code=400, detail="Invalid upload target path.")

    target_path.write_bytes(content)
    now = utc_now()
    try:
        img_row = ReportImage(
            report_id=report.id,
            file_path=safe_name,
            mime_type=mime_type,
            size_bytes=len(content),
            perceptual_hash=phash,
            uploaded_at=now,
        )
        db.add(img_row)
        db.flush()
        db.refresh(report)

        assessment = recompute_report_priority(db, report, exclude_self=True)
        record_audit_event(
            db,
            actor=current_user,
            action="report.image_attached",
            entity_type="report_image",
            entity_id=img_row.id,
            details={
                "report_id": report.id,
                "mime_type": mime_type,
                "size_bytes": len(content),
                "has_perceptual_hash": True,
            },
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        if target_path.exists():
            target_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to persist report image metadata.",
        ) from exc

    dup_ids = json.loads(assessment.duplicate_candidate_ids_json) if assessment.duplicate_candidate_ids_json else []
    return ReportImageOut(
        id=img_row.id,
        report_id=report.id,
        url=f"/api/v1/report-images/{safe_name}",
        mime_type=mime_type,
        size_bytes=len(content),
        perceptual_hash=phash,
        uploaded_at=now.isoformat(),
        priority_score=assessment.score,
        priority_level=assessment.level,  # type: ignore[arg-type]
        duplicate_candidate_ids=dup_ids,
        similarity_note=assessment.similarity_note,
        requires_human_review=True,
    )


@router.get("/report-images/{filename}")
def serve_report_image(filename: str) -> FileResponse:
    """Safely serves only UUID-named validated report images (blocks path traversal)."""
    if not _SAFE_FILENAME_RE.match(filename):
        raise HTTPException(status_code=400, detail="Invalid report image filename.")
    target_dir = _report_images_dir()
    target_path = (target_dir / filename).resolve()
    if target_path.parent != target_dir or not target_path.is_file():
        raise HTTPException(status_code=404, detail="Report image not found.")
    return FileResponse(target_path)


# ---------------------------------------------------------------------------
# Resolution Evidence Upload (Admin only, magic-byte verified, UUID filenames)
# ---------------------------------------------------------------------------
@router.post(
    "/reports/{report_id}/evidence",
    response_model=EvidenceOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_evidence(
    report_id: str,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
    file: UploadFile = File(...),
    caption: str = Form(default=""),
) -> EvidenceOut:
    report = _get_report_or_404(db, report_id)
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > MAX_EVIDENCE_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 5 MB maximum size.")

    # Validate actual image binary content (ignore user filename & declared MIME)
    try:
        with Image.open(io.BytesIO(content)) as img:
            img.verify()
        with Image.open(io.BytesIO(content)) as img2:
            fmt = (img2.format or "").upper()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.") from exc

    if fmt not in ALLOWED_IMAGE_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported image format '{fmt}'. Allowed: JPEG, PNG, WEBP.",
        )

    ext, mime_type = ALLOWED_IMAGE_FORMATS[fmt]
    safe_name = f"{uuid.uuid4().hex}{ext}"
    target_dir = _evidence_dir()
    target_path = (target_dir / safe_name).resolve()
    if target_path.parent != target_dir:
        raise HTTPException(status_code=400, detail="Invalid upload target path.")

    target_path.write_bytes(content)
    now = utc_now()
    try:
        ev = ResolutionEvidence(
            report_id=report.id,
            uploaded_by_id=admin.id,
            file_path=safe_name,
            mime_type=mime_type,
            caption=caption.strip(),
            uploaded_at=now,
        )
        report.verification_status = "pending_verification"
        report.updated_at = now
        db.add(ev)
        db.flush()

        record_audit_event(
            db,
            actor=admin,
            action="report.evidence_uploaded",
            entity_type="resolution_evidence",
            entity_id=ev.id,
            details={"report_id": report.id, "mime_type": mime_type, "size_bytes": len(content)},
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        if target_path.exists():
            target_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save evidence metadata.",
        ) from exc

    return EvidenceOut(
        id=ev.id,
        url=f"/api/v1/evidence/{safe_name}",
        mime_type=mime_type,
        caption=ev.caption,
        uploaded_at=now.isoformat(),
    )


@router.get("/evidence/{filename}")
def serve_evidence(filename: str) -> FileResponse:
    """Safely serves only UUID-named validated evidence images (blocks path traversal)."""
    if not _SAFE_FILENAME_RE.match(filename):
        raise HTTPException(status_code=400, detail="Invalid evidence filename.")
    target_dir = _evidence_dir()
    target_path = (target_dir / filename).resolve()
    if target_path.parent != target_dir or not target_path.is_file():
        raise HTTPException(status_code=404, detail="Evidence file not found.")
    return FileResponse(target_path)


# ---------------------------------------------------------------------------
# Audit Trail (Admin only, paginated, UTC chronological descending)
# ---------------------------------------------------------------------------
@router.get("/audit-trail", response_model=AuditTrailPage)
def list_audit_trail(
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> AuditTrailPage:
    total = int(db.scalar(select(func.count(AuditEvent.id))) or 0)
    rows = db.scalars(
        select(AuditEvent)
        .order_by(desc(AuditEvent.created_at))
        .offset(offset)
        .limit(limit)
    ).all()

    items: list[AuditEventOut] = []
    for row in rows:
        dt = row.created_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        items.append(
            AuditEventOut(
                id=row.id,
                actor_id=row.actor_id,
                actor_name=row.actor_name,
                actor_role=row.actor_role,
                action=row.action,
                entity_type=row.entity_type,
                entity_id=row.entity_id,
                details=json.loads(row.details_json) if row.details_json else {},
                created_at=dt.isoformat(),
            )
        )

    return AuditTrailPage(items=items, total=total, limit=limit, offset=offset)
