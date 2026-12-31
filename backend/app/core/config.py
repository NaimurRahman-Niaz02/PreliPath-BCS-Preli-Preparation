"""Application configuration loaded from environment variables."""

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env")


def _parse_origins(raw_origins: str | None) -> list[str]:
    """Parse comma-separated CORS origins into a clean list."""
    default_origins = [
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ]
    if not raw_origins:
        return default_origins
    origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
    return origins or default_origins


@dataclass(frozen=True)
class Settings:
    """Immutable application settings."""

    app_name: str = field(
        default_factory=lambda: os.getenv("APP_NAME", "PreliPath API")
    )
    app_description: str = (
        "Backend API for the PreliPath BCS Preliminary Preparation Platform."
    )
    app_version: str = "0.1.0"
    app_env: str = field(
        default_factory=lambda: os.getenv("APP_ENV", "development")
    )
    app_debug: bool = field(
        default_factory=lambda: os.getenv("APP_DEBUG", "true").lower() == "true"
    )
    api_v1_prefix: str = field(
        default_factory=lambda: os.getenv("API_V1_PREFIX", "/api/v1")
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_origins(os.getenv("CORS_ORIGINS"))
    )


settings = Settings()
