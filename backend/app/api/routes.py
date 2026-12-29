from __future__ import annotations

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.intelligence.duplicate_detection import find_duplicates
from app.intelligence.image_analysis import HAS_IMAGEHASH, HAS_OPENCV, analyze_image_bytes
from app.intelligence.priority_engine import calculate_priority
from app.intelligence.recurring_issues import HAS_SKLEARN, detect_recurring_hotspots
from app.intelligence.text_analysis import HAS_SPACY, analyze_report_text
from app.schemas import (
    DuplicateRequest,
    DuplicateResponse,
    ImageAnalysisResponse,
    PriorityRequest,
    PriorityResponse,
    RecurringRequest,
    RecurringResponse,
    TextAnalysisRequest,
    TextAnalysisResponse,
)

router = APIRouter(prefix="/api/v1", tags=["CivicSignal Intelligence"])

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB limit


@router.get("/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "service": "CivicSignal AI Local Intelligence Backend",
        "libraries": {
            "opencv": HAS_OPENCV,
            "imagehash": HAS_IMAGEHASH,
            "spacy_model": HAS_SPACY,
            "scikit_learn": HAS_SKLEARN,
        },
    }


@router.post("/analyze/image", response_model=ImageAnalysisResponse)
async def analyze_image_endpoint(file: UploadFile = File(...)) -> ImageAnalysisResponse:
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded file must be an image.")
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds 5 MB limit.")
    try:
        result = analyze_image_bytes(content)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Could not process image: {exc}") from exc
    return ImageAnalysisResponse(**result)


@router.post("/analyze/text", response_model=TextAnalysisResponse)
def analyze_text_endpoint(req: TextAnalysisRequest) -> TextAnalysisResponse:
    return TextAnalysisResponse(**analyze_report_text(req.title, req.description))


@router.post("/duplicates", response_model=DuplicateResponse)
def duplicates_endpoint(req: DuplicateRequest) -> DuplicateResponse:
    return DuplicateResponse(**find_duplicates(req))


@router.post("/recurring", response_model=RecurringResponse)
def recurring_endpoint(req: RecurringRequest) -> RecurringResponse:
    return RecurringResponse(
        **detect_recurring_hotspots(
            req.reports,
            radius_meters=req.radius_meters,
            min_samples=req.min_samples,
        )
    )


@router.post("/priority/score", response_model=PriorityResponse)
def priority_endpoint(req: PriorityRequest) -> PriorityResponse:
    return PriorityResponse(**calculate_priority(req))
