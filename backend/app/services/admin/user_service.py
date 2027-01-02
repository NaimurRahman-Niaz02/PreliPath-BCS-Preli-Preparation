"""Administrator user management, safe detail inspection, session revocation, and role controls."""

from __future__ import annotations

from datetime import datetime, timezone
import math
from typing import Any, Literal
import uuid

from sqlalchemy import exists, func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from app.models.authentication import AuthRefreshToken, AuthSession
from app.models.examination import ExamAttempt
from app.models.learning import AIInteraction, MistakeVaultItem
from app.models.subscription import Subscription, SubscriptionPlan
from app.models.user import User
from app.schemas.auth import UserPublic
from app.services.admin.audit_service import AdminDomainError, record_admin_audit

UserSortBy = Literal["created_at", "last_login_at"]
SortOrder = Literal["asc", "desc"]


def _active_pro_exists_expr(now_utc: datetime):
    return exists(
        select(Subscription.id)
        .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
        .where(
            Subscription.user_id == User.id,
            SubscriptionPlan.code == "PRO",
            Subscription.status == "active",
            Subscription.starts_at <= now_utc,
            (Subscription.expires_at.is_(None) | (Subscription.expires_at > now_utc)),
        )
    )


def _serialize_admin_user_row(
    user: User,
    *,
    effective_plan: str,
) -> dict[str, Any]:
    public_data = UserPublic.model_validate(user).model_dump()
    public_data["effective_plan"] = effective_plan
    public_data["is_verified"] = user.email_verified_at is not None
    public_data["last_login_at"] = user.last_login_at
    return public_data


def _resolve_bulk_user_plans(
    db: Session,
    user_ids: list[uuid.UUID],
    now_utc: datetime,
) -> set[uuid.UUID]:
    if not user_ids:
        return set()
    rows = db.scalars(
        select(Subscription.user_id)
        .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
        .where(
            Subscription.user_id.in_(user_ids),
            SubscriptionPlan.code == "PRO",
            Subscription.status == "active",
            Subscription.starts_at <= now_utc,
            (Subscription.expires_at.is_(None) | (Subscription.expires_at > now_utc)),
        )
        .distinct()
    ).all()
    return set(rows)


