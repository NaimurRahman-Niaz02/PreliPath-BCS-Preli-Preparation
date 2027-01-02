"""Authenticated FastAPI routes for PreliPath AI Tutor & Weakness Analyzer."""

import uuid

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
    StudyPlanCreateRequest,
    StudyPlanHistoryResponse,
    StudyPlanResponse,
    StudyPlanTaskStatusUpdateRequest,
    WeaknessAnalysisRequest,
    WeaknessAnalysisResponse,
)
from app.services.ai import (
    AIDomainError,
    explain_question,
    generate_or_get_study_plan,
    generate_or_get_weakness_analysis,
    get_current_study_plan,
    get_latest_weakness_analysis,
    get_study_plan_by_id,
    list_study_plan_history,
    update_study_plan_task_status,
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


@router.post(
    "/study-strategies",
    response_model=StudyPlanResponse,
    summary="Generate and save a personalized AI BCS Study Plan",
)
def create_study_plan(
    payload: StudyPlanCreateRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> StudyPlanResponse | JSONResponse:
    """Validate inputs/entitlement and generate or return matching active study plan."""
    try:
        return generate_or_get_study_plan(db, current_user, payload)
    except AIDomainError as exc:
        return _domain_error_response(exc)


@router.get(
    "/study-strategies/current",
    response_model=StudyPlanResponse,
    summary="Fetch the student's current active study plan without triggering AI",
)
def read_current_study_plan(
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> StudyPlanResponse | JSONResponse:
    """Return the active (or latest completed) study plan and progress stats."""
    try:
        return get_current_study_plan(db, current_user)
    except AIDomainError as exc:
        return _domain_error_response(exc)


@router.get(
    "/study-strategies/history",
    response_model=StudyPlanHistoryResponse,
    summary="List the student's saved study plans",
)
def read_study_plan_history(
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> StudyPlanHistoryResponse | JSONResponse:
    """Return paginated study plan history ordered newest first."""
    try:
        return list_study_plan_history(db, current_user, limit=limit, offset=offset)
    except AIDomainError as exc:
        return _domain_error_response(exc)


@router.get(
    "/study-strategies/{plan_id}",
    response_model=StudyPlanResponse,
    summary="Fetch a specific saved study plan owned by the student",
)
def read_study_plan_by_id(
    plan_id: uuid.UUID,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> StudyPlanResponse | JSONResponse:
    """Return details and tasks for a single owned study plan."""
    try:
        return get_study_plan_by_id(db, current_user, plan_id=plan_id)
    except AIDomainError as exc:
        return _domain_error_response(exc)


@router.patch(
    "/study-strategies/{plan_id}/tasks/{task_id}",
    response_model=StudyPlanResponse,
    summary="Update completion status of a study plan task",
)
def patch_study_plan_task_status(
    plan_id: uuid.UUID,
    task_id: uuid.UUID,
    payload: StudyPlanTaskStatusUpdateRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> StudyPlanResponse | JSONResponse:
    """Update a study task status (pending, completed, skipped) and return updated plan."""
    try:
        return update_study_plan_task_status(
            db,
            current_user,
            plan_id=plan_id,
            task_id=task_id,
            new_status=payload.status,
        )
    except AIDomainError as exc:
        return _domain_error_response(exc)
