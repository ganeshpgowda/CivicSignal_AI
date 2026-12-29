"""P2a authenticated AI image intelligence API endpoint."""

from __future__ import annotations

import asyncio
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from app.core.security import require_citizen_or_admin
from app.db.models import User
from app.intelligence.cv_classifier import MAX_IMAGE_BYTES, analyze_infrastructure_image

router = APIRouter(prefix="/api/v1/images", tags=["AI Image Intelligence"])

INFERENCE_TIMEOUT_SECONDS = 15.0


class PredictionItem(BaseModel):
    label: str
    confidence: float = Field(..., ge=0.0, le=1.0)


class ImageQualitySummary(BaseModel):
    width: int
    height: int
    format: str
    sharpness_score: float
    is_blurry: bool
    brightness: float
    exposure_label: Literal["dark", "balanced", "overexposed"]
    edge_density: float
    perceptual_hash: str
    visual_notes: list[str]


class ImageIntelligenceResponse(BaseModel):
    status: Literal["success", "uncertain", "unavailable", "error"]
    model: str
    predictions: list[PredictionItem] = Field(default_factory=list)
    quality: ImageQualitySummary
    explanation: str
    requires_human_review: bool = True


@router.post("/analyze", response_model=ImageIntelligenceResponse)
async def analyze_image_intelligence_endpoint(
    _current_user: Annotated[User, Depends(require_citizen_or_admin)],
    file: UploadFile = File(...),
) -> ImageIntelligenceResponse:
    """Validates and analyses an uploaded JPEG/PNG/WEBP image in memory (no duplicate copies)."""
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Image exceeds the 5 MB maximum upload size.",
        )

    try:
        result = await asyncio.wait_for(
            asyncio.to_thread(analyze_infrastructure_image, content),
            timeout=INFERENCE_TIMEOUT_SECONDS,
        )
    except OverflowError as exc:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail=str(exc)
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Image analysis timed out. You may continue submitting your report manually.",
        ) from exc

    return ImageIntelligenceResponse(**result)
