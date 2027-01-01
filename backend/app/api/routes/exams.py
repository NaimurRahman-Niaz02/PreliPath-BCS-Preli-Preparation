"""Public read-only FastAPI routes for PreliPath exam scheduling and catalogue."""

from fastapi import APIRouter, Body, Depends, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_optional_current_user, require_active_user
from app.db.dependencies import get_db
from app.models.user import User
from app.schemas.exams import (
    ExamDetailResponse,
    ExamHistoryResponse,
    ExamOverviewResponse,
    ExamScheduleOccurrenceResponse,
    ExamSearchResponse,
    PastExamsResponse,
    StartExamAttemptRequest,
    StartExamAttemptResponse,
    UpcomingExamsResponse,
)
from app.services.exams import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    ExamDomainError,
    get_exam_details,
    get_exam_overview,
    get_exam_schedule_occurrence,
    list_past_exams,
    list_upcoming_exams,
    list_user_exam_history,
    search_exams,
    start_or_resume_exam_attempt,
)

router = APIRouter(prefix="/exams", tags=["Exams (Schedule & Catalogue)"])


def _domain_error_response(error: ExamDomainError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status_code,
        content={
            "status": error.code,
            "code": error.code,
            "message": error.message,
            **error.extra,
        },
    )


@router.get(
    "/overview",
    response_model=ExamOverviewResponse,
    summary="Get exam catalogue counts and the next scheduled daily Quick Commute exam",
)
def read_exam_overview(db: Session = Depends(get_db)) -> ExamOverviewResponse:
    """Return upcoming/on-demand counts and next daily Quick Commute occurrence."""
    return ExamOverviewResponse(**get_exam_overview(db))


@router.get(
    "/upcoming",
    response_model=UpcomingExamsResponse,
    summary="List chronological upcoming daily Quick Commute occurrences",
)
def read_upcoming_exams(
    q: str = Query(default="", max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    db: Session = Depends(get_db),
) -> UpcomingExamsResponse | JSONResponse:
    """Return paginated upcoming daily Quick Commute schedule."""
    try:
        payload = list_upcoming_exams(db, q=q, page=page, page_size=page_size)
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return UpcomingExamsResponse(**payload)


@router.get(
    "/past",
    response_model=PastExamsResponse,
    summary="List published on-demand Full Mock exams",
)
def read_past_exams(
    q: str = Query(default="", max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    db: Session = Depends(get_db),
) -> PastExamsResponse | JSONResponse:
    """Return paginated published on-demand Full Mock library newest first."""
    try:
        payload = list_past_exams(db, q=q, page=page, page_size=page_size)
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return PastExamsResponse(**payload)


@router.get(
    "/search",
    response_model=ExamSearchResponse,
    summary="Search across upcoming daily Quick Commute and published Full Mock exams",
)
def read_exam_search(
    q: str = Query(default="", max_length=120),
    upcoming_limit: int = Query(default=6, ge=1, le=20),
    past_limit: int = Query(default=6, ge=1, le=20),
    db: Session = Depends(get_db),
) -> ExamSearchResponse:
    """Search matching published exams across both availability categories."""
    return ExamSearchResponse(
        **search_exams(
            db,
            q=q,
            upcoming_limit=upcoming_limit,
            past_limit=past_limit,
        )
    )


@router.get(
    "/history",
    response_model=ExamHistoryResponse,
    summary="Get authenticated user's permanent examination history",
)
def read_exam_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=20),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> ExamHistoryResponse | JSONResponse:
    """Return user's own examination attempts, newest first."""
    try:
        payload = list_user_exam_history(
            db,
            current_user,
            page=page,
            page_size=page_size,
        )
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return ExamHistoryResponse(**payload)


@router.post(
    "/{exam_identifier}/attempts",
    response_model=StartExamAttemptResponse,
    summary="Start a new exam attempt or resume an existing attempt for the same exam",
)
def create_exam_attempt(
    exam_identifier: str,
    payload: StartExamAttemptRequest = Body(default_factory=StartExamAttemptRequest),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> StartExamAttemptResponse | JSONResponse:
    """Validate eligibility, schedule window, and prepared paper, then start or resume."""
    try:
        result = start_or_resume_exam_attempt(
            db,
            current_user,
            exam_identifier,
            occurrence_date_str=payload.occurrence_date,
        )
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return StartExamAttemptResponse(**result)


@router.get(
    "/{exam_slug}/schedule",
    response_model=ExamScheduleOccurrenceResponse,
    summary="Get a specific dated occurrence for a daily scheduled exam",
)
def read_exam_schedule_occurrence(
    exam_slug: str,
    date: str | None = Query(default=None, max_length=20),
    db: Session = Depends(get_db),
) -> ExamScheduleOccurrenceResponse | JSONResponse:
    """Validate occurrence date and return UTC + Asia/Dhaka schedule data."""
    try:
        payload = get_exam_schedule_occurrence(
            db,
            exam_slug,
            occurrence_date=date,
        )
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return ExamScheduleOccurrenceResponse(**payload)


@router.get(
    "/{exam_slug}",
    response_model=ExamDetailResponse,
    summary="Get exam details for either a scheduled occurrence or on-demand exam",
)
def read_exam_details(
    exam_slug: str,
    date: str | None = Query(default=None, max_length=20),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> ExamDetailResponse | JSONResponse:
    """Return details-only exam metadata, mode specs, and schedule information."""
    try:
        payload = get_exam_details(
            db,
            exam_slug,
            occurrence_date=date,
            viewer=current_user,
        )
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return ExamDetailResponse(**payload)
