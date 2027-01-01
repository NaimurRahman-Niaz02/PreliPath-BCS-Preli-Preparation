"""Centralized subscription entitlement evaluation and usage recording for exams."""

from dataclasses import dataclass
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.base import dhaka_today
from app.models.examination import ExamMode
from app.models.subscription import PlanEntitlement, SubscriptionPlan, UserDailyUsage
from app.services.exams.exam_schedule import ExamDomainError
from app.services.subscription import get_user_subscription_status

ENTITLEMENT_TO_USAGE_FIELD: dict[str, str] = {
    "quick_commute_run": "quick_run_attempts",
    "full_mock_exam": "full_mock_attempts",
}


@dataclass(frozen=True)
class ExamAccessDecision:
    """Resolved subscription policy verdict for an exam mode."""

    allowed: bool
    access_mode: str
    feature_code: str
    effective_plan: str
    limit_value: int | None
    used_value: int
    usage_field: str | None


def _get_or_create_daily_usage(db: Session, user_id: uuid.UUID) -> UserDailyUsage:
    today_dhaka = dhaka_today()
    row = db.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == user_id,
            UserDailyUsage.usage_date == today_dhaka,
        )
    )
    if row is not None:
        return row
    row = UserDailyUsage(user_id=user_id, usage_date=today_dhaka)
    db.add(row)
    db.flush()
    return row


def evaluate_exam_access(
    db: Session,
    user_id: uuid.UUID,
    exam_mode: ExamMode,
) -> ExamAccessDecision:
    """Evaluate PlanEntitlement rules for the user's effective plan and mode."""
    sub_status = get_user_subscription_status(db, user_id)
    plan_code = "PRO" if sub_status.is_pro else "FREE"
    feature_code = exam_mode.entitlement_code

    entitlement = db.scalar(
        select(PlanEntitlement)
        .join(SubscriptionPlan, SubscriptionPlan.id == PlanEntitlement.plan_id)
        .where(
            SubscriptionPlan.code == plan_code,
            PlanEntitlement.feature_code == feature_code,
        )
    )

    access_mode = entitlement.access_mode if entitlement is not None else "unconfigured"
    limit_value = entitlement.limit_value if entitlement is not None else None
    limit_period = entitlement.limit_period if entitlement is not None else "none"
    usage_field = ENTITLEMENT_TO_USAGE_FIELD.get(feature_code)

    used_value = 0
    if usage_field is not None:
        usage_row = db.scalar(
            select(UserDailyUsage).where(
                UserDailyUsage.user_id == user_id,
                UserDailyUsage.usage_date == dhaka_today(),
            )
        )
        if usage_row is not None:
            used_value = int(getattr(usage_row, usage_field, 0) or 0)

    if access_mode == "disabled":
        raise ExamDomainError(
            "আপনার বর্তমান সাবস্ক্রিপশন প্ল্যানে এই পরীক্ষাটি অনুমোদিত নয়।",
            code="entitlement_disabled",
            status_code=403,
        )

    if (
        access_mode == "limited"
        and limit_value is not None
        and limit_period == "day"
        and used_value >= limit_value
    ):
        raise ExamDomainError(
            f"আজকের সর্বোচ্চ {limit_value}টি পরীক্ষার সীমা পূর্ণ হয়েছে।",
            code="entitlement_limit_reached",
            status_code=403,
        )

    return ExamAccessDecision(
        allowed=True,
        access_mode=access_mode,
        feature_code=feature_code,
        effective_plan=sub_status.effective_plan,
        limit_value=limit_value,
        used_value=used_value,
        usage_field=usage_field,
    )


def record_exam_attempt_usage(
    db: Session,
    user_id: uuid.UUID,
    exam_mode: ExamMode,
) -> None:
    """Increment the mode's daily usage counter after a new attempt is created."""
    usage_field = ENTITLEMENT_TO_USAGE_FIELD.get(exam_mode.entitlement_code)
    if usage_field is None:
        return
    usage_row = _get_or_create_daily_usage(db, user_id)
    current = int(getattr(usage_row, usage_field, 0) or 0)
    setattr(usage_row, usage_field, current + 1)
    db.flush()
