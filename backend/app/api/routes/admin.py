"""Role-protected administrative API endpoints (requires role='admin')."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.dependencies.auth import require_admin
from app.db.dependencies import get_db
from app.models.authentication import AuthSession, PendingRegistration
from app.models.question_bank import Question, Subject, Topic
from app.models.user import User
from app.schemas.admin import AdminOverviewResponse, AdminUsersResponse
from app.schemas.auth import UserPublic

router = APIRouter(prefix="/admin", tags=["Administration"])


@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    summary="Get platform summary counts (admin only)",
)
def read_admin_overview(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    """Return high-level user, session, and question bank metrics for admins."""
    now = datetime.now(timezone.utc)

    total_users = db.scalar(select(func.count(User.id))) or 0
    active_users = db.scalar(
        select(func.count(User.id)).where(User.is_active.is_(True))
    ) or 0
    student_count = db.scalar(
        select(func.count(User.id)).where(User.role == "student")
    ) or 0
    admin_count = db.scalar(
        select(func.count(User.id)).where(User.role == "admin")
    ) or 0
    pending_registrations_count = db.scalar(
        select(func.count(PendingRegistration.id)).where(
            PendingRegistration.expires_at > now
        )
    ) or 0
    active_sessions_count = db.scalar(
        select(func.count(AuthSession.id)).where(
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > now,
        )
    ) or 0
    total_subjects = db.scalar(select(func.count(Subject.id))) or 0
    total_topics = db.scalar(select(func.count(Topic.id))) or 0
    total_questions = db.scalar(
        select(func.count(Question.id)).where(Question.is_active.is_(True))
    ) or 0

    return AdminOverviewResponse(
        total_users=int(total_users),
        active_users=int(active_users),
        student_count=int(student_count),
        admin_count=int(admin_count),
        pending_registrations_count=int(pending_registrations_count),
        active_sessions_count=int(active_sessions_count),
        total_subjects=int(total_subjects),
        total_topics=int(total_topics),
        total_questions=int(total_questions),
    )


@router.get(
    "/users",
    response_model=AdminUsersResponse,
    summary="List recent registered users (admin only)",
)
def read_admin_users(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUsersResponse:
    """Return safe public user summaries ordered by creation time."""
    rows = db.scalars(
        select(User)
        .options(selectinload(User.auth_accounts))
        .order_by(User.created_at.desc())
        .limit(50)
    ).all()
    return AdminUsersResponse(
        users=[UserPublic.model_validate(row) for row in rows]
    )
