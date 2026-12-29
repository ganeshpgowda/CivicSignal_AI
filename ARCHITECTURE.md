# CivicSignal AI — System Architecture & Implementation Plan

> **Hackathon:** OpenVerse '26  
> **Vision:** Transform scattered community infrastructure complaints into organized, prioritized, and trackable infrastructure intelligence.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React + Vite + TypeScript)"]
        LP["Landing Page"]
        CD["Citizen Dashboard & Report Flow"]
        AD["Admin Operations Dashboard"]
        MAP["Interactive OSM Map (Leaflet)"]
        AI_UI["Intelligence Review Queue"]
    end

    subgraph API["Backend (FastAPI + Pydantic)"]
        REST["REST API (/api/v1)"]
        AUTH["JWT Auth & RBAC"]
        SVC["Report & Resolution Services"]
        ENG["Infrastructure Intelligence Engine"]
    end

    subgraph AI["AI / ML Pipeline (Phase 3+)"]
        CV["Image Classifier (CV)"]
        EMB["Image Embeddings (Similarity)"]
        NLP["Text Analysis & Keyword Extraction"]
        SCORE["Explainable Priority Scorer"]
        GEO["Geospatial Clustering (PostGIS/DBSCAN)"]
    end

    subgraph Data["Data Layer"]
        PG[("PostgreSQL + PostGIS")]
        STORE["Object Storage / Local Media"]
    end

    Client -->|HTTPS / JSON| REST
    REST --> AUTH
    REST --> SVC
    SVC --> ENG
    ENG --> CV
    ENG --> EMB
    ENG --> NLP
    ENG --> SCORE
    ENG --> GEO
    SVC --> PG
    SVC --> STORE
    GEO --> PG
```

---

## 2. Folder Structure

```text
CivicSignal_AI/
├── ARCHITECTURE.md            # This architecture & phased plan document
├── README.md                  # Quickstart & setup guide
├── .env.example               # Shared environment variable template
├── .gitignore
├── frontend/                  # React + Vite + TypeScript + Tailwind CSS
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   └── src/
│       ├── main.tsx
│       ├── App.tsx            # Route definitions & app providers
│       ├── index.css          # Tailwind CSS & custom design tokens
│       ├── types/
│       │   └── domain.ts      # Shared TypeScript interfaces matching DB models
│       ├── data/
│       │   └── sampleData.ts  # Clearly labeled Phase 1 sample/demo data
│       ├── context/
│       │   └── ReportsContext.tsx # Client-side state store for Phase 1 CRUD
│       ├── components/
│       │   ├── layout/
│       │   │   ├── AppShell.tsx   # Responsive sidebar + top bar
│       │   │   └── PublicNav.tsx  # Landing page header
│       │   ├── ui/
│       │   │   ├── Badge.tsx      # Status, priority, and category badges
│       │   │   ├── Button.tsx     # Reusable button variants
│       │   │   ├── Card.tsx       # Elevated SaaS card surface
│       │   │   ├── Modal.tsx      # Accessible dialog modal
│       │   │   └── StatCard.tsx   # KPI metric card with trend indicator
│       │   ├── map/
│       │   │   └── IssueMap.tsx   # React Leaflet + OpenStreetMap viewer
│       │   └── reports/
│       │       ├── ReportDetailModal.tsx # Full report + AI reasoning + status updates
│       │       └── NewReportModal.tsx    # Citizen report submission flow
│       ├── pages/
│       │   ├── LandingPage.tsx
│       │   ├── CitizenDashboard.tsx
│       │   ├── AdminDashboard.tsx
│       │   ├── MapExplorerPage.tsx
│       │   ├── IntelligenceEnginePage.tsx
│       │   └── ReportsManagementPage.tsx
│       └── utils/
│           └── cn.ts          # Tailwind class merging helper
│
└── backend/                   # Planned for Phase 2 (FastAPI + SQLAlchemy + PostGIS)
    ├── app/
    │   ├── main.py
    │   ├── core/              # Config, security, DB session
    │   ├── models/            # SQLAlchemy + GeoAlchemy2 models
    │   ├── schemas/           # Pydantic request/response schemas
    │   ├── api/v1/            # Route handlers
    │   ├── services/          # Business logic & storage
    │   └── intelligence/      # CV, embeddings, clustering, scoring
    ├── migrations/            # Alembic migrations
    └── requirements.txt
