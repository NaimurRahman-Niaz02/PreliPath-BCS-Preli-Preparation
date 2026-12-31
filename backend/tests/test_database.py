"""Unit and integration tests for SQLAlchemy configuration and PostgreSQL connectivity."""

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.core.config import redact_database_url, settings, validate_database_url
from app.db.database import Base, create_db_engine, get_session_factory
from app.db.dependencies import get_db
from app.main import app


def test_validate_database_url_rejects_empty_values() -> None:
    """Unit test: DATABASE_URL validation rejects missing or blank values."""
    with pytest.raises(ValueError, match="DATABASE_URL"):
        validate_database_url(None)

    with pytest.raises(ValueError, match="DATABASE_URL"):
        validate_database_url("   ")


def test_redact_database_url_masks_password() -> None:
    """Unit test: redacted URL never exposes database passwords."""
    redacted = redact_database_url(
        "postgresql+psycopg://sample_user:super_secret_pw@127.0.0.1:5432/prelipath"
    )

    assert "super_secret_pw" not in redacted
    assert redacted == "postgresql+psycopg://sample_user:***@127.0.0.1:5432/prelipath"


def test_sqlalchemy_declarative_base_and_pre_ping_configured() -> None:
    """Unit test: SQLAlchemy Base is defined and engine uses pool_pre_ping."""
    assert hasattr(Base, "metadata")
    test_engine = create_db_engine(
        "postgresql+psycopg://user:pass@127.0.0.1:5432/prelipath"
    )
    try:
        assert test_engine.pool._pre_ping is True
    finally:
        test_engine.dispose()


def test_health_db_failure_returns_503_without_leaking_credentials() -> None:
    """Unit test: /api/v1/health/db returns 503 and hides internal error details."""

    class FailingSession:
        def execute(self, *_args: object, **_kwargs: object) -> object:
            raise OperationalError(
                "SELECT 1",
                {},
                Exception("password authentication failed for secret_password_123"),
            )

    def override_get_db() -> Generator[FailingSession, None, None]:
        yield FailingSession()

    app.dependency_overrides[get_db] = override_get_db
    try:
        client = TestClient(app)
        response = client.get("/api/v1/health/db")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json() == {
        "status": "error",
        "database": "disconnected",
        "detail": "Database connection failed.",
    }
    assert "secret_password_123" not in response.text


@pytest.mark.integration
def test_database_url_is_configured_for_prelipath() -> None:
    """Integration test: backend/.env provides a non-placeholder prelipath URL."""
    url = settings.require_database_url()
    assert "prelipath" in url
    assert "USERNAME:PASSWORD" not in url, (
        "Configure real local PostgreSQL credentials in backend/.env before running integration tests."
    )


@pytest.mark.integration
def test_sqlalchemy_live_connection_executes_select_1() -> None:
    """Integration test: SQLAlchemy executes SELECT 1 on the existing prelipath database."""
    session_factory = get_session_factory()
    db = session_factory()
    try:
        row = db.execute(
            text(
                "SELECT current_database() AS db_name, current_user AS db_user, 1 AS connection_test"
            )
        ).one()
        assert row.db_name == "prelipath"
        assert row.connection_test == 1
        assert bool(row.db_user)
    finally:
        db.close()


@pytest.mark.integration
def test_health_db_endpoint_live_integration() -> None:
    """Integration test: GET /api/v1/health/db verifies live PostgreSQL connectivity."""
    client = TestClient(app)
    response = client.get("/api/v1/health/db")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "database": "connected",
        "database_name": "prelipath",
    }
