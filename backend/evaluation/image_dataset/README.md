# Image Classification Evaluation Dataset Structure

Place **manually verified, labelled** evaluation images (JPEG / PNG / WEBP) into these folders before running:

```text
backend/evaluation/image_dataset/
  pothole/
  damaged_road/
  garbage/
  streetlight/
  water_leak/
  other_scene/
```

## Rules
- Never mix training images into this test directory.
- Aim for at least 20–30 images per category (including blurry, night-time, wet-surface, and non-infrastructure negative examples in `other_scene/`).
- Run `backend\.venv\Scripts\python.exe scripts\evaluate_system.py` (or in your CLIP-enabled `.venv-ai` environment) to compute **real** accuracy, per-class precision, recall, F1-score, and confusion matrix.
- When `torch` + `transformers` are not installed or the folders are empty, the script honestly reports `status: "not_measured"` — it never fabricates accuracy metrics.
