from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas import CategorySlug, PriorityLevel

ReportStatusLiteral = Literal["open", "triaged", "in_progress", "resolved", "dismissed"]
VerificationStatusLiteral = Literal[
    "not_required", "pending_verification", "verified", "reopened"
]
DepartmentSlugLiteral = Literal["roads", "water", "electrical", "sanitation", "parks_assets"]


# ---------------------------------------------------------------------------
# Auth schemas
# ---------------------------------------------------------------------------
class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=160)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=3, max_length=255, description="Login ID or email")
    password: str = Field(..., min_length=1, max_length=128)


class UserPublic(BaseModel):
    id: str
    login_id: str
    email: str
    full_name: str
    role: Literal["citizen", "admin"]
    department_slug: str | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserPublic


# ---------------------------------------------------------------------------
# Department schemas
# ---------------------------------------------------------------------------
class DepartmentOut(BaseModel):
    slug: str
    name: str
    short_name: str
    sla_hours: int
    is_active: bool


# ---------------------------------------------------------------------------
# Report schemas
# ---------------------------------------------------------------------------
class CreateReportRequest(BaseModel):
    title: str = Field(..., min_length=5, max_length=240)
    description: str = Field(..., min_length=10, max_length=4000)
    category: CategorySlug
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    address: str = Field(..., min_length=3, max_length=300)
    ward: str = Field(default="Ward — Pending Assignment", max_length=160)


class StatusUpdateRequest(BaseModel):
    status: ReportStatusLiteral
    note: str = Field(default="", max_length=1000)


class DepartmentAssignRequest(BaseModel):
    department_slug: DepartmentSlugLiteral
    note: str = Field(default="", max_length=500)


class PriorityOverrideRequest(BaseModel):
    score: int = Field(..., ge=0, le=100)
    reason: str = Field(..., min_length=3, max_length=1000)


class VerificationRequest(BaseModel):
    verification_status: Literal["verified", "reopened"]
    note: str = Field(default="", max_length=1000)


class PriorityFactorOut(BaseModel):
    label: str
    score: int
    max_score: int
    explanation: str


class PriorityAssessmentOut(BaseModel):
    score: int
    level: PriorityLevel
    suggested_category: CategorySlug
    source: str
    factors: list[PriorityFactorOut]
    duplicate_candidate_ids: list[str]
    similarity_note: str | None = None
    admin_override_score: int | None = None
    admin_override_reason: str | None = None
    reviewed_at: str | None = None


class StatusHistoryOut(BaseModel):
    id: str
    previous_status: str | None = None
    new_status: str
    changed_by_name: str
    role: str
    note: str
    created_at: str


class EvidenceOut(BaseModel):
    id: str
    url: str
    mime_type: str
    caption: str
    uploaded_at: str


class ReportImageOut(BaseModel):
    id: str
    report_id: str
    url: str
    mime_type: str
    size_bytes: int
    perceptual_hash: str
    uploaded_at: str
    priority_score: int
    priority_level: PriorityLevel
    duplicate_candidate_ids: list[str]
    similarity_note: str | None = None
    requires_human_review: bool = True


class ReportOut(BaseModel):
    id: str
    tracking_code: str
    title: str
    description: str
    category: CategorySlug
    status: ReportStatusLiteral
    assigned_department_slug: str | None = None
    verification_status: VerificationStatusLiteral
    verified_at: str | None = None
    latitude: float
    longitude: float
    coordinates_generalized: bool = False
    address: str
    ward: str
    reporter_name: str
    reporter_email: str
    cluster_id: str | None = None
    confirmations_count: int = 0
    is_sample_data: bool = False
    is_archived: bool = False
    created_at: str
    updated_at: str
    assessment: PriorityAssessmentOut
    status_history: list[StatusHistoryOut] = Field(default_factory=list)
    resolution_evidence: list[EvidenceOut] = Field(default_factory=list)


class ConfirmResponse(BaseModel):
    report_id: str
    tracking_code: str
    confirmations_count: int
    priority_score: int
    priority_level: PriorityLevel
    message: str


# ---------------------------------------------------------------------------
# Audit trail schemas
# ---------------------------------------------------------------------------
class AuditEventOut(BaseModel):
    id: str
    actor_id: str | None = None
    actor_name: str
    actor_role: str
    action: str
    entity_type: str
    entity_id: str
    details: dict
    created_at: str


class AuditTrailPage(BaseModel):
    items: list[AuditEventOut]
    total: int
    limit: int
    offset: int
