"""Module 12: Recurring Issue Prediction using Pandas + scikit-learn DBSCAN.

Groups historical reports by geographic proximity using Haversine DBSCAN to
flag recurring hotspot locations where preventive maintenance is warranted.
"""

from __future__ import annotations

import math
from collections import Counter
from typing import Any

import numpy as np

from app.schemas import ReportRecord

try:
    import pandas as pd  # type: ignore

    HAS_PANDAS = True
except ImportError:
    pd = None
    HAS_PANDAS = False

try:
    from sklearn.cluster import DBSCAN

    HAS_SKLEARN = True
except ImportError:
    DBSCAN = None
    HAS_SKLEARN = False

EARTH_RADIUS_METERS = 6_371_000.0


def detect_recurring_hotspots(
    reports: list[ReportRecord],
    radius_meters: int = 400,
    min_samples: int = 2,
) -> dict[str, Any]:
    """Identifies recurring geospatial hotspots with Pandas + DBSCAN (or pure-Python fallback)."""
    if len(reports) < min_samples:
        return {
            "engine": (
                "pandas + sklearn-dbscan (haversine)"
                if (HAS_PANDAS and HAS_SKLEARN)
                else "python-distance fallback"
            ),
            "clusters": [],
            "total_clustered_reports": 0,
        }

    records = [
        {
            "id": r.id,
            "latitude": r.latitude,
            "longitude": r.longitude,
            "category": r.category,
            "ward": r.ward,
        }
        for r in reports
    ]

    if HAS_PANDAS and HAS_SKLEARN:
        df = pd.DataFrame(records)
        coords_rad = np.radians(df[["latitude", "longitude"]].to_numpy())
        eps = radius_meters / EARTH_RADIUS_METERS
        clustering = DBSCAN(eps=eps, min_samples=min_samples, metric="haversine").fit(coords_rad)
        labels = [int(x) for x in clustering.labels_]
        engine = "pandas + sklearn-dbscan (haversine)"
    else:
        labels = [-1] * len(records)
        cluster_id = 0
        for i in range(len(records)):
            if labels[i] != -1:
                continue
            group_idx = [i]
            for j in range(i + 1, len(records)):
                if labels[j] != -1:
                    continue
                d_lat = (records[i]["latitude"] - records[j]["latitude"]) * 111_000
                d_lon = (
                    (records[i]["longitude"] - records[j]["longitude"])
                    * 111_000
                    * math.cos(math.radians(records[i]["latitude"]))
                )
                if math.hypot(d_lat, d_lon) <= radius_meters:
                    group_idx.append(j)
            if len(group_idx) >= min_samples:
                for idx in group_idx:
                    labels[idx] = cluster_id
                cluster_id += 1
        engine = "python-distance fallback (install pandas & scikit-learn for DBSCAN)"

    grouped: dict[int, list[dict[str, Any]]] = {}
    for rec, label in zip(records, labels):
        if label >= 0:
            grouped.setdefault(label, []).append(rec)

    clusters: list[dict[str, Any]] = []
    total_clustered = 0

    for label, items in grouped.items():
        count = len(items)
        total_clustered += count
        top_cat = Counter(item["category"] for item in items).most_common(1)[0][0]
        wards = sorted({str(item["ward"]) for item in items})
        risk = "High" if count >= 4 else "Moderate" if count >= 3 else "Watch"

        clusters.append(
            {
                "cluster_id": f"HOT-{label + 1:02d}",
                "center_lat": round(sum(i["latitude"] for i in items) / count, 5),
                "center_lng": round(sum(i["longitude"] for i in items) / count, 5),
                "radius_meters": radius_meters,
                "report_count": count,
                "report_ids": [str(i["id"]) for i in items],
                "top_category": top_cat,
                "wards": wards,
                "recurrence_risk": risk,
                "explanation": (
                    f"{count} reports clustered within {radius_meters}m, dominated by "
                    f"'{top_cat}' in {', '.join(wards)}."
                ),
            }
        )

    clusters.sort(key=lambda c: c["report_count"], reverse=True)
    return {
        "engine": engine,
        "clusters": clusters,
        "total_clustered_reports": total_clustered,
    }