def list_admin_users(
    db: Session,
    *,
    q: str | None = None,
    role: Literal["student", "admin"] | None = None,
    is_active: bool | None = None,
    plan: Literal["FREE", "PRO"] | None = None,
    is_verified: bool | None = None,
    sort_by: UserSortBy = "created_at",
    sort_order: SortOrder = "desc",
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """Return server-filtered, sorted, paginated safe user records."""
    now_utc = datetime.now(timezone.utc)
    stmt = select(User).options(selectinload(User.auth_accounts))
    count_stmt = select(func.count(User.id))

    conditions = []
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            or_(
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
            )
        )
    if role is not None:
        conditions.append(User.role == role)
    if is_active is not None:
        conditions.append(User.is_active.is_(is_active))
    if is_verified is True:
        conditions.append(User.email_verified_at.is_not(None))
    elif is_verified is False:
        conditions.append(User.email_verified_at.is_(None))
    if plan == "PRO":
        conditions.append(_active_pro_exists_expr(now_utc))
    elif plan == "FREE":
        conditions.append(~_active_pro_exists_expr(now_utc))

    for cond in conditions:
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total_items = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    offset = (page - 1) * page_size

    sort_col = User.last_login_at if sort_by == "last_login_at" else User.created_at
    order_expr = sort_col.asc().nullslast() if sort_order == "asc" else sort_col.desc().nullslast()

    rows = list(
        db.scalars(
            stmt.order_by(order_expr, User.created_at.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )

    pro_ids = _resolve_bulk_user_plans(db, [u.id for u in rows], now_utc)
    serialized = [
        _serialize_admin_user_row(
            u, effective_plan="PRO" if u.id in pro_ids else "FREE"
        )
        for u in rows
    ]

    return {
        "users": serialized,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
    }


def get_admin_user_details(db: Session, *, user_id: uuid.UUID) -> dict[str, Any]:
    """Build detailed safe inspection view for a single student or admin user."""
    now_utc = datetime.now(timezone.utc)
    user = db.scalar(
        select(User)
        .options(selectinload(User.auth_accounts))
        .where(User.id == user_id)
    )
    if user is None:
        raise AdminDomainError(
            "ব্যবহারকারী পাওয়া যায়নি।",
            code="user_not_found",
            status_code=404,
        )

    subscriptions = list(
        db.scalars(
            select(Subscription)
            .where(Subscription.user_id == user.id)
            .order_by(Subscription.created_at.desc())
            .limit(20)
        ).all()
    )
    current_sub = next(
        (
            sub
            for sub in subscriptions
            if sub.plan_code_snapshot == "PRO"
            and sub.status == "active"
            and sub.starts_at <= now_utc
            and (sub.expires_at is None or sub.expires_at > now_utc)
        ),
        None,
    )
    effective_plan = "PRO" if current_sub is not None else "FREE"

    attempts = list(
        db.scalars(
            select(ExamAttempt)
            .where(ExamAttempt.user_id == user.id)
            .order_by(ExamAttempt.started_at.desc())
            .limit(10)
        ).all()
    )
    total_attempts = int(
        db.scalar(select(func.count(ExamAttempt.id)).where(ExamAttempt.user_id == user.id))
        or 0
    )
    completed_attempts = int(
        db.scalar(
            select(func.count(ExamAttempt.id)).where(
                ExamAttempt.user_id == user.id,
                ExamAttempt.status.in_(("submitted", "auto_submitted")),
            )
        )
        or 0
    )

    mv_rows = db.execute(
        select(MistakeVaultItem.status, func.count(MistakeVaultItem.id))
        .where(MistakeVaultItem.user_id == user.id)
        .group_by(MistakeVaultItem.status)
    ).all()
    mv_counts = {status_val: int(cnt) for status_val, cnt in mv_rows}

    ai_rows = db.execute(
        select(AIInteraction.status, func.count(AIInteraction.id))
        .where(AIInteraction.user_id == user.id)
        .group_by(AIInteraction.status)
    ).all()
    ai_counts = {status_val: int(cnt) for status_val, cnt in ai_rows}

    sessions = list(
        db.scalars(
            select(AuthSession)
            .where(
                AuthSession.user_id == user.id,
                AuthSession.revoked_at.is_(None),
                AuthSession.expires_at > now_utc,
            )
            .order_by(AuthSession.created_at.desc())
        ).all()
    )

    return {
        "user": _serialize_admin_user_row(user, effective_plan=effective_plan),
        "current_subscription": (
            {
                "id": current_sub.id,
                "plan_code": current_sub.plan_code_snapshot,
                "plan_name": current_sub.plan_name_snapshot,
                "status": current_sub.status,
                "billing_cycle": current_sub.billing_cycle,
                "amount_paid": float(current_sub.amount_paid),
                "currency": current_sub.currency,
                "starts_at": current_sub.starts_at,
                "expires_at": current_sub.expires_at,
                "cancel_at_period_end": current_sub.cancel_at_period_end,
                "created_at": current_sub.created_at,
            }
            if current_sub is not None
            else None
        ),
        "subscription_history": [
            {
                "id": sub.id,
                "plan_code": sub.plan_code_snapshot,
                "plan_name": sub.plan_name_snapshot,
                "status": sub.status,
                "billing_cycle": sub.billing_cycle,
                "amount_paid": float(sub.amount_paid),
                "currency": sub.currency,
                "starts_at": sub.starts_at,
                "expires_at": sub.expires_at,
                "cancel_at_period_end": sub.cancel_at_period_end,
                "created_at": sub.created_at,
            }
            for sub in subscriptions
        ],
        "exam_summary": {
            "total_attempts": total_attempts,
            "completed_attempts": completed_attempts,
            "recent_attempts": [
                {
                    "id": a.id,
                    "mode_name": a.mode_name_snapshot,
                    "status": a.status,
                    "total_score": float(a.total_score) if a.total_score is not None else None,
                    "percentage": float(a.percentage) if a.percentage is not None else None,
                    "started_at": a.started_at,
                    "submitted_at": a.submitted_at,
                }
                for a in attempts
            ],
        },
        "mistake_vault_summary": {
            "active": mv_counts.get("active", 0),
            "mastered": mv_counts.get("mastered", 0),
            "archived": mv_counts.get("archived", 0),
            "total": sum(mv_counts.values()),
        },
        "ai_usage_summary": {
            "completed": ai_counts.get("completed", 0),
            "failed": ai_counts.get("failed", 0),
            "pending": ai_counts.get("pending", 0),
            "total": sum(ai_counts.values()),
        },
        "active_sessions": [
            {
                "id": s.id,
                "device_info": s.device_info,
                "ip_address": str(s.ip_address) if s.ip_address is not None else None,
                "created_at": s.created_at,
                "last_used_at": s.last_used_at,
                "expires_at": s.expires_at,
            }
            for s in sessions
        ],
    }


def _count_other_active_admins(db: Session, *, exclude_user_id: uuid.UUID) -> int:
    return int(
        db.scalar(
            select(func.count(User.id)).where(
                User.role == "admin",
                User.is_active.is_(True),
                User.id != exclude_user_id,
            )
        )
        or 0
    )


def _revoke_user_sessions(
    db: Session,
    *,
    user_id: uuid.UUID,
    session_id: uuid.UUID | None = None,
    now_utc: datetime,
) -> int:
    sess_stmt = select(AuthSession.id).where(
        AuthSession.user_id == user_id,
        AuthSession.revoked_at.is_(None),
    )
    if session_id is not None:
        sess_stmt = sess_stmt.where(AuthSession.id == session_id)
    target_session_ids = list(db.scalars(sess_stmt).all())
    if not target_session_ids:
        return 0

    db.execute(
        update(AuthSession)
        .where(AuthSession.id.in_(target_session_ids))
        .values(revoked_at=now_utc)
    )
    db.execute(
        update(AuthRefreshToken)
        .where(
            AuthRefreshToken.session_id.in_(target_session_ids),
            AuthRefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now_utc)
    )
    return len(target_session_ids)


def update_admin_user_status(
    db: Session,
    *,
    actor: User,
    target_user_id: uuid.UUID,
    is_active: bool,
    reason: str | None = None,
) -> dict[str, Any]:
    """Activate or deactivate a user account cleanly with self/last-admin safeguards."""
    target = db.get(User, target_user_id)
    if target is None:
        raise AdminDomainError(
            "ব্যবহারকারী পাওয়া যায়নি।",
            code="user_not_found",
            status_code=404,
        )

    if not is_active:
        if target.id == actor.id:
            raise AdminDomainError(
                "নিজের অ্যাডমিন অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না।",
                code="self_deactivation_forbidden",
                status_code=400,
            )
        if target.role == "admin" and _count_other_active_admins(db, exclude_user_id=target.id) == 0:
            raise AdminDomainError(
                "সর্বশেষ সক্রিয় অ্যাডমিন অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না।",
                code="last_admin_lockout_forbidden",
                status_code=400,
            )

    prev_status = bool(target.is_active)
    target.is_active = is_active
    now_utc = datetime.now(timezone.utc)
    revoked_sessions = 0
    if not is_active:
        revoked_sessions = _revoke_user_sessions(db, user_id=target.id, now_utc=now_utc)

    record_admin_audit(
        db,
        actor=actor,
        action="user_activated" if is_active else "user_deactivated",
        entity_type="user",
        entity_id=target.id,
        details={
            "previous_is_active": prev_status,
            "new_is_active": is_active,
            "revoked_sessions_count": revoked_sessions,
            "reason": reason.strip()[:200] if reason else None,
        },
    )
    db.commit()
    return get_admin_user_details(db, user_id=target.id)


def update_admin_user_role(
    db: Session,
    *,
    actor: User,
    target_user_id: uuid.UUID,
    role: Literal["student", "admin"],
    reason: str | None = None,
) -> dict[str, Any]:
    """Promote or demote between student and admin with self-demotion and last-admin guards."""
    target = db.get(User, target_user_id)
    if target is None:
        raise AdminDomainError(
            "ব্যবহারকারী পাওয়া যায়নি।",
            code="user_not_found",
            status_code=404,
        )

    if role not in {"student", "admin"}:
        raise AdminDomainError(
            "অবৈধ রোল নির্বাচন করা হয়েছে।",
            code="invalid_role",
            status_code=422,
        )

    if target.id == actor.id and role != "admin":
        raise AdminDomainError(
            "নিজের অ্যাডমিন রোল অপসারণ করা যাবে না।",
            code="self_demotion_forbidden",
            status_code=400,
        )

    if (
        target.role == "admin"
        and role == "student"
        and target.is_active
        and _count_other_active_admins(db, exclude_user_id=target.id) == 0
    ):
        raise AdminDomainError(
            "সর্বশেষ সক্রিয় অ্যাডমিনের রোল পরিবর্তন করা যাবে না।",
            code="last_admin_lockout_forbidden",
            status_code=400,
        )

    previous_role = target.role
    target.role = role

    record_admin_audit(
        db,
        actor=actor,
        action="user_role_updated",
        entity_type="user",
        entity_id=target.id,
        details={
            "previous_role": previous_role,
            "new_role": role,
            "reason": reason.strip()[:200] if reason else None,
        },
    )
    db.commit()
    return get_admin_user_details(db, user_id=target.id)


def revoke_admin_user_session(
    db: Session,
    *,
    actor: User,
    target_user_id: uuid.UUID,
    session_id: uuid.UUID,
) -> dict[str, Any]:
    """Revoke a specific active session belonging to target_user_id."""
    target = db.get(User, target_user_id)
    if target is None:
        raise AdminDomainError(
            "ব্যবহারকারী পাওয়া যায়নি।",
            code="user_not_found",
            status_code=404,
        )

    session_obj = db.scalar(
        select(AuthSession).where(
            AuthSession.id == session_id,
            AuthSession.user_id == target_user_id,
        )
    )
    if session_obj is None:
        raise AdminDomainError(
            "সেশনটি পাওয়া যায়নি।",
            code="session_not_found",
            status_code=404,
        )

    now_utc = datetime.now(timezone.utc)
    revoked_count = _revoke_user_sessions(
        db, user_id=target_user_id, session_id=session_id, now_utc=now_utc
    )

    record_admin_audit(
        db,
        actor=actor,
        action="user_session_revoked",
        entity_type="auth_session",
        entity_id=session_id,
        details={
            "target_user_id": str(target_user_id),
            "revoked_count": revoked_count,
        },
    )
    db.commit()
    return get_admin_user_details(db, user_id=target_user_id)
