"""Authenticated FastAPI routes for active exam attempts, answers, submission, and results."""

import uuid

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_active_user
from app.db.dependencies import get_db
from app.models.user import User
from app.schemas.exams import (
    ExamAttemptMetadataPublic,
    ExamAttemptQuestionsPageResponse,
    ExamAttemptResultResponse,
    SubmitExamAttemptResponse,
    UpdateAttemptAnswerRequest,
    UpdateAttemptAnswerResponse,
    UpdateAttemptReviewRequest,
    UpdateAttemptReviewResponse,
)
from app.services.exams import (
    ExamDomainError,
    get_attempt_metadata,
    get_attempt_questions_page,
    get_exam_attempt_result,
    submit_exam_attempt,
    update_attempt_answer,
    update_attempt_review_flag,
)

router = APIRouter(prefix="/exam-attempts", tags=["Exam Attempts"])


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
    "/{attempt_id}",
    response_model=ExamAttemptMetadataPublic,
    summary="Get authoritative metadata, deadline timer, and palette for an owned attempt",
)
def read_exam_attempt(
    attempt_id: uuid.UUID,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> ExamAttemptMetadataPublic | JSONResponse:
    """Return active attempt metadata and server deadline, auto-finalizing if expired."""
    try:
        payload = get_attempt_metadata(db, current_user, attempt_id)
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return ExamAttemptMetadataPublic(**payload)


@router.get(
    "/{attempt_id}/questions",
    response_model=ExamAttemptQuestionsPageResponse,
    summary="Retrieve 10 paginated attempt question snapshots",
)
def read_exam_attempt_questions(
    attempt_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=10),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> ExamAttemptQuestionsPageResponse | JSONResponse:
    """Return active attempt question page without exposing correct answers."""
    try:
        payload = get_attempt_questions_page(
            db,
            current_user,
            attempt_id,
            page=page,
            page_size=page_size,
        )
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return ExamAttemptQuestionsPageResponse(**payload)


@router.put(
    "/{attempt_id}/questions/{attempt_question_id}/answer",
    response_model=UpdateAttemptAnswerResponse,
    summary="Select, change, or deselect (null) an MCQ answer",
)
def save_exam_attempt_answer(
    attempt_id: uuid.UUID,
    attempt_question_id: uuid.UUID,
    payload: UpdateAttemptAnswerRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> UpdateAttemptAnswerResponse | JSONResponse:
    """Idempotently save or clear the student's selected answer on an active attempt."""
    try:
        result = update_attempt_answer(
            db,
            current_user,
            attempt_id,
            attempt_question_id,
            selected_answer=payload.selected_answer,
        )
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return UpdateAttemptAnswerResponse(**result)


@router.patch(
    "/{attempt_id}/questions/{attempt_question_id}/review",
    response_model=UpdateAttemptReviewResponse,
    summary="Set or clear the Mark for Review flag on an attempt question",
)
def save_exam_attempt_review_flag(
    attempt_id: uuid.UUID,
    attempt_question_id: uuid.UUID,
    payload: UpdateAttemptReviewRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> UpdateAttemptReviewResponse | JSONResponse:
    """Persist Mark for Review toggle state for an active attempt."""
    try:
        result = update_attempt_review_flag(
            db,
            current_user,
            attempt_id,
            attempt_question_id,
            marked_for_review=payload.marked_for_review,
        )
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return UpdateAttemptReviewResponse(**result)


@router.post(
    "/{attempt_id}/submit",
    response_model=SubmitExamAttemptResponse,
    summary="Manually submit or timeout-finalize an exam attempt",
)
def submit_owned_exam_attempt(
    attempt_id: uuid.UUID,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> SubmitExamAttemptResponse | JSONResponse:
    """Idempotently finalize attempt scoring using snapshotted marking rules."""
    try:
        result = submit_exam_attempt(db, current_user, attempt_id)
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return SubmitExamAttemptResponse(**result)


@router.get(
    "/{attempt_id}/result",
    response_model=ExamAttemptResultResponse,
    summary="Get calculated result, subject/topic analytics, and answer review",
)
def read_exam_attempt_result(
    attempt_id: uuid.UUID,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> ExamAttemptResultResponse | JSONResponse:
    """Return complete result breakdown and reviewed question snapshots."""
    try:
        result = get_exam_attempt_result(db, current_user, attempt_id)
    except ExamDomainError as exc:
        return _domain_error_response(exc)
    return ExamAttemptResultResponse(**result)
