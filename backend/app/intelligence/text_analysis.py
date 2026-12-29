"""Module 11: Report Text Analysis using spaCy + scikit-learn (with safe fallback).

Extracts keywords, suggests the closest infrastructure category with scores,
detects urgency signals, and produces a concise summary.
"""

from __future__ import annotations

import re
from collections import Counter
from typing import Any

from app.schemas import CategorySlug

try:
    import spacy  # type: ignore

    try:
        _NLP = spacy.load("en_core_web_sm")
        HAS_SPACY = True
    except OSError:
        _NLP = None
        HAS_SPACY = False
except ImportError:
    _NLP = None
    HAS_SPACY = False

CATEGORY_KEYWORDS: dict[CategorySlug, list[str]] = {
    "pothole": ["pothole", "road", "asphalt", "crater", "manhole", "crack", "rut", "lane", "two-wheeler", "swerve"],
    "garbage": ["garbage", "waste", "trash", "bin", "dump", "litter", "smell", "overflow", "sanitation", "compost"],
    "streetlight": ["streetlight", "lamp", "light", "pole", "dark", "flicker", "bulb", "led", "night", "visibility"],
    "water_leak": ["water", "leak", "pipe", "burst", "valve", "flood", "drain", "waterlogging", "sewage", "sewer"],
    "public_infra": ["footpath", "slab", "bench", "railing", "park", "shelter", "rebar", "broken", "wall", "bridge"],
}

URGENCY_TERMS = [
    "burst",
    "flood",
    "accident",
    "deep",
    "swerving",
    "dark",
    "school",
    "hospital",
    "exposed",
    "rebar",
    "spark",
    "crash",
    "urgent",
    "overflowing",
    "danger",
]

STOP_WORDS = {
    "the", "and", "for", "with", "near", "from", "that", "this", "have", "has",
    "been", "are", "was", "were", "very", "into", "onto", "over", "after", "not",
    "but", "its", "all", "out", "right", "there", "their", "about", "being", "where",
}


def _extract_keywords(text: str, limit: int = 8) -> list[str]:
    if HAS_SPACY and _NLP is not None:
        doc = _NLP(text)
        candidates = [
            token.lemma_.lower()
            for token in doc
            if not token.is_stop and not token.is_punct and token.is_alpha and len(token.text) > 2
        ]
    else:
        tokens = re.findall(r"[a-zA-Z\u0C80-\u0CFF]{3,}", text.lower())
        candidates = [t for t in tokens if t not in STOP_WORDS]

    counts = Counter(candidates)
    return [word for word, _ in counts.most_common(limit)]


def analyze_report_text(title: str, description: str) -> dict[str, Any]:
    """Extracts keywords, suggests category, detects urgency, and summarizes."""
    combined = f"{title}. {description}".strip()
    lower = combined.lower()

    keywords = _extract_keywords(combined)

    raw_scores: dict[str, float] = {}
    for cat, terms in CATEGORY_KEYWORDS.items():
        hits = sum(1 for term in terms if term in lower)
        raw_scores[cat] = float(hits)

    total_hits = sum(raw_scores.values())
    if total_hits > 0:
        category_scores = {cat: round(score / total_hits, 3) for cat, score in raw_scores.items()}
        suggested = max(raw_scores, key=lambda c: raw_scores[c])
    else:
        category_scores = {cat: 0.2 for cat in CATEGORY_KEYWORDS}
        suggested = "public_infra"

    urgency_signals = [term for term in URGENCY_TERMS if term in lower]

    # Concise extractive summary (first meaningful sentence, trimmed)
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", description.strip()) if s.strip()]
    if sentences:
        summary = sentences[0]
        if len(summary) > 160:
            summary = summary[:157].rstrip() + "..."
    else:
        summary = title.strip()[:160]

    engine = "spacy (en_core_web_sm)" if HAS_SPACY else "keyword-nlp fallback (download en_core_web_sm for spaCy)"
    return {
        "engine": engine,
        "keywords": keywords,
        "suggested_category": suggested,
        "category_scores": category_scores,
        "summary": summary,
        "urgency_signals": urgency_signals,
        "disclaimer": (
            "Text analysis suggestions assist triage only and never silently overwrite "
            "the citizen's chosen category."
        ),
    }
