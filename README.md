# CivicSignal AI

**AI-Powered Community Infrastructure Intelligence Platform** — built for **OpenVerse '26**.

CivicSignal AI transforms scattered community complaints (potholes, overflowing garbage, broken streetlights, water leaks, damaged public infrastructure) into organized, prioritized, and trackable infrastructure intelligence with **human-in-the-loop governance**.

> **Status:** **P0 + P1 Complete** (SQLAlchemy 2.x + Alembic database foundation, JWT + `bcrypt` authentication, RBAC, append-only audit trail, magic-byte-verified evidence uploads, and live React ↔ FastAPI integration). P2 AI upgrades, P3 full localization expansion, and P4 code-splitting are not yet started.

---

## Architecture Overview

```text
React 19 + Vite + TypeScript (frontend/)
  ├── Transparent 3D Liquid Glass UI (Light & Dark modes)
  ├── OpenStreetMap / Satellite / Terrain / Cycling / Transit layers (Leaflet)
  ├── Voice Reporting (EN / ಕನ್ನಡ / हिन्दी via Web Speech API)
  ├── QR Code Tracking, Before/After Verification Slider & CSV/Excel/PDF Exports
  ├── Offline Report Drafts (localStorage with visible quota errors)
  └── Centralized apiClient.ts (Bearer JWT, timeouts, typed errors)
            │
            ▼  HTTP / JSON & multipart/form-data (/api/v1)
FastAPI + SQLAlchemy 2.x + Alembic (backend/)
  ├── Authentication & RBAC (JWT HS256 + bcrypt, server-verified roles)
  ├── Database: SQLite default (civicsignal.db) | PostgreSQL-ready via DATABASE_URL
  ├── Append-Only Audit Integrity (ORM guards + SQLite triggers + soft delete)
  ├── Privacy Redaction (masks emails & rounds coords for non-admins)
  └── Free Local Intelligence Endpoints (OpenCV/Pillow, Haversine + TF-IDF, Priority Engine)
```

---

## Requirements

- **Node.js** `>= 18` (verified with `v26.13.1`) & **npm**
- **Python** `>= 3.11` (verified with `3.14.5`)
- *No PostgreSQL or Docker required for local development* (uses SQLite out of the box).

---

## 1. Environment Configuration

Copy `.env.example` to `.env` (never commit `.env` to Git):

```env
# Frontend (Vite)
VITE_API_BASE_URL=http://localhost:8000/api/v1
VITE_GOOGLE_MAPS_API_KEY=   # Optional

# Backend (FastAPI)
ENVIRONMENT=development
DATABASE_URL=sqlite:///./civicsignal.db
SECRET_KEY=replace-with-a-strong-random-secret
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
ENABLE_DEMO_SEED=true
```

> **Production Safety:** When `ENVIRONMENT=production`, startup **fails safely** if `SECRET_KEY` is missing, weak (`< 32` chars), or a placeholder default. Demo account seeding is strictly disabled in production.

---

## 2. Backend Setup, Migration & Seed

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Apply Alembic migrations (fresh or existing DB)
.\.venv\Scripts\python.exe -m alembic upgrade head

# Seed 5 departments, 2 demo accounts (dev/demo only), and 8 sample reports
.\.venv\Scripts\python.exe -m app.db.seed
```

Default **development/demo** accounts created only by the seed script (configurable via `DEMO_*` env vars; **never** embedded in the frontend bundle):
- **Citizen:** `CIT-1001` / `citizen@civicsignal.in` / `Citizen@2026`
- **Admin:** `ADM-0001` / `admin@civicsignal.in` / `Admin@2026`

---

## 3. Frontend Setup

```powershell
cd frontend
npm.cmd install
```

*(On Windows PowerShell where `npm.ps1` is blocked by execution policy, use `npm.cmd` and `npx.cmd`.)*

---

## 4. Starting Both Servers

**Terminal 1 — FastAPI Backend:**
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

**Terminal 2 — React Frontend:**
```powershell
cd frontend
npm.cmd run dev
```

- **Frontend UI:** `http://localhost:5173`
- **Interactive API Docs (Swagger UI):** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/api/v1/health`

---

## 5. Authentication Workflow

1. Public registration (`POST /api/v1/auth/register`) always creates a `citizen` role account (client-supplied `role` fields are ignored).
2. Login (`POST /api/v1/auth/login`) accepts either `login_id` or `email` + password verified with `bcrypt`, returning an HS256 JWT (`60` min expiry).
3. On page reload, `AuthContext` validates the stored token via `GET /api/v1/auth/me` and clears the session on `401`.
4. Protected admin mutations enforce `Depends(require_admin)` on the backend using the authoritative database user row.

> **Security Trade-Off Note:** Local dev uses `Authorization: Bearer <JWT>` in `localStorage` for cross-origin convenience. For single-origin production deployments, prefer `HttpOnly; Secure; SameSite=Lax` cookies to mitigate XSS token theft.

---

## 6. Test & Verification Commands

**Backend (`pytest` — 14 integration & unit tests using isolated temp SQLite DBs):**
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

**Frontend (lint, typecheck, production build, and P0 + P1c assertions):**
```powershell
cd frontend
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
.\node_modules\.bin\rolldown.cmd tests/p0.verify.ts --platform node --format esm --file "$env:TEMP\cs_p0.mjs"
node "$env:TEMP\cs_p0.mjs"
.\node_modules\.bin\rolldown.cmd tests/p1c.verify.ts --platform node --format esm --file "$env:TEMP\cs_p1c.mjs"
node "$env:TEMP\cs_p1c.mjs"
```

---

## 7. Known Limitations (Honest Status)

- **Map Overlays:** `Default (OpenStreetMap)`, `Satellite (Esri)`, `Terrain`, `Cycling`, and `Transit` use live free tiles. `Traffic`, `Air Quality`, and `Wildfires` overlays are clearly labeled demo layers until external API keys are wired.
- **Civic AI Agent:** Currently a local deterministic query router over live report records — **not** an LLM.
- **Localization (`i18n`):** Partial translation coverage (`en`, `kn`, `hi`) focused on navigation, Citizen Portal, and core status labels.
- **PostgreSQL Append-Only Triggers:** SQLite DB-level triggers are active in migration `a2c4e6f8b012`; equivalent PostgreSQL triggers should be added when deploying to Postgres.
- **Static Clusters & Crew Simulator:** Corridor clusters (`CLU-01`/`CLU-02`) and the Digital Twin `+4 pts/crew` scenario slider are illustrative visualizations until P2 backend clustering is wired.
