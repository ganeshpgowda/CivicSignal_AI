from __future__ import annotations

import os

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth_routes import router as auth_router
from app.api.geo_routes import router as geo_router
from app.api.reports_routes import router as reports_router
from app.api.routes import router as intelligence_router
from app.api.vision_routes import router as vision_router

app = FastAPI(
    title="CivicSignal AI — API & Local Intelligence Backend",
    description=(
        "Database-backed FastAPI service with JWT + bcrypt authentication, RBAC, "
        "append-only audit trails, evidence uploads, and 100% free local AI engines."
    ),
    version="1.1.0",
)

origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in origins if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(intelligence_router)
app.include_router(auth_router)
app.include_router(reports_router)
app.include_router(vision_router)
app.include_router(geo_router)


@app.get("/")
def root() -> dict[str, str]:
    return {
        "message": "CivicSignal AI API & Local Intelligence Backend is running.",
        "docs": "/docs",
        "health": "/api/v1/health",
    }


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    return Response(status_code=204)
