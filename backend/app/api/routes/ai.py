"""Authenticated FastAPI routes for PreliPath AI Question Explainer."""

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_active_user
from app.db.dependencies import get_db
from app.models.user import User
from app.schemas.ai import AIQuestionExplanationRequest, AIQuestionExplanationResponse
from app.services.ai import AIDomainError, explain_question

router = APIRouter(prefix="/ai", tags=["AI Tutor"])


def _domain_error_response(error: AIDomainError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status_code,
        content={
            "status": error.code,
            "code": error.code,
            "message": error.message,
        },
    )


@router.post(
    "/explanations",
    response_model=AIQuestionExplanationResponse,
    summary="Generate an AI explanation for a submitted Anushilon or Mistake Vault question",
)
def create_question_explanation(
    payload: AIQuestionExplanationRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> AIQuestionExplanationResponse | JSONResponse:
    """Validate ownership/entitlement and generate a structured AI explanation."""
    try:
        return explain_question(db, current_user, payload)
    except AIDomainError as exc:
        return _domain_error_response(exc)
