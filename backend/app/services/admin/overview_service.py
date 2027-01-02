"""Platform-wide PostgreSQL overview KPIs, time-bucketed trends, and recent feeds for admins."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Literal

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, joinedload

from app.db.base import DHAKA_TIMEZONE, dhaka_today
from app.models.administration import AdminAuditLog
from app.models.authentication import AuthSession, PendingRegistration
from app.models.examination import Exam, ExamAttempt
from app.models.learning import AIInteraction
from app.models.question_bank import Question, QuestionImportBatch, Subject, Topic
from app.models.subscription import PaymentTransaction, Subscription, SubscriptionPlan
from app.models.user import User
from app.services.admin.audit_service import sanitize_audit_details

AdminOverviewPeriod = Literal["7d", "30d", "90d", "all"]

_PERIOD_DAYS: dict[str, int | None] = {
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "all": None,
}

FINAL_EXAM_STATUSES: tuple[str, ...] = ("submitted", "auto_submitted")


def _resolve_period_start_utc(
    period: AdminOverviewPeriod,
    *,
    today_dhaka: date,
) -> tuple[datetime | None, date | None]:
    days = _PERIOD_DAYS.get(period, 30)
    if days is None:
        return None, None
    start_dhaka = today_dhaka - timedelta(days=days - 1)
    start_utc = datetime.combine(start_dhaka, time.min, tzinfo=DHAKA_TIMEZONE).astimezone(
        timezone.utc
    )
    return start_utc, start_dhaka


def _daily_dhaka_counts(
    db: Session,
    column: Any,
    *,
    start_utc: datetime | None,
    start_dhaka: date | None,
    today_dhaka: date,
) -> list[dict[str, Any]]:
    dhaka_day_expr = func.date(func.timezone("Asia/Dhaka", column))
    stmt = select(dhaka_day_expr.label("day"), func.count().label("cnt"))
    if start_utc is not None:
        stmt = stmt.where(column >= start_utc)
    stmt = stmt.group_by(dhaka_day_expr).order_by(dhaka_day_expr.asc())

    rows = db.execute(stmt).all()
    counts_by_day: dict[str, int] = {}
    for row in rows:
        if row.day is not None:
            counts_by_day[row.day.isoformat()] = int(row.cnt or 0)

    if start_dhaka is not None:
        series: list[dict[str, Any]] = []
        cursor = start_dhaka
        while cursor <= today_dhaka:
            key = cursor.isoformat()
            series.append({"date": key, "count": counts_by_day.get(key, 0)})
            cursor += timedelta(days=1)
        return series

    return [{"date": day_key, "count": count} for day_key, count in sorted(counts_by_day.items())]


def get_admin_overview(
    db: Session,
    *,
    period: AdminOverviewPeriod = "30d",
) -> dict[str, Any]:
    """Compute real PostgreSQL overview metrics, Dhaka-bucketed charts, and recent activity."""
    now_utc = datetime.now(timezone.utc)
    today_dhaka = dhaka_today()
    start_utc, start_dhaka = _resolve_period_start_utc(period, today_dhaka=today_dhaka)

    # 1. Users & sessions
    user_row = db.execute(
        select(
            func.count(User.id).label("total"),
            func.count(case((User.is_active.is_(True), User.id))).label("active"),
            func.count(case((User.role == "student", User.id))).label("students"),
            func.count(case((User.role == "admin", User.id))).label("admins"),
        )
    ).one()

    new_users_stmt = select(func.count(User.id))
    if start_utc is not None:
        new_users_stmt = new_users_stmt.where(User.created_at >= start_utc)
    new_registrations_count = int(db.scalar(new_users_stmt) or 0)

    pending_registrations_count = int(
        db.scalar(
            select(func.count(PendingRegistration.id)).where(
                PendingRegistration.expires_at > now_utc
            )
        )
        or 0
    )
    active_sessions_count = int(
        db.scalar(
            select(func.count(AuthSession.id)).where(
                AuthSession.revoked_at.is_(None),
                AuthSession.expires_at > now_utc,
            )
        )
        or 0
    )

    # 2. Subscriptions & simulated transactions
    active_pro_user_ids = (
        select(Subscription.user_id)
        .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
        .where(
            SubscriptionPlan.code == "PRO",
            Subscription.status == "active",
            Subscription.starts_at <= now_utc,
            (Subscription.expires_at.is_(None) | (Subscription.expires_at > now_utc)),
        )
        .distinct()
    )
    active_pro_subscribers = int(
        db.scalar(select(func.count()).select_from(active_pro_user_ids.subquery())) or 0
    )
    free_users_count = max(0, int(user_row.total or 0) - active_pro_subscribers)
    expired_subscriptions = int(
        db.scalar(
            select(func.count(Subscription.id)).where(Subscription.status == "expired")
        )
        or 0
    )

    tx_stmt = select(
        func.count(case((PaymentTransaction.status == "pending", PaymentTransaction.id))).label(
            "pending"
        ),
        func.count(case((PaymentTransaction.status == "successful", PaymentTransaction.id))).label(
            "successful"
        ),
        func.count(case((PaymentTransaction.status == "failed", PaymentTransaction.id))).label(
            "failed"
        ),
    )
    if start_utc is not None:
        tx_stmt = tx_stmt.where(PaymentTransaction.created_at >= start_utc)
    tx_row = db.execute(tx_stmt).one()

    # 3. Question bank
    q_row = db.execute(
        select(
            func.count(case((Question.is_active.is_(True), Question.id))).label("active"),
            func.count(case((Question.is_active.is_(False), Question.id))).label("inactive"),
        )
    ).one()
    total_subjects = int(db.scalar(select(func.count(Subject.id))) or 0)
    total_topics = int(db.scalar(select(func.count(Topic.id))) or 0)
    import_batches_count = int(db.scalar(select(func.count(QuestionImportBatch.id))) or 0)

    # 4. Examinations
    exam_row = db.execute(
        select(
            func.count(Exam.id).label("total"),
            func.count(case((Exam.status == "published", Exam.id))).label("published"),
            func.count(case((Exam.status == "draft", Exam.id))).label("draft"),
            func.count(case((Exam.status.in_(("cancelled", "archived")), Exam.id))).label(
                "archived_or_cancelled"
            ),
        )
    ).one()

    att_stmt = select(
        func.count(ExamAttempt.id).label("total"),
        func.count(case((ExamAttempt.status.in_(FINAL_EXAM_STATUSES), ExamAttempt.id))).label(
            "completed"
        ),
    )
    if start_utc is not None:
        att_stmt = att_stmt.where(ExamAttempt.started_at >= start_utc)
    att_row = db.execute(att_stmt).one()

    # 5. AI Usage & Tokens
    ai_stmt = select(
        func.count(AIInteraction.id).label("total"),
        func.count(case((AIInteraction.status == "completed", AIInteraction.id))).label(
            "completed"
        ),
        func.count(case((AIInteraction.status == "failed", AIInteraction.id))).label("failed"),
        func.count(case((AIInteraction.provider == "gemini", AIInteraction.id))).label("gemini"),
        func.count(case((AIInteraction.provider == "mock", AIInteraction.id))).label("mock"),
    )
    if start_utc is not None:
        ai_stmt = ai_stmt.where(AIInteraction.created_at >= start_utc)
    ai_row = db.execute(ai_stmt).one()

    token_stmt = select(AIInteraction.request_metadata).where(
        AIInteraction.status == "completed"
    )
    if start_utc is not None:
        token_stmt = token_stmt.where(AIInteraction.created_at >= start_utc)
    total_tokens_consumed = 0
    for meta in db.scalars(token_stmt).all():
        if isinstance(meta, dict):
            raw_tok = meta.get("total_tokens")
            if isinstance(raw_tok, (int, float)) and raw_tok > 0:
                total_tokens_consumed += int(raw_tok)

    # 6. Charts (real aggregate queries)
    registration_trend = _daily_dhaka_counts(
        db,
        User.created_at,
        start_utc=start_utc,
        start_dhaka=start_dhaka,
        today_dhaka=today_dhaka,
    )
    exam_attempt_trend = _daily_dhaka_counts(
        db,
        ExamAttempt.started_at,
        start_utc=start_utc,
        start_dhaka=start_dhaka,
        today_dhaka=today_dhaka,
    )
    ai_request_trend = _daily_dhaka_counts(
        db,
        AIInteraction.created_at,
        start_utc=start_utc,
        start_dhaka=start_dhaka,
        today_dhaka=today_dhaka,
    )

    subject_dist_rows = db.execute(
        select(
            Subject.id,
            Subject.name,
            Subject.name_bn,
            func.count(case((Question.is_active.is_(True), Question.id))).label(
                "active_questions"
            ),
            func.count(Question.id).label("total_questions"),
        )
        .outerjoin(Question, Question.subject_id == Subject.id)
        .group_by(Subject.id, Subject.name, Subject.name_bn, Subject.display_order)
        .order_by(Subject.display_order.asc(), Subject.name.asc())
    ).all()

    subject_distribution = [
        {
            "subject_id": row.id,
            "name": row.name_bn or row.name,
            "active_questions": int(row.active_questions or 0),
            "total_questions": int(row.total_questions or 0),
        }
        for row in subject_dist_rows
    ]

    subscription_distribution = [
        {"label": "Free", "count": free_users_count},
        {"label": "Pro (Active)", "count": active_pro_subscribers},
    ]

    # 7. Recent activity lists
    recent_users = [
        {
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "role": u.role,
            "is_active": u.is_active,
            "created_at": u.created_at,
        }
        for u in db.scalars(select(User).order_by(User.created_at.desc()).limit(5)).all()
    ]

    recent_attempts_rows = db.scalars(
        select(ExamAttempt)
        .options(joinedload(ExamAttempt.user))
        .order_by(ExamAttempt.started_at.desc())
        .limit(5)
    ).all()
    recent_attempts = [
        {
            "id": a.id,
            "user_id": a.user_id,
            "user_name": a.user.full_name if a.user is not None else "Unknown",
            "mode_name": a.mode_name_snapshot,
            "status": a.status,
            "total_score": float(a.total_score) if a.total_score is not None else None,
            "started_at": a.started_at,
        }
        for a in recent_attempts_rows
    ]

    recent_tx_rows = db.scalars(
        select(PaymentTransaction)
        .options(joinedload(PaymentTransaction.user))
        .order_by(PaymentTransaction.created_at.desc())
        .limit(5)
    ).all()
    recent_transactions = [
        {
            "id": tx.id,
            "user_id": tx.user_id,
            "user_name": tx.user.full_name if tx.user is not None else "Unknown",
            "transaction_reference": tx.transaction_reference,
            "plan_code": tx.plan_code,
            "amount": float(tx.amount),
            "currency": tx.currency,
            "payment_method": tx.payment_method,
            "is_simulated": tx.payment_method == "simulation",
            "status": tx.status,
            "created_at": tx.created_at,
        }
        for tx in recent_tx_rows
    ]

    recent_ai_rows = db.scalars(
        select(AIInteraction)
        .options(joinedload(AIInteraction.user))
        .order_by(AIInteraction.created_at.desc())
        .limit(5)
    ).all()
    recent_ai_interactions = [
        {
            "id": row.id,
            "user_id": row.user_id,
            "user_name": row.user.full_name if row.user is not None else "Unknown",
            "interaction_type": row.interaction_type,
            "provider": row.provider,
            "model": row.model,
            "status": row.status,
            "created_at": row.created_at,
        }
        for row in recent_ai_rows
    ]

    recent_audit_rows = db.scalars(
        select(AdminAuditLog)
        .options(joinedload(AdminAuditLog.actor))
        .order_by(AdminAuditLog.created_at.desc())
        .limit(5)
    ).all()
    recent_audit_logs = [
        {
            "id": row.id,
            "action": row.action,
            "entity_type": row.entity_type,
            "entity_id": row.entity_id,
            "actor_user_id": row.actor_user_id,
            "actor_name": row.actor.full_name if row.actor is not None else None,
            "actor_email": row.actor.email if row.actor is not None else None,
            "details": sanitize_audit_details(row.details),
            "created_at": row.created_at,
        }
        for row in recent_audit_rows
    ]

    return {
        "period": period,
        "timezone": "Asia/Dhaka",
        "generated_at": now_utc,
        # Preserved legacy flat overview keys for backward compatibility
        "total_users": int(user_row.total or 0),
        "active_users": int(user_row.active or 0),
        "student_count": int(user_row.students or 0),
        "admin_count": int(user_row.admins or 0),
        "pending_registrations_count": pending_registrations_count,
        "active_sessions_count": active_sessions_count,
        "total_subjects": total_subjects,
        "total_topics": total_topics,
        "total_questions": int(q_row.active or 0),
        # Detailed grouped KPI sections
        "user_stats": {
            "total_users": int(user_row.total or 0),
            "student_count": int(user_row.students or 0),
            "admin_count": int(user_row.admins or 0),
            "active_accounts": int(user_row.active or 0),
            "new_registrations": new_registrations_count,
            "active_sessions": active_sessions_count,
            "pending_registrations": pending_registrations_count,
        },
        "subscription_stats": {
            "free_users": free_users_count,
            "active_pro_subscribers": active_pro_subscribers,
            "expired_subscriptions": expired_subscriptions,
            "pending_transactions": int(tx_row.pending or 0),
            "successful_transactions": int(tx_row.successful or 0),
            "failed_transactions": int(tx_row.failed or 0),
            "payments_are_simulated": True,
        },
        "question_bank_stats": {
            "active_questions": int(q_row.active or 0),
            "inactive_questions": int(q_row.inactive or 0),
            "total_subjects": total_subjects,
            "total_topics": total_topics,
            "import_batches": import_batches_count,
        },
        "exam_stats": {
            "total_exams": int(exam_row.total or 0),
            "published_exams": int(exam_row.published or 0),
            "draft_exams": int(exam_row.draft or 0),
            "archived_or_cancelled_exams": int(exam_row.archived_or_cancelled or 0),
            "total_attempts": int(att_row.total or 0),
            "completed_attempts": int(att_row.completed or 0),
        },
        "ai_stats": {
            "total_requests": int(ai_row.total or 0),
            "completed_requests": int(ai_row.completed or 0),
            "failed_requests": int(ai_row.failed or 0),
            "gemini_requests": int(ai_row.gemini or 0),
            "mock_requests": int(ai_row.mock or 0),
            "total_tokens": total_tokens_consumed,
        },
        "charts": {
            "registration_trend": registration_trend,
            "subscription_distribution": subscription_distribution,
            "exam_attempt_trend": exam_attempt_trend,
            "ai_request_trend": ai_request_trend,
            "question_bank_by_subject": subject_distribution,
        },
        "recent_activity": {
            "recent_users": recent_users,
            "recent_exam_attempts": recent_attempts,
            "recent_transactions": recent_transactions,
            "recent_ai_interactions": recent_ai_interactions,
            "recent_audit_logs": recent_audit_logs,
        },
    }
