"""Health-check endpoint for verifying backend availability."""

from fastapi import APIRouter

router = APIRouter(tags=["Health"])


@router.get("/health", summary="Check backend health status")
async def get_health() -> dict[str, str]:
    """Return service health metadata for readiness and connectivity checks."""
    return {
        "status": "ok",
        "service": "prelipath-backend",
        "message": "PreliPath backend is running",
    }
