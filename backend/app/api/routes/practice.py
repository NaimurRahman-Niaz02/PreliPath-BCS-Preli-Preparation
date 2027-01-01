"""FastAPI routes for redesigned Anushilon (stateless question-reading practice)."""

import uuid

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.db.dependencies import get_db
from app.schemas.practice import (
    CheckQuestionAnswerRequest,
    CheckQuestionAnswerResponse,
    PracticeOverviewPublic,
    PracticeSubjectsResponse,
    RevealQuestionAnswerResponse,
    SubjectQuestionsResponse,
)
from app.services.practice import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    PracticeDomainError,
    check_question_answer,
    get_practice_overview,
    get_subject_questions_page,
    list_practice_subjects,
    reveal_question_answer,
)

router = APIRouter(prefix="/practice", tags=["Practice (Anushilon)"])


def _domain_error_response(error: PracticeDomainError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status_code,
        content={
            "status": error.code,
            "code": error.code,
            "message": error.message,
        },
    )


@router.get(
    "/overview",
    response_model=PracticeOverviewPublic,
    summary="Get real question-bank overview counts for Anushilon",
)
def read_practice_overview(db: Session = Depends(get_db)) -> PracticeOverviewPublic:
    """Return active question, subject, topic, and per-page question counts."""
    data = get_practice_overview(db)
    return PracticeOverviewPublic(**data)


@router.get(
    "/subjects",
    response_model=PracticeSubjectsResponse,
    summary="List active subjects with topic and question counts",
)
def read_practice_subjects(db: Session = Depends(get_db)) -> PracticeSubjectsResponse:
    """Return active subjects ordered by display_order with active question counts."""
    subjects = list_practice_subjects(db)
    return PracticeSubjectsResponse(subjects=subjects)


@router.get(
    "/subjects/{subject_identifier}/questions",
    response_model=SubjectQuestionsResponse,
    summary="Get a 10-question reading page for a subject",
)
def read_subject_questions(
    subject_identifier: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    question_number: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db),
) -> SubjectQuestionsResponse | JSONResponse:
    """Return paginated active questions for one subject without exposing answers."""
    try:
        payload = get_subject_questions_page(
            db,
            subject_identifier,
            page=page,
            page_size=page_size,
            question_number=question_number,
        )
    except PracticeDomainError as exc:
        return _domain_error_response(exc)
    return SubjectQuestionsResponse(**payload)


@router.post(
    "/questions/{question_id}/check",
    response_model=CheckQuestionAnswerResponse,
    summary="Statelessly check an MCQ option without saving to the database",
)
def check_practice_question(
    question_id: uuid.UUID,
    payload: CheckQuestionAnswerRequest,
    db: Session = Depends(get_db),
) -> CheckQuestionAnswerResponse | JSONResponse:
    """Check whether the selected option is right or wrong without DB persistence."""
    try:
        result = check_question_answer(
            db,
            question_id,
            selected_option=payload.selected_option,
            subject_identifier=payload.subject_identifier,
        )
    except PracticeDomainError as exc:
        return _domain_error_response(exc)
    return CheckQuestionAnswerResponse(**result)


@router.get(
    "/questions/{question_id}/answer",
    response_model=RevealQuestionAnswerResponse,
    summary="Reveal correct answer and explanation for a single question",
)
def read_practice_question_answer(
    question_id: uuid.UUID,
    subject_identifier: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
) -> RevealQuestionAnswerResponse | JSONResponse:
    """Return correct option and optional explanation for one active question."""
    try:
        result = reveal_question_answer(
            db,
            question_id,
            subject_identifier=subject_identifier,
        )
    except PracticeDomainError as exc:
        return _domain_error_response(exc)
    return RevealQuestionAnswerResponse(**result)
