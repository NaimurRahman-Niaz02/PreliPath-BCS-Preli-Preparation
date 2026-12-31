"""FastAPI application entry point for PreliPath."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import settings


def create_application() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title=settings.app_name,
        description=settings.app_description,
        version=settings.app_version,
        debug=settings.app_debug,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    application.include_router(api_router)

    @application.get("/", tags=["Root"], summary="API root information")
    async def read_root() -> dict[str, str]:
        """Provide basic API metadata and documentation links."""
        return {
            "service": "prelipath-backend",
            "name": settings.app_name,
            "environment": settings.app_env,
            "docs_url": "/docs",
            "health_url": f"{settings.api_v1_prefix}/health",
        }

    return application


app = create_application()
