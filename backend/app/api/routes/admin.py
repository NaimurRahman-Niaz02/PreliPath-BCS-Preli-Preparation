"""Role-protected administrative API endpoints under /api/v1/admin."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_admin
from app.db.dependencies import get_db
from app.models.user import User
from app.schemas.admin import (
    AdminEntitlementUpdateRequest,
    AdminExamCreateRequest,
    AdminExamPaperPrepareRequest,
    AdminExamPaperQuestionsRequest,
    AdminExamUpdateRequest,
    AdminOverviewResponse,
    AdminQuestionCreateRequest,
    AdminQuestionUpdateRequest,
    AdminSettingUpdateRequest,
    AdminSubjectCreateRequest,
    AdminSubjectUpdateRequest,
    AdminTopicCreateRequest,
    AdminTopicUpdateRequest,
    AdminUserRoleUpdateRequest,
    AdminUsersResponse,
    AdminUserStatusUpdateRequest,
)
from app.services.admin import (
    AdminDomainError,
    create_admin_exam,
    create_question,
    create_subject,
    create_topic,
    get_admin_exam_detail,
    get_admin_overview,
    get_admin_user_details,
    get_ai_usage_overview,
    get_question_bank_overview,
    get_question_detail,
    list_admin_exams,
    list_admin_plan_entitlements,
    list_admin_settings,
    list_admin_subscriptions,
    list_admin_transactions,
    list_admin_users,
    list_ai_interactions,
    list_audit_logs,
    list_import_batches,
    list_questions,
    list_subjects,
    list_topics,
    prepare_admin_exam_paper,
    revoke_admin_user_session,
    run_admin_csv_import,
    update_admin_entitlement,
    update_admin_exam,
    update_admin_exam_paper_questions,
    update_admin_setting,
    update_admin_user_role,
    update_admin_user_status,
    update_question,
    update_subject,
    update_topic,
)
from app.services.admin.overview_service import AdminOverviewPeriod
from app.services.admin.user_service import SortOrder, UserSortBy

router = APIRouter(prefix="/admin", tags=["Administration"])


def _admin_error_response(error: AdminDomainError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status_code,
        content={
            "status": error.code,
            "code": error.code,
            "message": error.message,
        },
    )


# ---------------------------------------------------------------------------
# Overview
# ---------------------------------------------------------------------------
@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    summary="Get complete platform KPIs, charts, and recent activity (admin only)",
)
def read_admin_overview(
    period: AdminOverviewPeriod = Query(default="30d"),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    return AdminOverviewResponse(**get_admin_overview(db, period=period))


# ---------------------------------------------------------------------------
# Users & Sessions
# ---------------------------------------------------------------------------
@router.get(
    "/users",
    response_model=AdminUsersResponse,
    summary="Search, filter, sort, and paginate registered users (admin only)",
)
def read_admin_users(
    q: str | None = Query(default=None, max_length=120),
    role: Literal["student", "admin"] | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    plan: Literal["FREE", "PRO"] | None = Query(default=None),
    is_verified: bool | None = Query(default=None),
    sort_by: UserSortBy = Query(default="created_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUsersResponse:
    payload = list_admin_users(
        db,
        q=q,
        role=role,
        is_active=is_active,
        plan=plan,
        is_verified=is_verified,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )
    return AdminUsersResponse(**payload)


@router.get(
    "/users/{user_id}",
    summary="Inspect single user profile, subscriptions, exams, vault, AI usage, and sessions",
)
def read_admin_user_details(
    user_id: uuid.UUID,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return get_admin_user_details(db, user_id=user_id)
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.patch(
    "/users/{user_id}/status",
    summary="Activate or deactivate a user account safely (admin only)",
)
def patch_admin_user_status(
    user_id: uuid.UUID,
    payload: AdminUserStatusUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_admin_user_status(
            db,
            actor=admin,
            target_user_id=user_id,
            is_active=payload.is_active,
            reason=payload.reason,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.patch(
    "/users/{user_id}/role",
    summary="Change a user's role between student and admin with safeguards",
)
def patch_admin_user_role(
    user_id: uuid.UUID,
    payload: AdminUserRoleUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_admin_user_role(
            db,
            actor=admin,
            target_user_id=user_id,
            role=payload.role,
            reason=payload.reason,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.post(
    "/users/{user_id}/sessions/{session_id}/revoke",
    summary="Revoke a specific active session of a user",
)
def post_revoke_admin_user_session(
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return revoke_admin_user_session(
            db,
            actor=admin,
            target_user_id=user_id,
            session_id=session_id,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


# ---------------------------------------------------------------------------
# Question Bank (Overview, Subjects, Topics, Questions, CSV Imports)
# ---------------------------------------------------------------------------
@router.get("/question-bank/overview")
def read_question_bank_overview(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return get_question_bank_overview(db)


@router.get("/question-bank/subjects")
def read_admin_subjects(
    q: str | None = Query(default=None, max_length=120),
    is_active: bool | None = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return {"items": list_subjects(db, q=q, is_active=is_active)}


@router.post("/question-bank/subjects", status_code=201)
def post_admin_subject(
    payload: AdminSubjectCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return create_subject(
            db,
            actor=admin,
            name=payload.name,
            name_bn=payload.name_bn,
            slug=payload.slug,
            display_order=payload.display_order,
            is_active=payload.is_active,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.patch("/question-bank/subjects/{subject_id}")
def patch_admin_subject(
    subject_id: uuid.UUID,
    payload: AdminSubjectUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_subject(
            db,
            actor=admin,
            subject_id=subject_id,
            name=payload.name,
            name_bn=payload.name_bn,
            slug=payload.slug,
            display_order=payload.display_order,
            is_active=payload.is_active,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.get("/question-bank/topics")
def read_admin_topics(
    subject_id: uuid.UUID | None = Query(default=None),
    q: str | None = Query(default=None, max_length=120),
    is_active: bool | None = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return {"items": list_topics(db, subject_id=subject_id, q=q, is_active=is_active)}


@router.post("/question-bank/topics", status_code=201)
def post_admin_topic(
    payload: AdminTopicCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return create_topic(
            db,
            actor=admin,
            subject_id=payload.subject_id,
            name=payload.name,
            name_bn=payload.name_bn,
            slug=payload.slug,
            is_active=payload.is_active,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.patch("/question-bank/topics/{topic_id}")
def patch_admin_topic(
    topic_id: uuid.UUID,
    payload: AdminTopicUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_topic(
            db,
            actor=admin,
            topic_id=topic_id,
            subject_id=payload.subject_id,
            name=payload.name,
            name_bn=payload.name_bn,
            slug=payload.slug,
            is_active=payload.is_active,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.get("/question-bank/questions")
def read_admin_questions(
    q: str | None = Query(default=None, max_length=150),
    subject_id: uuid.UUID | None = Query(default=None),
    topic_id: uuid.UUID | None = Query(default=None),
    exam_name: str | None = Query(default=None, max_length=120),
    exam_year: int | None = Query(default=None, ge=1970, le=2100),
    difficulty: str | None = Query(default=None, max_length=20),
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_questions(
        db,
        q=q,
        subject_id=subject_id,
        topic_id=topic_id,
        exam_name=exam_name,
        exam_year=exam_year,
        difficulty=difficulty,
        is_active=is_active,
        page=page,
        page_size=page_size,
    )


@router.post("/question-bank/questions", status_code=201)
def post_admin_question(
    payload: AdminQuestionCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return create_question(
            db,
            actor=admin,
            subject_id=payload.subject_id,
            topic_id=payload.topic_id,
            question_number=payload.question_number,
            question_text=payload.question_text,
            option_a=payload.option_a,
            option_b=payload.option_b,
            option_c=payload.option_c,
            option_d=payload.option_d,
            correct_option=payload.correct_option,
            explanation=payload.explanation,
            language=payload.language,
            difficulty=payload.difficulty,
            exam_name=payload.exam_name,
            exam_year=payload.exam_year,
            is_active=payload.is_active,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.get("/question-bank/questions/{question_id}")
def read_admin_question_detail(
    question_id: uuid.UUID,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return get_question_detail(db, question_id=question_id)
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.patch("/question-bank/questions/{question_id}")
def patch_admin_question(
    question_id: uuid.UUID,
    payload: AdminQuestionUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_question(
            db,
            actor=admin,
            question_id=question_id,
            payload=payload.model_dump(exclude_unset=True),
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.get("/question-bank/imports")
def read_admin_import_batches(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_import_batches(db, page=page, page_size=page_size)


@router.post("/question-bank/imports/preview")
async def post_admin_csv_import_preview(
    file: UploadFile = File(...),
    source_key: str = Form(default="admin_csv"),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    raw_bytes = await file.read()
    try:
        return run_admin_csv_import(
            db,
            actor=admin,
            filename=file.filename or "preview.csv",
            raw_bytes=raw_bytes,
            source_key=source_key,
            dry_run=True,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.post("/question-bank/imports", status_code=201)
async def post_admin_csv_import_commit(
    file: UploadFile = File(...),
    source_key: str = Form(default="admin_csv"),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    raw_bytes = await file.read()
    try:
        return run_admin_csv_import(
            db,
            actor=admin,
            filename=file.filename or "import.csv",
            raw_bytes=raw_bytes,
            source_key=source_key,
            dry_run=False,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


# ---------------------------------------------------------------------------
# Examination Management
# ---------------------------------------------------------------------------
@router.get("/exams")
def read_admin_exams(
    q: str | None = Query(default=None, max_length=120),
    mode_code: str | None = Query(default=None, max_length=40),
    status: str | None = Query(default=None, max_length=20),
    availability_type: str | None = Query(default=None, max_length=30),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_admin_exams(
        db,
        q=q,
        mode_code=mode_code,
        status=status,
        availability_type=availability_type,
        page=page,
        page_size=page_size,
    )


@router.post("/exams", status_code=201)
def post_admin_exam(
    payload: AdminExamCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return create_admin_exam(
            db,
            actor=admin,
            code=payload.code,
            slug=payload.slug,
            title=payload.title,
            title_bn=payload.title_bn,
            description=payload.description,
            mode_code=payload.mode_code,
            availability_type=payload.availability_type,
            question_count_override=payload.question_count_override,
            duration_seconds_override=payload.duration_seconds_override,
            scheduled_start_at=payload.scheduled_start_at,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.get("/exams/{exam_id}")
def read_admin_exam_detail(
    exam_id: uuid.UUID,
    occurrence_date: date | None = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return get_admin_exam_detail(
            db, exam_id=exam_id, occurrence_date=occurrence_date
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.patch("/exams/{exam_id}")
def patch_admin_exam(
    exam_id: uuid.UUID,
    payload: AdminExamUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_admin_exam(
            db,
            actor=admin,
            exam_id=exam_id,
            payload=payload.model_dump(exclude_unset=True),
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.post("/exams/{exam_id}/paper/prepare")
def post_admin_prepare_exam_paper(
    exam_id: uuid.UUID,
    payload: AdminExamPaperPrepareRequest | None = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return prepare_admin_exam_paper(
            db,
            actor=admin,
            exam_id=exam_id,
            occurrence_date=payload.occurrence_date if payload is not None else None,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


@router.put("/exams/{exam_id}/paper/questions")
def put_admin_exam_paper_questions(
    exam_id: uuid.UUID,
    payload: AdminExamPaperQuestionsRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_admin_exam_paper_questions(
            db,
            actor=admin,
            exam_id=exam_id,
            question_ids=payload.question_ids,
            occurrence_date=payload.occurrence_date,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


# ---------------------------------------------------------------------------
# Subscriptions, Simulated Transactions & Entitlements
# ---------------------------------------------------------------------------
@router.get("/subscriptions")
def read_admin_subscriptions(
    q: str | None = Query(default=None, max_length=120),
    plan_code: str | None = Query(default=None, max_length=20),
    status: str | None = Query(default=None, max_length=20),
    billing_cycle: str | None = Query(default=None, max_length=20),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_admin_subscriptions(
        db,
        q=q,
        plan_code=plan_code,
        status=status,
        billing_cycle=billing_cycle,
        page=page,
        page_size=page_size,
    )


@router.get("/transactions")
def read_admin_transactions(
    q: str | None = Query(default=None, max_length=120),
    plan_code: str | None = Query(default=None, max_length=20),
    payment_status: str | None = Query(default=None, max_length=20),
    billing_cycle: str | None = Query(default=None, max_length=20),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_admin_transactions(
        db,
        q=q,
        plan_code=plan_code,
        payment_status=payment_status,
        billing_cycle=billing_cycle,
        page=page,
        page_size=page_size,
    )


@router.get("/entitlements")
def read_admin_entitlements(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_admin_plan_entitlements(db)


@router.patch("/entitlements/{entitlement_id}")
def patch_admin_entitlement(
    entitlement_id: uuid.UUID,
    payload: AdminEntitlementUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_admin_entitlement(
            db,
            actor=admin,
            entitlement_id=entitlement_id,
            access_mode=payload.access_mode,
            limit_value=payload.limit_value,
            limit_period=payload.limit_period,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


# ---------------------------------------------------------------------------
# AI Usage Monitoring
# ---------------------------------------------------------------------------
@router.get("/ai-usage/overview")
def read_admin_ai_usage_overview(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    provider: str | None = Query(default=None, max_length=30),
    interaction_type: str | None = Query(default=None, max_length=40),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return get_ai_usage_overview(
        db,
        date_from=date_from,
        date_to=date_to,
        provider=provider,
        interaction_type=interaction_type,
    )


@router.get("/ai-usage/interactions")
def read_admin_ai_interactions(
    q: str | None = Query(default=None, max_length=120),
    provider: str | None = Query(default=None, max_length=30),
    model: str | None = Query(default=None, max_length=100),
    interaction_type: str | None = Query(default=None, max_length=40),
    status: str | None = Query(default=None, max_length=20),
    user_id: uuid.UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_ai_interactions(
        db,
        q=q,
        provider=provider,
        model=model,
        interaction_type=interaction_type,
        status=status,
        user_id=user_id,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )


# ---------------------------------------------------------------------------
# Platform Settings (Allowlisted Runtime Keys Only)
# ---------------------------------------------------------------------------
@router.get("/settings")
def read_admin_settings(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_admin_settings(db)


@router.patch("/settings/{setting_key}")
def patch_admin_setting(
    setting_key: str,
    payload: AdminSettingUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Any:
    try:
        return update_admin_setting(
            db,
            actor=admin,
            setting_key=setting_key,
            setting_value=payload.setting_value,
        )
    except AdminDomainError as exc:
        return _admin_error_response(exc)


# ---------------------------------------------------------------------------
# Immutable Audit Logs (Read-only, Append-only)
# ---------------------------------------------------------------------------
@router.get("/audit-logs")
def read_admin_audit_logs(
    actor_user_id: uuid.UUID | None = Query(default=None),
    action: str | None = Query(default=None, max_length=100),
    entity_type: str | None = Query(default=None, max_length=50),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_audit_logs(
        db,
        actor_user_id=actor_user_id,
        action=action,
        entity_type=entity_type,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )
