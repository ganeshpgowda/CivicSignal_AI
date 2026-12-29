"""Module 13: Explainable Priority Engine (transparent Python scoring rubric).

Calculates a 0–100 priority score with exact factor breakdowns and reasons so
municipal administrators can verify or override every recommendation.
"""

from __future__ import annotations

from typing import Any

from app.schemas import CategorySlug, PriorityLevel, PriorityRequest

BASE_RISK_BY_CATEGORY: dict[CategorySlug, int] = {
    "water_leak": 19,
    "pothole": 17,
    "streetlight": 14,
    "garbage": 13,
    "public_infra": 11,
}

SLA_HOURS_BY_CATEGORY: dict[CategorySlug, int] = {
    "water_leak": 12,
    "pothole": 48,
    "streetlight": 36,
    "garbage": 24,
    "public_infra": 72,
}

URGENT_KEYWORDS = [
    "burst", "flood", "accident", "deep", "swerv", "dark",
    "school", "hospital", "rebar", "spark", "crash", "urgent", "overflow",
]


def _score_to_level(score: int) -> PriorityLevel:
    if score >= 80:
        return "critical"
    if score >= 60:
        return "high"
    if score >= 38:
        return "medium"
    return "low"


def calculate_priority(req: PriorityRequest) -> dict[str, Any]:
    """Returns a transparent 0–100 priority score and full explanation breakdown."""
    combined = f"{req.title} {req.description}".lower()
    matched = [kw for kw in URGENT_KEYWORDS if kw in combined]

    safety_score = min(35, 12 + len(matched) * 6)
    category_score = BASE_RISK_BY_CATEGORY[req.category]
    cluster_score = min(20, 4 + req.nearby_open_count * 6)

    sla_hours = SLA_HOURS_BY_CATEGORY[req.category]
    age_ratio = req.elapsed_hours / sla_hours if sla_hours > 0 else 0
    age_score = min(15, int(round(age_ratio * 15)))

    mentions_critical = any(
        term in combined for term in ("school", "hospital", "metro", "bus bay", "crossing")
    )
    proximity_score = 10 if (req.near_critical_facility or mentions_critical) else 5

    total = min(100, safety_score + category_score + cluster_score + age_score + proximity_score)

    return {
        "engine": "python-explainable-priority-v1",
        "score": total,
        "level": _score_to_level(total),
        "human_review_required": True,
        "factors": [
            {
                "label": "Safety & Hazard Severity",
                "score": safety_score,
                "max_score": 35,
                "explanation": (
                    f"Matched hazard terms: {', '.join(matched[:4])}."
                    if matched
                    else "No acute hazard keywords detected in description."
                ),
            },
            {
                "label": "Category Base Risk",
                "score": category_score,
                "max_score": 20,
                "explanation": f"Base municipal SLA weight ({sla_hours}h SLA target for {req.category}).",
            },
            {
                "label": "Cluster / Recurrence Density",
                "score": cluster_score,
                "max_score": 20,
                "explanation": (
                    f"{req.nearby_open_count} nearby open report(s) reinforce urgency."
                    if req.nearby_open_count > 0
                    else "Isolated incident with no nearby open reports."
                ),
            },
            {
                "label": "Unresolved Age (SLA Burn)",
                "score": age_score,
                "max_score": 15,
                "explanation": f"{round(req.elapsed_hours, 1)}h elapsed against a {sla_hours}h SLA.",
            },
            {
                "label": "Critical Facility Proximity",
                "score": proximity_score,
                "max_score": 10,
                "explanation": (
                    "Adjacent to a school, hospital, or transit facility."
                    if proximity_score == 10
                    else "Standard urban zone proximity weight."
                ),
            },
        ],
        "disclaimer": (
            "Priority scores are explainable recommendations only. "
            "AI never automatically verifies or resolves an issue."
        ),
    }
