"""FastAPI application entry point for PreliPath."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import settings
from app.db.database import get_session_factory
from app.services.auth.session_service import run_auth_cleanup_cycle
from app.services.exams.exam_attempt_service import finalize_expired_attempts

logger = logging.getLogger(__name__)
EXAM_EXPIRY_SWEEP_INTERVAL_SECONDS = 30


def _run_periodic_cleanup_sync() -> tuple[int, int]:
    """Execute synchronous DB cleanup inside a worker thread."""
    session_factory = get_session_factory()
    with session_factory() as db:
        return run_auth_cleanup_cycle(db)


def _run_exam_expiry_sweep_sync() -> int:
    """Auto-submit any expired in-progress exam attempts inside a worker thread."""
    session_factory = get_session_factory()
    with session_factory() as db:
        count = finalize_expired_attempts(db)
        if count > 0:
            db.commit()
        return count


async def _exam_expiry_sweep_loop(stop_event: asyncio.Event) -> None:
    """Periodically finalize expired in-progress examination attempts."""
    while not stop_event.is_set():
        try:
            finalized_count = await asyncio.to_thread(_run_exam_expiry_sweep_sync)
            if finalized_count > 0:
                logger.info(
                    "Exam expiration worker auto-submitted %d expired attempt(s)",
                    finalized_count,
                )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Exam expiration sweep iteration failed")

        try:
            await asyncio.wait_for(
                stop_event.wait(), timeout=EXAM_EXPIRY_SWEEP_INTERVAL_SECONDS
            )
        except TimeoutError:
            continue
        except asyncio.CancelledError:
            raise


async def _auth_cleanup_loop(stop_event: asyncio.Event) -> None:
    """Periodically remove expired pending registrations and stale rate-limit events."""
    interval = max(1, settings.auth_cleanup_interval_seconds)
    while not stop_event.is_set():
        try:
            pending_removed, rate_events_removed = await asyncio.to_thread(
                _run_periodic_cleanup_sync
            )
            if pending_removed or rate_events_removed:
                logger.info(
                    "Auth periodic cleanup removed %d pending_registrations and %d auth_rate_limit_events",
                    pending_removed,
                    rate_events_removed,
                )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Auth periodic cleanup iteration failed")

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval)
        except TimeoutError:
            continue
        except asyncio.CancelledError:
            raise


@asynccontextmanager
async def lifespan(_application: FastAPI) -> AsyncIterator[None]:
    """Manage background maintenance tasks during FastAPI application lifecycle."""
    stop_event = asyncio.Event()
    cleanup_task = asyncio.create_task(
        _auth_cleanup_loop(stop_event),
        name="auth-periodic-cleanup",
    )
    exam_expiry_task = asyncio.create_task(
        _exam_expiry_sweep_loop(stop_event),
        name="exam-expiry-sweep",
    )
    try:
        yield
    finally:
        stop_event.set()
        cleanup_task.cancel()
        exam_expiry_task.cancel()
        with suppress(asyncio.CancelledError):
            await cleanup_task
        with suppress(asyncio.CancelledError):
            await exam_expiry_task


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
        lifespan=lifespan,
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
