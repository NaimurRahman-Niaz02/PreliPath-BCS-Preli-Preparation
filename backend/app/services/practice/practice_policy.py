"""Centralized subscription policy hook for Anushilon practice limits."""

from dataclasses import dataclass
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.base import dhaka_today
from app.models.subscription import PlanEntitlement, SubscriptionPlan, UserDailyUsage
from app.services.subscription import UserSubscriptionStatus, get_user_subscription_status


@dataclass(frozen=True)
class PracticePolicySnapshot:
    """Resolved subscription context and extensible limit hooks for practice."""

    effective_plan: str
    effective_plan_name: str
    effective_plan_name_bn: str
    is_pro: bool
    access_mode: str
    daily_question_limit: int | None
    daily_questions_used: int
    daily_sessions_limit: int | None
    advanced_filters_enabled: bool
    history_access_enabled: bool


def evaluate_practice_access(
    db: Session,
    user_id: uuid.UUID,
    *,
    requested_questions: int = 0,
    subscription_status: UserSubscriptionStatus | None = None,
) -> PracticePolicySnapshot:
    """Resolve user plan and future daily_practice limits without hard-coded restrictions."""
    sub_status = subscription_status or get_user_subscription_status(db, user_id)
    plan_code = "PRO" if sub_status.is_pro else "FREE"

    entitlement = db.scalar(
        select(PlanEntitlement)
        .join(SubscriptionPlan, SubscriptionPlan.id == PlanEntitlement.plan_id)
        .where(
            SubscriptionPlan.code == plan_code,
            PlanEntitlement.feature_code == "daily_practice",
        )
    )

    access_mode = entitlement.access_mode if entitlement is not None else "unconfigured"
    limit_value = entitlement.limit_value if entitlement is not None else None
    limit_period = entitlement.limit_period if entitlement is not None else None

    daily_limit = (
        limit_value
        if access_mode == "limited" and limit_period == "day" and limit_value is not None
        else None
    )

    usage_row = db.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == user_id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    daily_used = int(usage_row.practice_questions_used) if usage_row is not None else 0

    # Keep limits permissive while entitlement rules remain unconfigured.
    _ = requested_questions
    return PracticePolicySnapshot(
        effective_plan=sub_status.effective_plan,
        effective_plan_name=sub_status.effective_plan_name,
        effective_plan_name_bn=sub_status.effective_plan_name_bn,
        is_pro=sub_status.is_pro,
        access_mode=access_mode,
        daily_question_limit=daily_limit,
        daily_questions_used=daily_used,
        daily_sessions_limit=None,
        advanced_filters_enabled=True,
        history_access_enabled=True,
    )
