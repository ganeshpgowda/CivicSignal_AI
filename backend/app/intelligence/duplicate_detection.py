"""P2b: Advanced Duplicate Report Detection (ImageHash/dHash + TF-IDF Cosine + Haversine).

- Single source of truth for P0 duplicate thresholds (do NOT alter without approval).
- Never automatically merges or deletes reports.
- Every match is explicitly a *possible* duplicate requiring human review.
- Includes a real pure-Python TF-IDF cosine similarity engine so full semantic term
  weighting works even when scikit-learn is not installed in backend/.venv.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any

from app.intelligence.image_analysis import hash_similarity
from app.schemas import DuplicateRequest

try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity

    HAS_SKLEARN = True
except ImportError:
    TfidfVectorizer = None
    cosine_similarity = None
    HAS_SKLEARN = False

# Established P0 duplicate-detection configuration (single source of truth).
# NOTE: Two distinct weighted formulas are used depending on whether both reports
# have valid perceptual image hashes:
#   - No image hash:   0.45 * geo + 0.35 * text + 0.20 * category
#   - With image hash: 0.35 * geo + 0.25 * text + 0.25 * image + 0.15 * category
# Gate behavior: `min_combined_score` (0.30) is a HARD GATE evaluated alongside
# `(near_enough OR strong_text OR strong_image)`. Matches are advisory only and
# never confirm duplication, merge, or delete reports.
P0_DUPLICATE_CONFIG = {
    "max_distance_meters": 750,
    "min_combined_score": 0.30,
    "text_only_threshold": 0.42,
    "image_only_threshold": 0.78,
    "default_limit": 5,
    "weights_no_image": {"geo": 0.45, "text": 0.35, "category": 0.20},
    "weights_with_image": {"geo": 0.35, "text": 0.25, "image": 0.25, "category": 0.15},
}

_STOP_WORDS = {
    "the", "and", "for", "with", "near", "from", "that", "this", "have", "has",
    "been", "are", "was", "were", "very", "into", "onto", "over", "after", "not",
    "but", "its", "all", "out", "right", "there", "their", "about",
}

_HEX_HASH_RE = re.compile(r"^[0-9a-fA-F]{8,64}$")


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    """Computes great-circle distance in meters between two WGS84 points."""
    r = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return int(round(r * c))


def _tokenize(text: str) -> list[str]:
    """Tokenizes English and Kannada Unicode script text consistently with frontend."""
    cleaned = re.sub(r"[^a-z0-9\u0C80-\u0CFF\s]", " ", text.lower())
    return [tok for tok in cleaned.split() if len(tok) > 2 and tok not in _STOP_WORDS]


def _pure_python_tfidf_similarities(query: str, corpus: list[str]) -> list[float]:
    """Real TF-IDF weighted cosine similarity (zero external ML dependencies)."""
    q_tokens = _tokenize(query)
    if not q_tokens or not corpus:
        return [0.0 for _ in corpus]

    doc_tokens_list = [_tokenize(doc) for doc in corpus]
    total_docs = len(corpus) + 1
    doc_freq: dict[str, int] = {}

    for tokens in [q_tokens, *doc_tokens_list]:
        for term in set(tokens):
            doc_freq[term] = doc_freq.get(term, 0) + 1

    def to_vec(tokens: list[str]) -> dict[str, float]:
        if not tokens:
            return {}
        tf = Counter(tokens)
        return {
            term: (count / len(tokens)) * (math.log((total_docs + 1) / (doc_freq.get(term, 1) + 1)) + 1.0)
            for term, count in tf.items()
        }

    def cosine(a: dict[str, float], b: dict[str, float]) -> float:
        norm_a = math.sqrt(sum(v * v for v in a.values()))
        norm_b = math.sqrt(sum(v * v for v in b.values()))
        if norm_a == 0.0 or norm_b == 0.0:
            return 0.0
        dot = sum(v * b[term] for term, v in a.items() if term in b)
        return dot / (norm_a * norm_b)

    q_vec = to_vec(q_tokens)
    return [round(float(cosine(q_vec, to_vec(tokens))), 3) for tokens in doc_tokens_list]


def _tfidf_similarities(query: str, corpus: list[str]) -> list[float]:
    if not query.strip() or not corpus:
        return [0.0 for _ in corpus]
    if HAS_SKLEARN:
        vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2))
        matrix = vectorizer.fit_transform([query, *corpus])
        sims = cosine_similarity(matrix[0:1], matrix[1:]).flatten()
        return [round(float(s), 3) for s in sims]
    return _pure_python_tfidf_similarities(query, corpus)


def _safe_image_similarity(hash_a: str | None, hash_b: str | None) -> float | None:
    if not hash_a or not hash_b:
        return None
    if not _HEX_HASH_RE.match(hash_a) or not _HEX_HASH_RE.match(hash_b):
        return None
    if len(hash_a) != len(hash_b):
        return None
    return hash_similarity(hash_a, hash_b)


def find_duplicates(req: DuplicateRequest) -> dict[str, Any]:
    """Identifies possible duplicate reports with explainable match reasons."""
    engine = (
        "dhash + sklearn-tfidf + haversine"
        if HAS_SKLEARN
        else "dhash + tfidf-cosine + haversine"
    )
    disclaimer = (
        "Similarity scores indicate possible duplicate reports only and never "
        "confirm duplication. Automatic merging or deletion is disabled; human review is required."
    )

    candidates = [
        r
        for r in req.existing_reports
        if r.id != req.exclude_id and r.status not in ("dismissed", "resolved")
    ]
    if not candidates:
        return {
            "engine": engine,
            "matches": [],
            "requires_human_review": True,
            "disclaimer": disclaimer,
        }

    query_text = f"{req.title} {req.description}".strip()
    corpus = [f"{r.title} {r.description}".strip() for r in candidates]
    text_sims = _tfidf_similarities(query_text, corpus)

    w_no_img = P0_DUPLICATE_CONFIG["weights_no_image"]
    w_img = P0_DUPLICATE_CONFIG["weights_with_image"]
    text_only_thr = float(P0_DUPLICATE_CONFIG["text_only_threshold"])
    img_only_thr = float(P0_DUPLICATE_CONFIG["image_only_threshold"])
    limit = int(P0_DUPLICATE_CONFIG["default_limit"])

    matches: list[dict[str, Any]] = []
    for report, text_sim in zip(candidates, text_sims):
        has_coords = (
            req.latitude is not None
            and req.longitude is not None
            and report.latitude is not None
            and report.longitude is not None
        )
        dist: int | None = None
        geo_score = 0.0
        if has_coords:
            dist = haversine_meters(
                req.latitude,  # type: ignore[arg-type]
                req.longitude,  # type: ignore[arg-type]
                report.latitude,  # type: ignore[arg-type]
                report.longitude,  # type: ignore[arg-type]
            )
            geo_score = (
                max(0.0, 1.0 - dist / req.max_distance_meters)
                if dist <= req.max_distance_meters
                else 0.0
            )

        same_cat = report.category == req.category
        img_sim = _safe_image_similarity(req.image_hash, report.image_hash)

        if img_sim is not None:
            combined = (
                geo_score * w_img["geo"]
                + text_sim * w_img["text"]
                + img_sim * w_img["image"]
                + (w_img["category"] if same_cat else 0.0)
            )
        else:
            combined = (
                geo_score * w_no_img["geo"]
                + text_sim * w_no_img["text"]
                + (w_no_img["category"] if same_cat else 0.0)
            )
        combined = round(combined, 3)

        near_enough = dist is not None and dist <= req.max_distance_meters
        strong_text = text_sim >= text_only_thr
        strong_image = (img_sim is not None) and img_sim >= img_only_thr

        if combined >= req.min_combined_score and (near_enough or strong_text or strong_image):
            reasons: list[str] = []
            if near_enough and dist is not None:
                reasons.append(f"{dist}m away (Haversine)")
            elif dist is None:
                reasons.append("Location unavailable for distance comparison")
            if text_sim >= 0.15:
                reasons.append(f"{round(text_sim * 100)}% text match (TF-IDF cosine)")
            if img_sim is not None and img_sim >= 0.55:
                reasons.append(f"{round(img_sim * 100)}% visual hash similarity (dHash)")
            if same_cat:
                reasons.append("Same category")

            matches.append(
                {
                    "report_id": report.id,
                    "tracking_code": report.tracking_code or report.id,
                    "title": report.title,
                    "distance_meters": dist,
                    "text_similarity": text_sim,
                    "image_similarity": img_sim,
                    "combined_score": combined,
                    "same_category": same_cat,
                    "reasons": reasons,
                    "requires_human_review": True,
                }
            )

    matches.sort(key=lambda m: m["combined_score"], reverse=True)
    return {
        "engine": engine,
        "matches": matches[:limit],
        "requires_human_review": True,
        "disclaimer": disclaimer,
    }
