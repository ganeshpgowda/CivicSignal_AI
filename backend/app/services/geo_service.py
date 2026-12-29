"""P2c: Database-backed geospatial intelligence service.

Uses lightweight, deterministic algorithms over active non-archived database records:
- Grid-based spatial density aggregation (heatmap)
- Haversine distance clustering via existing `detect_recurring_hotspots`
  (uses pandas + scikit-learn DBSCAN when installed, else pure-Python Haversine fallback)
- Time-window comparison for recurring hotspot trends
- Ward-wise and department-wise aggregation

All outputs clearly distinguish observed report density from future predicted risk
and apply coordinate generalization for non-admin viewers.
"""

from __future__ import annotations

import math
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.base import utc_now
from app.db.models import InfrastructureReport, User
from app.intelligence.recurring_issues import detect_recurring_hotspots
from app.schemas import ReportRecord
from app.services.report_service import generalize_coord


@dataclass(frozen=True)
class GeoFilters:
    category: str | None = None
    status: str | None = None
    ward: str | None = None
    department: str | None = None
    date_from: datetime | None = None
    date_to: datetime | None = None
    min_lat: float | None = None
    max_lat: float | None = None
    min_lng: float | None = None
    max_lng: float | None = None


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _priority_score(report: InfrastructureReport) -> int:
    if report.priority_assessment is not None:
        return int(report.priority_assessment.score)
    return 0


def _coord_out(value: float, is_admin: bool) -> float:
    return round(value, 5) if is_admin else generalize_coord(value)


def _radius_out(radius_meters: int, is_admin: bool) -> int:
    if is_admin:
        return radius_meters
    return max(100, int(round(radius_meters / 50.0) * 50))


def _query_filtered_reports(db: Session, filters: GeoFilters) -> list[InfrastructureReport]:
    stmt = select(InfrastructureReport).where(InfrastructureReport.is_archived.is_(False))
    if filters.category:
        stmt = stmt.where(InfrastructureReport.category == filters.category)
    if filters.status:
        stmt = stmt.where(InfrastructureReport.status == filters.status)
    if filters.ward:
        stmt = stmt.where(InfrastructureReport.ward == filters.ward)
    if filters.department:
        stmt = stmt.where(InfrastructureReport.assigned_department_slug == filters.department)
    if filters.min_lat is not None:
        stmt = stmt.where(InfrastructureReport.latitude >= filters.min_lat)
    if filters.max_lat is not None:
        stmt = stmt.where(InfrastructureReport.latitude <= filters.max_lat)
    if filters.min_lng is not None:
        stmt = stmt.where(InfrastructureReport.longitude >= filters.min_lng)
    if filters.max_lng is not None:
        stmt = stmt.where(InfrastructureReport.longitude <= filters.max_lng)

    rows = list(db.scalars(stmt).all())

    # Apply UTC-aware date filtering safely across SQLite naive/aware timestamps
    if filters.date_from is not None:
        df = _ensure_utc(filters.date_from)
        rows = [r for r in rows if _ensure_utc(r.created_at) >= df]
    if filters.date_to is not None:
        dt = _ensure_utc(filters.date_to)
        rows = [r for r in rows if _ensure_utc(r.created_at) <= dt]

    return rows


