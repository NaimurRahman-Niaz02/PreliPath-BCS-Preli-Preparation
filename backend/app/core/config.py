"""Application configuration loaded from environment variables."""

import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env", override=True)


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


def validate_database_url(database_url: str | None) -> str:
    """Validate that DATABASE_URL is present and non-empty."""
    if not database_url or not database_url.strip():
        raise ValueError(
            "DATABASE_URL environment variable is required and cannot be empty."
        )
    return database_url.strip()


def redact_database_url(database_url: str | None) -> str:
    """Return a credential-redacted database URL safe for logs and diagnostics."""
    if not database_url or not database_url.strip():
        return "<not-configured>"

    parsed = urlsplit(database_url.strip())
    if not parsed.hostname:
        return "<configured>"

    netloc = parsed.hostname
    if parsed.port:
        netloc = f"{netloc}:{parsed.port}"
    if parsed.username:
        netloc = f"{parsed.username}:***@{netloc}"

    return urlunsplit((parsed.scheme, netloc, parsed.path, parsed.query, ""))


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
    database_url: str = field(
        default_factory=lambda: os.getenv("DATABASE_URL", "").strip()
    )

    def require_database_url(self) -> str:
        """Return a validated DATABASE_URL or raise ValueError if missing."""
        return validate_database_url(self.database_url)


settings = Settings()
