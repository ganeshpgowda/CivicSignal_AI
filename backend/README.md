# CivicSignal AI — Local Intelligence & Database Backend

100% free, local AI/CV/NLP/analytics API and **P1a SQLAlchemy 2.x + Alembic database foundation**.

## Endpoints

- `GET  /api/v1/health` — Shows server status and which optional libraries (`opencv`, `imagehash`, `spacy_model`, `scikit_learn`) are loaded.
- `POST /api/v1/analyze/image` — OpenCV sharpness/blur, exposure, edge density, dark-region ratio, dominant RGB & `dHash` perceptual hash.
- `POST /api/v1/analyze/text` — spaCy / keyword extraction, category suggestion scores, urgency signals & extractive summary.
- `POST /api/v1/duplicates` — Combined Haversine distance + TF-IDF cosine similarity + ImageHash duplicate detection.
- `POST /api/v1/recurring` — Pandas + scikit-learn `DBSCAN` (Haversine) recurring hotspot detection.
- `POST /api/v1/priority/score` — Transparent 0–100 explainable priority scoring engine.

Interactive API docs are auto-generated at `http://localhost:8000/docs`.

## Setup & Run (Windows PowerShell)

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## Database Migrations (Alembic)

Default database is SQLite (`sqlite:///./civicsignal.db`), requiring zero external server or Docker. To use PostgreSQL later, set `DATABASE_URL=postgresql+psycopg://...` in `.env`.

```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
```

Create a new migration after model changes:
```powershell
.\.venv\Scripts\python.exe -m alembic revision --autogenerate -m "describe change"
```

## Idempotent Seed Script

Seeds 5 municipal departments, 2 demo accounts (ONLY when `ENVIRONMENT` is `development`/`demo`/`test` and `ENABLE_DEMO_SEED` is enabled — never in `production`), and 8 sample reports marked `is_sample_data=True`:

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.db.seed
```

## Run Server & Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
