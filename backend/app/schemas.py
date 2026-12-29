from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

CategorySlug = Literal["pothole", "garbage", "streetlight", "water_leak", "public_infra"]
PriorityLevel = Literal["low", "medium", "high", "critical"]


class ReportRecord(BaseModel):
    id: str
    tracking_code: str = ""
    title: str
    description: str
    category: CategorySlug
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    ward: str = "Unassigned"
    status: str = "open"
    created_at: str | None = None
    image_hash: str | None = None


class ImageAnalysisResponse(BaseModel):
    engine: str
    width: int
    height: int
    format: str
    sharpness_score: float
    is_blurry: bool
    brightness: float
    exposure_label: Literal["dark", "balanced", "overexposed"]
    edge_density: float
    dark_region_ratio: float
    dominant_rgb: list[int]
    perceptual_hash: str
    visual_notes: list[str]
    disclaimer: str


class TextAnalysisRequest(BaseModel):
    title: str = ""
    description: str = Field(..., min_length=1)


class TextAnalysisResponse(BaseModel):
    engine: str
    keywords: list[str]
    suggested_category: CategorySlug
    category_scores: dict[str, float]
    summary: str
    urgency_signals: list[str]
    disclaimer: str


class DuplicateRequest(BaseModel):
    title: str = ""
    description: str = ""
    category: CategorySlug
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    image_hash: str | None = None
    exclude_id: str | None = None
    max_distance_meters: int = Field(default=750, ge=50, le=10000)
    min_combined_score: float = Field(default=0.30, ge=0.0, le=1.0)
    existing_reports: list[ReportRecord] = Field(default_factory=list)


class DuplicateMatch(BaseModel):
    report_id: str
    tracking_code: str
    title: str
    distance_meters: int | None = None
    text_similarity: float
    image_similarity: float | None = None
    combined_score: float
    same_category: bool
    reasons: list[str]
    requires_human_review: bool = True


class DuplicateResponse(BaseModel):
    engine: str
    matches: list[DuplicateMatch]
    requires_human_review: bool = True
    disclaimer: str = (
        "Similarity scores indicate possible duplicate reports only and never "
        "confirm duplication. Automatic merging or deletion is disabled; human review is required."
    )


class RecurringRequest(BaseModel):
    reports: list[ReportRecord]
    radius_meters: int = Field(default=400, ge=50, le=5000)
    min_samples: int = Field(default=2, ge=2, le=20)


class RecurringCluster(BaseModel):
    cluster_id: str
    center_lat: float
    center_lng: float
    radius_meters: int
    report_count: int
    report_ids: list[str]
    top_category: str
    wards: list[str]
    recurrence_risk: Literal["High", "Moderate", "Watch"]
    explanation: str


class RecurringResponse(BaseModel):
    engine: str
    clusters: list[RecurringCluster]
    total_clustered_reports: int


class PriorityRequest(BaseModel):
    title: str
    description: str
    category: CategorySlug
    nearby_open_count: int = Field(default=0, ge=0)
    elapsed_hours: float = Field(default=0.0, ge=0.0)
    near_critical_facility: bool = False


class PriorityFactor(BaseModel):
    label: str
    score: int
    max_score: int
    explanation: str


class PriorityResponse(BaseModel):
    engine: str
    score: int
    level: PriorityLevel
    factors: list[PriorityFactor]
    human_review_required: bool = True
    disclaimer: str