def get_heatmap(
    db: Session,
    viewer: User | None,
    filters: GeoFilters,
    *,
    cell_size_deg: float = 0.005,
    limit: int = 200,
) -> dict[str, Any]:
    """Grid-based spatial density heatmap weighted by report priority scores."""
    is_admin = viewer is not None and viewer.role == "admin"
    reports = _query_filtered_reports(db, filters)
    if not reports:
        return {
            "engine": "grid-spatial-aggregation-v1",
            "cell_size_deg": cell_size_deg,
            "coordinates_generalized": not is_admin,
            "total_reports": 0,
            "cells": [],
            "disclaimer": (
                "Observed report density only. No matching active reports found for the selected filters."
            ),
        }

    buckets: dict[tuple[int, int], list[InfrastructureReport]] = defaultdict(list)
    for r in reports:
        gx = int(math.floor(r.latitude / cell_size_deg))
        gy = int(math.floor(r.longitude / cell_size_deg))
        buckets[(gx, gy)].append(r)

    raw_cells: list[dict[str, Any]] = []
    max_weight = 0.0
    for (gx, gy), items in buckets.items():
        avg_lat = (gx + 0.5) * cell_size_deg
        avg_lng = (gy + 0.5) * cell_size_deg
        scores = [_priority_score(i) for i in items]
        weight = sum(max(0.1, s / 100.0) for s in scores)
        max_weight = max(max_weight, weight)
        cat_counts = dict(Counter(i.category for i in items))
        raw_cells.append(
            {
                "cell_id": f"G-{gx}-{gy}",
                "lat": _coord_out(avg_lat, is_admin),
                "lng": _coord_out(avg_lng, is_admin),
                "report_count": len(items),
                "avg_priority_score": round(sum(scores) / len(scores), 1),
                "severity_weight": round(weight, 3),
                "category_distribution": cat_counts,
            }
        )

    for cell in raw_cells:
        cell["intensity"] = round(cell["severity_weight"] / max_weight, 3) if max_weight > 0 else 0.0

    raw_cells.sort(key=lambda c: c["severity_weight"], reverse=True)
    return {
        "engine": "grid-spatial-aggregation-v1",
        "cell_size_deg": cell_size_deg,
        "coordinates_generalized": not is_admin,
        "total_reports": len(reports),
        "cells": raw_cells[:limit],
        "disclaimer": (
            "Observed report density weighted by priority score. "
            "Does not prove unverified infrastructure defects or predict future incidents."
        ),
    }


def get_clusters(
    db: Session,
    viewer: User | None,
    filters: GeoFilters,
    *,
    radius_meters: int = 500,
    min_samples: int = 2,
    limit: int = 50,
) -> dict[str, Any]:
    """Geographic clustering over active DB reports using Haversine distance / DBSCAN."""
    is_admin = viewer is not None and viewer.role == "admin"
    reports = _query_filtered_reports(db, filters)
    by_id = {r.id: r for r in reports}

    records = [
        ReportRecord(
            id=r.id,
            tracking_code=r.tracking_code,
            title=r.title,
            description=r.description,
            category=r.category,  # type: ignore[arg-type]
            latitude=r.latitude,
            longitude=r.longitude,
            ward=r.ward,
            status=r.status,
            created_at=_ensure_utc(r.created_at).isoformat(),
        )
        for r in reports
    ]

    result = detect_recurring_hotspots(
        records,
        radius_meters=radius_meters,
        min_samples=min_samples,
    )

    enriched: list[dict[str, Any]] = []
    for c in result["clusters"][:limit]:
        member_reports = [by_id[rid] for rid in c["report_ids"] if rid in by_id]
        scores = [_priority_score(r) for r in member_reports]
        cat_counts = dict(Counter(r.category for r in member_reports))
        wards = sorted({r.ward for r in member_reports})
        label_ward = wards[0].split("—")[-1].strip() if wards else "Area"
        top_cat = c["top_category"]

        enriched.append(
            {
                "id": c["cluster_id"],
                "label": f"{label_ward} — {top_cat.replace('_', ' ').title()}",
                "category": top_cat,
                "latitude": _coord_out(c["center_lat"], is_admin),
                "longitude": _coord_out(c["center_lng"], is_admin),
                "radius_meters": _radius_out(c["radius_meters"], is_admin),
                "report_count": c["report_count"],
                "report_ids": c["report_ids"],
                "tracking_codes": [r.tracking_code for r in member_reports],
                "wards": wards,
                "category_distribution": cat_counts,
                "avg_priority_score": round(sum(scores) / len(scores), 1) if scores else 0.0,
                "max_priority_score": max(scores) if scores else 0,
                "recurrence_risk": c["recurrence_risk"],
                "summary": c["explanation"],
                "requires_human_review": True,
            }
        )

    return {
        "engine": result["engine"],
        "coordinates_generalized": not is_admin,
        "total_reports_analyzed": len(reports),
        "total_clustered_reports": result["total_clustered_reports"],
        "clusters": enriched,
        "disclaimer": (
            "Clusters represent observed geographic proximity of submitted reports only. "
            "Human review is required to verify related infrastructure defects."
        ),
    }


