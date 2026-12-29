"""P2c: Geospatial Analytics API endpoints under /api/v1/geo/."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.security import get_optional_user
from app.db.models import User
from app.db.session import get_db
from app.services.geo_service import (
    GeoFilters,
    get_clusters,
    get_heatmap,
    get_hotspots,
    get_trends,
    get_ward_summary,
)

router = APIRouter(prefix="/api/v1/geo", tags=["Geospatial Intelligence"])


def _parse_iso_dt(value: str | None, field_name: str) -> datetime | None:
    if not value:
        return None
    normalized = value.strip().replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid ISO date format for '{field_name}'.",
        ) from exc


def _build_filters(
    category: str | None,
    status_filter: str | None,
    ward: str | None,
    department: str | None,
    date_from: str | None,
    date_to: str | None,
    min_lat: float | None,
    max_lat: float | None,
    min_lng: float | None,
    max_lng: float | None,
) -> GeoFilters:
    if min_lat is not None and max_lat is not None and min_lat > max_lat:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid bounds: min_lat cannot exceed max_lat.",
        )
    if min_lng is not None and max_lng is not None and min_lng > max_lng:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid bounds: min_lng cannot exceed max_lng.",
        )
    dt_from = _parse_iso_dt(date_from, "date_from")
    dt_to = _parse_iso_dt(date_to, "date_to")
    if dt_from is not None and dt_to is not None and dt_from > dt_to:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date range: date_from cannot be after date_to.",
        )

    return GeoFilters(
        category=category,
        status=status_filter,
        ward=ward,
        department=department,
        date_from=dt_from,
        date_to=dt_to,
        min_lat=min_lat,
        max_lat=max_lat,
        min_lng=min_lng,
        max_lng=max_lng,
    )


@router.get("/heatmap")
def geo_heatmap(
    db: Annotated[Session, Depends(get_db)],
    viewer: Annotated[User | None, Depends(get_optional_user)],
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    ward: str | None = Query(default=None),
    department: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    min_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    max_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    min_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    max_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    cell_size_deg: float = Query(default=0.005, ge=0.001, le=0.5),
    limit: int = Query(default=200, ge=1, le=500),
) -> dict[str, Any]:
    filters = _build_filters(
        category, status_filter, ward, department, date_from, date_to,
        min_lat, max_lat, min_lng, max_lng,
    )
    return get_heatmap(db, viewer, filters, cell_size_deg=cell_size_deg, limit=limit)


@router.get("/clusters")
def geo_clusters(
    db: Annotated[Session, Depends(get_db)],
    viewer: Annotated[User | None, Depends(get_optional_user)],
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    ward: str | None = Query(default=None),
    department: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    min_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    max_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    min_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    max_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_meters: int = Query(default=500, ge=50, le=5000),
    min_samples: int = Query(default=2, ge=2, le=20),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    filters = _build_filters(
        category, status_filter, ward, department, date_from, date_to,
        min_lat, max_lat, min_lng, max_lng,
    )
    return get_clusters(
        db, viewer, filters, radius_meters=radius_meters, min_samples=min_samples, limit=limit
    )


@router.get("/hotspots")
def geo_hotspots(
    db: Annotated[Session, Depends(get_db)],
    viewer: Annotated[User | None, Depends(get_optional_user)],
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    ward: str | None = Query(default=None),
    department: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    min_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    max_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    min_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    max_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_meters: int = Query(default=500, ge=50, le=5000),
    min_samples: int = Query(default=2, ge=2, le=20),
    window_days: int = Query(default=30, ge=1, le=365),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    filters = _build_filters(
        category, status_filter, ward, department, date_from, date_to,
        min_lat, max_lat, min_lng, max_lng,
    )
    return get_hotspots(
        db,
        viewer,
        filters,
        radius_meters=radius_meters,
        min_samples=min_samples,
        window_days=window_days,
        limit=limit,
    )


@router.get("/ward-summary")
def geo_ward_summary(
    db: Annotated[Session, Depends(get_db)],
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    ward: str | None = Query(default=None),
    department: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    min_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    max_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    min_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    max_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
) -> dict[str, Any]:
    filters = _build_filters(
        category, status_filter, ward, department, date_from, date_to,
        min_lat, max_lat, min_lng, max_lng,
    )
    return get_ward_summary(db, filters)


@router.get("/trends")
def geo_trends(
    db: Annotated[Session, Depends(get_db)],
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    ward: str | None = Query(default=None),
    department: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    min_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    max_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    min_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    max_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    window_days: int = Query(default=30, ge=1, le=365),
    bucket_days: int = Query(default=7, ge=1, le=90),
) -> dict[str, Any]:
    filters = _build_filters(
        category, status_filter, ward, department, date_from, date_to,
        min_lat, max_lat, min_lng, max_lng,
    )
    return get_trends(db, filters, window_days=window_days, bucket_days=bucket_days)
