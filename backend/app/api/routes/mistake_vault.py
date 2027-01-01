"""Authenticated FastAPI routes for the PreliPath Mistake Vault."""

import uuid

from fastapi import APIRouter, Depends, Header, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_active_user
from app.db.dependencies import get_db
from app.models.user import User
from app.schemas.mistake_vault import (
    MistakeVaultItemDetailResponse,
    MistakeVaultItemsResponse,
    MistakeVaultOverviewPublic,
    MistakeVaultReviewsResponse,
    MistakeVaultSubjectsResponse,
    SubmitMistakeVaultReviewRequest,
    SubmitMistakeVaultReviewResponse,
    UpdateMistakeVaultStatusRequest,
    UpdateMistakeVaultStatusResponse,
)
from app.services.learning import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    MistakeVaultDomainError,
    get_mistake_vault_item_detail,
    get_mistake_vault_overview,
    list_mistake_vault_items,
    list_mistake_vault_reviews,
    list_mistake_vault_subjects,
    submit_mistake_vault_review,
    update_mistake_vault_item_status,
)

router = APIRouter(prefix="/mistake-vault", tags=["Mistake Vault"])


def _domain_error_response(error: MistakeVaultDomainError) -> JSONResponse:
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
    response_model=MistakeVaultOverviewPublic,
    summary="Get statistics overview for the authenticated user's Mistake Vault",
)
def read_mistake_vault_overview(
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> MistakeVaultOverviewPublic:
    """Return active/mastered/archived counts and configured mastery threshold."""
    return MistakeVaultOverviewPublic(**get_mistake_vault_overview(db, current_user))


@router.get(
    "/subjects",
    response_model=MistakeVaultSubjectsResponse,
    summary="Get valid question-bank subjects and topics for Mistake Vault filters",
)
def read_mistake_vault_subjects(
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> MistakeVaultSubjectsResponse:
    """Return active subjects and nested topics with user mistake counts."""
    return MistakeVaultSubjectsResponse(
        subjects=list_mistake_vault_subjects(db, current_user)
    )


@router.get(
    "/items",
    response_model=MistakeVaultItemsResponse,
    summary="List paginated Mistake Vault items with search and filters",
)
def read_mistake_vault_items(
    status: str = Query(default="active"),
    q: str = Query(default="", max_length=120),
    subject_id: uuid.UUID | None = Query(default=None),
    topic_id: uuid.UUID | None = Query(default=None),
    sort: str = Query(default="recently_attempted"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> MistakeVaultItemsResponse | JSONResponse:
    """Return user's Mistake Vault items filtered by status, search, subject, and topic."""
    try:
        payload = list_mistake_vault_items(
            db,
            current_user,
            status=status,
            q=q,
            subject_id=subject_id,
            topic_id=topic_id,
            sort_by=sort,
            page=page,
            page_size=page_size,
        )
    except MistakeVaultDomainError as exc:
        return _domain_error_response(exc)
    return MistakeVaultItemsResponse(**payload)


@router.get(
    "/items/{item_id}",
    response_model=MistakeVaultItemDetailResponse,
    summary="Read one owned Mistake Vault item, initial paginated reviews, and optional queue neighbors",
)
def read_mistake_vault_item(
    item_id: uuid.UUID,
    include_queue: bool = Query(default=False),
    q: str = Query(default="", max_length=120),
    subject_id: uuid.UUID | None = Query(default=None),
    topic_id: uuid.UUID | None = Query(default=None),
    sort: str = Query(default="recently_attempted"),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> MistakeVaultItemDetailResponse | JSONResponse:
    """Return single-item retry view without leaking the correct answer."""
    try:
        payload = get_mistake_vault_item_detail(
            db,
            current_user,
            item_id,
            include_queue=include_queue,
            q=q,
            subject_id=subject_id,
            topic_id=topic_id,
            sort_by=sort,
        )
    except MistakeVaultDomainError as exc:
        return _domain_error_response(exc)
    return MistakeVaultItemDetailResponse(**payload)


@router.post(
    "/items/{item_id}/reviews",
    response_model=SubmitMistakeVaultReviewResponse,
    summary="Submit a deliberate retry or skip for an owned Mistake Vault item",
)
def create_mistake_vault_review(
    item_id: uuid.UUID,
    payload: SubmitMistakeVaultReviewRequest,
    x_idempotency_key: str | None = Header(default=None, alias="X-Idempotency-Key"),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> SubmitMistakeVaultReviewResponse | JSONResponse:
    """Evaluate retry against live question bank, save review, and update mastery."""
    try:
        result = submit_mistake_vault_review(
            db,
            current_user,
            item_id,
            selected_answer=payload.selected_answer,
            idempotency_key=payload.idempotency_key or x_idempotency_key,
        )
    except MistakeVaultDomainError as exc:
        return _domain_error_response(exc)
    return SubmitMistakeVaultReviewResponse(**result)


@router.get(
    "/items/{item_id}/reviews",
    response_model=MistakeVaultReviewsResponse,
    summary="Retrieve paginated retry history for an owned Mistake Vault item",
)
def read_mistake_vault_reviews(
    item_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=MAX_PAGE_SIZE, ge=1, le=50),
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> MistakeVaultReviewsResponse | JSONResponse:
    """Return newest-first MistakeVaultReview rows for one owned item."""
    try:
        result = list_mistake_vault_reviews(
            db,
            current_user,
            item_id,
            page=page,
            page_size=page_size,
        )
    except MistakeVaultDomainError as exc:
        return _domain_error_response(exc)
    return MistakeVaultReviewsResponse(**result)


@router.patch(
    "/items/{item_id}/status",
    response_model=UpdateMistakeVaultStatusResponse,
    summary="Archive or restore an owned Mistake Vault item",
)
def patch_mistake_vault_item_status(
    item_id: uuid.UUID,
    payload: UpdateMistakeVaultStatusRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> UpdateMistakeVaultStatusResponse | JSONResponse:
    """Archive an item or restore it to active revision without deleting history."""
    try:
        result = update_mistake_vault_item_status(
            db,
            current_user,
            item_id,
            target_status=payload.status,
        )
    except MistakeVaultDomainError as exc:
        return _domain_error_response(exc)
    return UpdateMistakeVaultStatusResponse(**result)
