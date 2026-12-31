"""Health-check endpoints for application and PostgreSQL availability."""

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.dependencies import get_db

router = APIRouter(tags=["Health"])


@router.get("/health", summary="Check backend health status")
async def get_health() -> dict[str, str]:
    """Return service health metadata for readiness and connectivity checks."""
    return {
        "status": "ok",
        "service": "prelipath-backend",
        "message": "PreliPath backend is running",
    }


@router.get("/health/db", summary="Check PostgreSQL database connectivity")
def get_database_health(db: Session = Depends(get_db)) -> JSONResponse:
    """Execute a lightweight SQL query to verify live PostgreSQL connectivity."""
    try:
        row = db.execute(text("SELECT 1 AS ok, current_database() AS db_name")).one()
        if row.ok != 1:
            raise SQLAlchemyError("Unexpected SELECT 1 result")
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "status": "ok",
                "database": "connected",
                "database_name": str(row.db_name),
            },
        )
    except SQLAlchemyError:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "error",
                "database": "disconnected",
                "detail": "Database connection failed.",
            },
        )
