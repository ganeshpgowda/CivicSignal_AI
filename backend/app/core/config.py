"""Environment-driven backend configuration for CivicSignal AI.

Fails safely when ENVIRONMENT=production and SECRET_KEY is missing or weak.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

try:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
    load_dotenv(Path(__file__).resolve().parents[3] / ".env")
except ImportError:
    pass

_INSECURE_DEFAULTS = {
    "",
    "replace-with-a-strong-random-secret",
    "changeme",
    "secret",
    "dev-secret",
}


@dataclass(frozen=True)
class Settings:
    environment: str
    database_url: str
    secret_key: str
    enable_demo_seed: bool
    demo_citizen_id: str
    demo_citizen_email: str
    demo_citizen_password: str
    demo_admin_id: str
    demo_admin_email: str
    demo_admin_password: str


def load_settings() -> Settings:
    environment = os.getenv("ENVIRONMENT", "development").strip().lower()
    database_url = os.getenv("DATABASE_URL", "sqlite:///./civicsignal.db").strip()
    secret_key = os.getenv("SECRET_KEY", "").strip()

    is_production = environment == "production"
    if is_production and (secret_key.lower() in _INSECURE_DEFAULTS or len(secret_key) < 32):
        raise RuntimeError(
            "FATAL: ENVIRONMENT=production requires a strong SECRET_KEY "
            "(at least 32 characters and not a placeholder default)."
        )

    if not secret_key:
        # Development-only fallback; never accepted in production
        secret_key = "dev-only-insecure-key-do-not-use-in-production"

    demo_flag_raw = os.getenv("ENABLE_DEMO_SEED", "").strip().lower()
    if is_production:
        enable_demo_seed = False
    elif demo_flag_raw in ("1", "true", "yes"):
        enable_demo_seed = True
    elif demo_flag_raw in ("0", "false", "no"):
        enable_demo_seed = False
    else:
        enable_demo_seed = environment in ("development", "demo", "test")

    return Settings(
        environment=environment,
        database_url=database_url,
        secret_key=secret_key,
        enable_demo_seed=enable_demo_seed,
        demo_citizen_id=os.getenv("DEMO_CITIZEN_ID", "CIT-1001"),
        demo_citizen_email=os.getenv("DEMO_CITIZEN_EMAIL", "citizen@civicsignal.in"),
        demo_citizen_password=os.getenv("DEMO_CITIZEN_PASSWORD", "Citizen@2026"),
        demo_admin_id=os.getenv("DEMO_ADMIN_ID", "ADM-0001"),
        demo_admin_email=os.getenv("DEMO_ADMIN_EMAIL", "admin@civicsignal.in"),
        demo_admin_password=os.getenv("DEMO_ADMIN_PASSWORD", "Admin@2026"),
    )


settings = load_settings()
