"""Authenticated FastAPI routes for PreliPath AI Tutor & Weakness Analyzer."""

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_active_user
from app.db.dependencies import get_db
from app.models.user import User
from app.schemas.ai import (
    AIQuestionExplanationRequest,
    AIQuestionExplanationResponse,
    AnalysisPeriod,
    LatestWeaknessAnalysisResponse,
    WeaknessAnalysisRequest,
    WeaknessAnalysisResponse,
)
from app.services.ai import (
    AIDomainError,
    explain_question,
    generate_or_get_weakness_analysis,
    get_latest_weakness_analysis,
)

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


@router.post(
    "/weakness-analysis",
    response_model=WeaknessAnalysisResponse,
    summary="Generate or retrieve a cached AI Weakness Analysis for the student",
)
def create_weakness_analysis(
    payload: WeaknessAnalysisRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> WeaknessAnalysisResponse | JSONResponse:
    """Aggregate PostgreSQL exam/Mistake Vault metrics and return validated AI analysis."""
    try:
        return generate_or_get_weakness_analysis(db, current_user, payload)
    except AIDomainError as exc:
        return _domain_error_response(exc)


@router.get(
    "/weakness-analysis/latest",
    response_model=LatestWeaknessAnalysisResponse,
    summary="Retrieve the latest saved AI Weakness Analysis without calling Gemini",
)
def read_latest_weakness_analysis(
    period: AnalysisPeriod = Query(default="last_30_days"),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> LatestWeaknessAnalysisResponse | JSONResponse:
    """Return latest saved analysis paired with live PostgreSQL statistics."""
    try:
        return get_latest_weakness_analysis(db, current_user, period=period)
    except AIDomainError as exc:
        return _domain_error_response(exc)