def get_hotspots(
    db: Session,
    viewer: User | None,
    filters: GeoFilters,
    *,
    radius_meters: int = 500,
    min_samples: int = 2,
    window_days: int = 30,
    limit: int = 50,
) -> dict[str, Any]:
    """Explainable recurring hotspot detection comparing current vs previous time window."""
    is_admin = viewer is not None and viewer.role == "admin"
    now = utc_now()
    current_start = now - timedelta(days=window_days)
    prev_start = current_start - timedelta(days=window_days)

    reports = _query_filtered_reports(db, filters)
    by_id = {r.id: r for r in reports}

    cluster_res = get_clusters(
        db,
        viewer,
        filters,
        radius_meters=radius_meters,
        min_samples=min_samples,
        limit=limit,
    )

    hotspots: list[dict[str, Any]] = []
    for c in cluster_res["clusters"]:
        member_reports = [by_id[rid] for rid in c["report_ids"] if rid in by_id]
        current_count = sum(1 for r in member_reports if _ensure_utc(r.created_at) >= current_start)
        previous_count = sum(
            1
            for r in member_reports
            if prev_start <= _ensure_utc(r.created_at) < current_start
        )
        critical_count = sum(1 for r in member_reports if _priority_score(r) >= 80)

        if previous_count == 0 and current_count > 0:
            trend = "new"
        elif current_count > previous_count:
            trend = "increasing"
        elif current_count < previous_count:
            trend = "decreasing"
        else:
            trend = "stable"

        explanation = (
            f"Area qualifies as a hotspot because {c['report_count']} active report(s) are clustered "
            f"within ~{c['radius_meters']}m (avg priority {c['avg_priority_score']}/100, "
            f"{critical_count} critical). Window trend ({window_days}d): {current_count} recent "
            f"vs {previous_count} prior ({trend})."
        )

        hotspots.append(
            {
                "hotspot_id": c["id"],
                "label": c["label"],
                "ward": c["wards"][0] if c["wards"] else "Unassigned",
                "wards": c["wards"],
                "center_lat": c["latitude"],
                "center_lng": c["longitude"],
                "radius_meters": c["radius_meters"],
                "total_reports": c["report_count"],
                "recurring_count": max(0, c["report_count"] - 1),
                "category_distribution": c["category_distribution"],
                "severity_summary": {
                    "avg_priority_score": c["avg_priority_score"],
                    "max_priority_score": c["max_priority_score"],
                    "critical_count": critical_count,
                },
                "time_window_days": window_days,
                "current_window_count": current_count,
                "previous_window_count": previous_count,
                "trend": trend,
                "recurrence_risk": c["recurrence_risk"],
                "observed_vs_predicted_note": (
                    "Observed report density from database records — NOT a verified defect "
                    "or guaranteed future incident forecast."
                ),
                "explanation": explanation,
                "requires_human_review": True,
            }
        )

    return {
        "engine": cluster_res["engine"],
        "coordinates_generalized": not is_admin,
        "window_days": window_days,
        "total_reports_analyzed": len(reports),
        "hotspots": hotspots,
        "disclaimer": (
            "Hotspots summarize observed database reports and historical clustering only. "
            "Human engineering inspection is required before confirming infrastructure risk."
        ),
    }