```

---

## 3. Core Database Schema (Planned for Phase 2)

Using **PostgreSQL 16 + PostGIS** with SQLAlchemy 2.0 and GeoAlchemy2:

| Table | Purpose | Key Columns & Relationships |
|---|---|---|
| `users` | Citizens & municipal administrators | `id (UUID PK)`, `email (unique)`, `password_hash`, `full_name`, `role (citizen\|admin)`, `created_at` |
| `issue_categories` | Normalized infrastructure categories | `id (PK)`, `slug (unique)`, `name`, `description`, `default_sla_hours`, `icon` |
| `issue_clusters` | Geographically grouped related incidents | `id (UUID PK)`, `category_id (FK)`, `centroid (GEOGRAPHY POINT)`, `radius_meters`, `report_count`, `status`, `created_at` |
| `infrastructure_reports` | Primary complaint entity | `id (UUID PK)`, `tracking_code (unique)`, `reporter_id (FK)`, `category_id (FK)`, `cluster_id (FK nullable)`, `title`, `description`, `status (open\|triaged\|in_progress\|resolved\|dismissed)`, `location (GEOGRAPHY POINT)`, `address_text`, `ward`, `created_at`, `updated_at` |
| `report_images` | Uploaded citizen photos + embeddings | `id (UUID PK)`, `report_id (FK)`, `storage_url`, `embedding (VECTOR/ARRAY)`, `phash`, `mime_type`, `uploaded_at` |
| `priority_assessments` | Explainable AI priority outputs & admin overrides | `id (UUID PK)`, `report_id (FK)`, `score (0-100)`, `level (low\|medium\|high\|critical)`, `factors_json (JSONB)`, `suggested_category_id (FK)`, `duplicate_of_id (FK nullable)`, `similarity_score`, `model_version`, `admin_override_score`, `admin_override_reason`, `reviewed_by (FK)`, `created_at` |
| `status_history` | Immutable audit trail of report lifecycle | `id (UUID PK)`, `report_id (FK)`, `changed_by (FK)`, `previous_status`, `new_status`, `note`, `created_at` |
| `resolution_evidence` | Proof of repair uploaded by administrators | `id (UUID PK)`, `report_id (FK)`, `uploaded_by (FK)`, `storage_url`, `notes`, `verified_at` |

> **AI Safety & Honesty Principle:** `priority_assessments` stores recommendations only. AI never transitions a report's status to `verified` or `resolved`. Administrators retain full override authority with a logged audit trail in `status_history`.

---

## 4. Infrastructure Intelligence Engine Design

1. **Incoming Report Ingestion** — Validates photo, description, category, and GPS coordinates.
2. **Category Suggestion** — Computer vision classifier (Phase 3) suggests a category with confidence; never silently overwrites citizen input.
3. **Duplicate Detection** — Combines perceptual hashing / image embeddings + text cosine similarity + geospatial distance threshold (e.g., 150m).
4. **Geospatial Issue Clustering** — Groups nearby reports of the same category via PostGIS `ST_DWithin` / DBSCAN.
5. **Explainable Priority Scoring (0–100)** — Transparent weighted rubric:
   - Safety / Severity keywords & visual severity (`0–35 pts`)
   - Category base risk weight (`0–20 pts`)
   - Nearby report density / cluster size (`0–20 pts`)
   - Age / time unresolved (`0–15 pts`)
   - Critical proximity (schools, hospitals, arterial roads) (`0–10 pts`)
6. **Human-in-the-Loop Override** — Admins see every factor breakdown and can override priority with a documented reason.

---

## 5. Key Dependencies

### Frontend (Phase 1 — Installed)
- `react`, `react-dom`, `typescript`, `vite`
- `tailwindcss`, `@tailwindcss/vite`
- `react-router-dom`
- `lucide-react`
- `recharts`
- `leaflet`, `react-leaflet`, `@types/leaflet`
- `clsx`, `tailwind-merge`

### Backend (Phase 2 — Planned)
- `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`
- `sqlalchemy`, `alembic`, `psycopg[binary]`, `geoalchemy2`
- `python-jose[cryptography]`, `passlib[bcrypt]`, `python-multipart`

### AI / ML (Phase 3 — Planned)
- `torch` / `torchvision` or ONNX Runtime (lightweight pretrained classifier)
- `sentence-transformers` or TF-IDF + cosine similarity (text & duplicate scoring)
- `scikit-learn` (DBSCAN clustering), `pillow`, `imagehash`

---

## 6. Phased Development Plan

| Phase | Scope | Status |
|---|---|---|
| **Phase 1** | Frontend foundation: Vite + React + TypeScript + Tailwind CSS, design system, landing page, citizen dashboard, admin dashboard, interactive OSM map, report submission modal, resolution drawer, clearly labeled sample data store | **In Progress** |
| **Phase 2** | Backend foundation: FastAPI project, PostgreSQL + PostGIS Docker Compose, SQLAlchemy models, Alembic migrations, CRUD REST API, image upload handling, JWT auth | Planned |
| **Phase 3** | Infrastructure Intelligence Engine: real image classification, text similarity, PostGIS geospatial clustering, explainable priority scorer, admin override persistence | Planned |
| **Phase 4** | End-to-end polish: frontend-to-backend API integration, real-time notifications, error boundaries, automated tests (pytest + Vitest), deployment guide & hackathon demo script | Planned |
