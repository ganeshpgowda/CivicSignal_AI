"""SQLAlchemy 2.x ORM models for CivicSignal AI (P1a Database Foundation).

All identifiers use UUID strings for SQLite & PostgreSQL portability.
StatusHistory and AuditEvent are protected as append-only at the ORM level.
Uploaded image bytes are NEVER stored as base64 in database text columns.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('citizen', 'admin')", name="ck_users_role"),
        Index("ix_users_role", "role"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    login_id: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="citizen")
    department_slug: Mapped[str | None] = mapped_column(
        String(40), ForeignKey("departments.slug", ondelete="SET NULL"), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    department: Mapped[Department | None] = relationship(back_populates="users")
    reports: Mapped[list[InfrastructureReport]] = relationship(
        back_populates="reporter",
        foreign_keys="InfrastructureReport.reporter_id",
    )
    confirmations: Mapped[list[ReportConfirmation]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class Department(Base):
    __tablename__ = "departments"
    __table_args__ = (
        CheckConstraint("sla_hours > 0", name="ck_departments_sla_positive"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    slug: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    short_name: Mapped[str] = mapped_column(String(80), nullable=False)
    sla_hours: Mapped[int] = mapped_column(Integer, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    users: Mapped[list[User]] = relationship(back_populates="department")
    reports: Mapped[list[InfrastructureReport]] = relationship(back_populates="department")


class InfrastructureReport(Base):
    __tablename__ = "infrastructure_reports"
    __table_args__ = (
        CheckConstraint(
            "category IN ('pothole', 'garbage', 'streetlight', 'water_leak', 'public_infra')",
            name="ck_reports_category",
        ),
        CheckConstraint(
            "status IN ('open', 'triaged', 'in_progress', 'resolved', 'dismissed')",
            name="ck_reports_status",
        ),
        CheckConstraint(
            "verification_status IN ('not_required', 'pending_verification', 'verified', 'reopened')",
            name="ck_reports_verification_status",
        ),
        CheckConstraint("latitude >= -90.0 AND latitude <= 90.0", name="ck_reports_lat_range"),
        CheckConstraint("longitude >= -180.0 AND longitude <= 180.0", name="ck_reports_lng_range"),
        Index("ix_reports_status_category", "status", "category"),
        Index("ix_reports_lat_lng", "latitude", "longitude"),
        Index("ix_reports_ward", "ward"),
        Index("ix_reports_created_at", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    tracking_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    reporter_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="open")
    assigned_department_slug: Mapped[str | None] = mapped_column(
        String(40), ForeignKey("departments.slug", ondelete="SET NULL"), nullable=True, index=True
    )
    verification_status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="not_required"
    )
    verified_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    address: Mapped[str] = mapped_column(String(300), nullable=False)
    ward: Mapped[str] = mapped_column(String(160), nullable=False)
    cluster_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    is_sample_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    reporter: Mapped[User] = relationship(
        back_populates="reports", foreign_keys=[reporter_id]
    )
    verified_by: Mapped[User | None] = relationship(foreign_keys=[verified_by_id])
    department: Mapped[Department | None] = relationship(back_populates="reports")
    priority_assessment: Mapped[PriorityAssessment | None] = relationship(
        back_populates="report", uselist=False, cascade="all, delete-orphan"
    )
    status_history: Mapped[list[StatusHistory]] = relationship(
        back_populates="report"
    )
    confirmations: Mapped[list[ReportConfirmation]] = relationship(
        back_populates="report", cascade="all, delete-orphan"
    )
    images: Mapped[list[ReportImage]] = relationship(
        back_populates="report", cascade="all, delete-orphan"
    )
    resolution_evidence: Mapped[list[ResolutionEvidence]] = relationship(
        back_populates="report", cascade="all, delete-orphan"
    )


class PriorityAssessment(Base):
    __tablename__ = "priority_assessments"
    __table_args__ = (
        CheckConstraint("score >= 0 AND score <= 100", name="ck_priority_score_range"),
        CheckConstraint(
            "admin_override_score IS NULL OR (admin_override_score >= 0 AND admin_override_score <= 100)",
            name="ck_priority_override_range",
        ),
        CheckConstraint(
            "level IN ('low', 'medium', 'high', 'critical')",
            name="ck_priority_level",
        ),
        Index("ix_priority_score", "score"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    report_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("infrastructure_reports.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    level: Mapped[str] = mapped_column(String(20), nullable=False)
    suggested_category: Mapped[str] = mapped_column(String(40), nullable=False)
    source: Mapped[str] = mapped_column(String(40), nullable=False, default="python-explainable-priority-v1")
    factors_json: Mapped[str] = mapped_column(Text, nullable=False)
    duplicate_candidate_ids_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    similarity_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    admin_override_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    admin_override_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    report: Mapped[InfrastructureReport] = relationship(back_populates="priority_assessment")
    reviewed_by: Mapped[User | None] = relationship(foreign_keys=[reviewed_by_id])


class StatusHistory(Base):
    __tablename__ = "status_history"
    __table_args__ = (
        CheckConstraint(
            "new_status IN ('open', 'triaged', 'in_progress', 'resolved', 'dismissed')",
            name="ck_status_history_new_status",
        ),
        CheckConstraint("role IN ('citizen', 'admin', 'system')", name="ck_status_history_role"),
        Index("ix_status_history_report_created", "report_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    report_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("infrastructure_reports.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    changed_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    changed_by_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    previous_status: Mapped[str | None] = mapped_column(String(30), nullable=True)
    new_status: Mapped[str] = mapped_column(String(30), nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )

    report: Mapped[InfrastructureReport] = relationship(back_populates="status_history")
    changed_by: Mapped[User | None] = relationship(foreign_keys=[changed_by_id])


class ReportConfirmation(Base):
    __tablename__ = "report_confirmations"
    __table_args__ = (
        UniqueConstraint("report_id", "user_id", name="uq_report_confirmations_report_user"),
        Index("ix_report_confirmations_report", "report_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    report_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("infrastructure_reports.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    report: Mapped[InfrastructureReport] = relationship(back_populates="confirmations")
    user: Mapped[User] = relationship(back_populates="confirmations")


class ReportImage(Base):
    """Metadata only — stores filesystem/object-storage path, NEVER base64 bytes."""

    __tablename__ = "report_images"
    __table_args__ = (
        Index("ix_report_images_phash", "perceptual_hash"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    report_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("infrastructure_reports.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(80), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    perceptual_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    report: Mapped[InfrastructureReport] = relationship(back_populates="images")


class ResolutionEvidence(Base):
    """Proof-of-repair metadata — stores file path, NEVER base64 bytes."""

    __tablename__ = "resolution_evidence"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    report_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("infrastructure_reports.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    uploaded_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(80), nullable=False, default="image/jpeg")
    caption: Mapped[str] = mapped_column(Text, nullable=False, default="")
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    report: Mapped[InfrastructureReport] = relationship(back_populates="resolution_evidence")
    uploaded_by: Mapped[User | None] = relationship(foreign_keys=[uploaded_by_id])


class AuditEvent(Base):
    """Append-only platform-wide audit event log."""

    __tablename__ = "audit_events"
    __table_args__ = (
        Index("ix_audit_events_action_created", "action", "created_at"),
        Index("ix_audit_events_entity", "entity_type", "entity_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    actor_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    actor_role: Mapped[str] = mapped_column(String(20), nullable=False)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(80), nullable=False)
    details_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )

    actor: Mapped[User | None] = relationship(foreign_keys=[actor_id])


# ---------------------------------------------------------------------------
# Application-level append-only guards for StatusHistory and AuditEvent
# ---------------------------------------------------------------------------
@event.listens_for(StatusHistory, "before_update")
def _prevent_status_history_update(_mapper: Any, _connection: Any, _target: StatusHistory) -> None:
    raise ValueError("StatusHistory is append-only and cannot be modified.")


@event.listens_for(StatusHistory, "before_delete")
def _prevent_status_history_delete(_mapper: Any, _connection: Any, _target: StatusHistory) -> None:
    raise ValueError("StatusHistory is append-only and cannot be deleted.")


@event.listens_for(AuditEvent, "before_update")
def _prevent_audit_event_update(_mapper: Any, _connection: Any, _target: AuditEvent) -> None:
    raise ValueError("AuditEvent is append-only and cannot be modified.")


@event.listens_for(AuditEvent, "before_delete")
def _prevent_audit_event_delete(_mapper: Any, _connection: Any, _target: AuditEvent) -> None:
    raise ValueError("AuditEvent is append-only and cannot be deleted.")