def get_ward_summary(db: Session, filters: GeoFilters) -> dict[str, Any]:
    """Aggregates active non-archived database reports by ward and by department."""
    reports = _query_filtered_reports(db, filters)
    if not reports:
        return {
            "total_reports": 0,
            "wards": [],
            "departments": [],
            "disclaimer": "No active database reports match the current filters.",
        }

    ward_groups: dict[str, list[InfrastructureReport]] = defaultdict(list)
    dept_groups: dict[str, list[InfrastructureReport]] = defaultdict(list)
    for r in reports:
        ward_groups[r.ward or "Unassigned"].append(r)
        dept_groups[r.assigned_department_slug or "unassigned"].append(r)

    def summarize(group_key: str, items: list[InfrastructureReport], key_name: str) -> dict[str, Any]:
        scores = [_priority_score(i) for i in items]
        cat_counter = Counter(i.category for i in items)
        open_count = sum(1 for i in items if i.status in ("open", "triaged", "in_progress"))
        resolved_count = sum(1 for i in items if i.status == "resolved")
        critical_open = sum(
            1
            for i in items
            if i.status in ("open", "triaged", "in_progress") and _priority_score(i) >= 80
        )
        return {
            key_name: group_key,
            "total_reports": len(items),
            "open_reports": open_count,
            "resolved_reports": resolved_count,
            "critical_open": critical_open,
            "avg_priority_score": round(sum(scores) / len(scores), 1) if scores else 0.0,
            "top_category": cat_counter.most_common(1)[0][0] if cat_counter else "public_infra",
            "category_distribution": dict(cat_counter),
        }

    wards = [summarize(w, items, "ward") for w, items in ward_groups.items()]
    wards.sort(key=lambda x: x["total_reports"], reverse=True)

    departments = [summarize(d, items, "department_slug") for d, items in dept_groups.items()]
    departments.sort(key=lambda x: x["total_reports"], reverse=True)

    return {
        "total_reports": len(reports),
        "wards": wards,
        "departments": departments,
        "disclaimer": (
            "Aggregations reflect observed active (non-archived) database records only."
        ),
    }


def get_trends(
    db: Session,
    filters: GeoFilters,
    *,
    window_days: int = 30,
    bucket_days: int = 7,
) -> dict[str, Any]:
    """Chronological time-bucket trends over database reports."""
    now = utc_now()
    start = now - timedelta(days=window_days)
    reports = _query_filtered_reports(db, filters)
    in_window = [r for r in reports if _ensure_utc(r.created_at) >= start]

    num_buckets = max(1, math.ceil(window_days / bucket_days))
    buckets: list[dict[str, Any]] = []
    for idx in range(num_buckets):
        b_start = start + timedelta(days=idx * bucket_days)
        b_end = min(now, b_start + timedelta(days=bucket_days))
        items = [
            r
            for r in in_window
            if b_start <= _ensure_utc(r.created_at) < b_end
            or (idx == num_buckets - 1 and _ensure_utc(r.created_at) == b_end)
        ]
        scores = [_priority_score(i) for i in items]
        cat_counter = Counter(i.category for i in items)
        buckets.append(
            {
                "bucket_start": b_start.isoformat(),
                "bucket_end": b_end.isoformat(),
                "total_reports": len(items),
                "open_reports": sum(1 for i in items if i.status in ("open", "triaged", "in_progress")),
                "resolved_reports": sum(1 for i in items if i.status == "resolved"),
                "avg_priority_score": round(sum(scores) / len(scores), 1) if scores else 0.0,
                "category_distribution": dict(cat_counter),
            }
        )

    return {
        "window_days": window_days,
        "bucket_days": bucket_days,
        "total_reports_in_window": len(in_window),
        "buckets": buckets,
        "disclaimer": (
            "Historical observed counts per time bucket. Not a predictive forecast."
        ),
    }
