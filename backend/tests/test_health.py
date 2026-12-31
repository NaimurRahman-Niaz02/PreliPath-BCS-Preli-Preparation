"""Tests for the FastAPI health-check and root endpoints."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint_returns_ok() -> None:
    """Verify GET /api/v1/health returns HTTP 200 and expected JSON payload."""
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "prelipath-backend",
        "message": "PreliPath backend is running",
    }


def test_root_endpoint_returns_api_metadata() -> None:
    """Verify GET / returns HTTP 200 with service metadata."""
    response = client.get("/")

    assert response.status_code == 200
    payload = response.json()
    assert payload["service"] == "prelipath-backend"
    assert payload["health_url"] == "/api/v1/health"
