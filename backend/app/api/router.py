"""Central API router registering all versioned routes."""

from fastapi import APIRouter

from app.api.routes.admin import router as admin_router
from app.api.routes.ai import router as ai_router
from app.api.routes.auth import router as auth_router
from app.api.routes.exam_attempts import router as exam_attempts_router
from app.api.routes.exams import router as exams_router
from app.api.routes.health import router as health_router
from app.api.routes.mistake_vault import router as mistake_vault_router
from app.api.routes.practice import router as practice_router
from app.api.routes.subscriptions import router as subscriptions_router
from app.core.config import settings

api_router = APIRouter(prefix=settings.api_v1_prefix)
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(admin_router)
api_router.include_router(subscriptions_router)
api_router.include_router(practice_router)
api_router.include_router(exams_router)
api_router.include_router(exam_attempts_router)
api_router.include_router(mistake_vault_router)
api_router.include_router(ai_router)
