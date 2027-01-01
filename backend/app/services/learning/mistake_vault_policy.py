"""Centralized subscription entitlement evaluation and usage recording for Mistake Vault."""

from dataclasses import dataclass
from datetime import datetime, timezone
import uuid

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.base import dhaka_today
from app.models.subscription import PlanEntitlement, SubscriptionPlan, UserDailyUsage
from app.services.subscription import get_user_subscription_status

MISTAKE_VAULT_FEATURE_CODE = "mistake_vault_retry"


class MistakeVaultDomainError(Exception):
    """Structured domain exception for Mistake Vault validation, policy, and authz errors."""

    def __init__(
        self,
        message: str,
        *,
        code: str,
        status_code: int,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class MistakeVaultAccessDecision:
    """Resolved subscription policy verdict for Mistake Vault retries."""

    allowed: bool
    access_mode: str
    feature_code: str
    effective_plan: str
    limit_value: int | None
    used_value: int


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


def evaluate_mistake_vault_access(
    db: Session,
    user_id: uuid.UUID,
) -> MistakeVaultAccessDecision:
    """Evaluate PlanEntitlement rules for mistake_vault_retry without deleting vault items."""
    sub_status = get_user_subscription_status(db, user_id)
    plan_code = "PRO" if sub_status.is_pro else "FREE"

    entitlement = db.scalar(
        select(PlanEntitlement)
        .join(SubscriptionPlan, SubscriptionPlan.id == PlanEntitlement.plan_id)
        .where(
            SubscriptionPlan.code == plan_code,
            PlanEntitlement.feature_code == MISTAKE_VAULT_FEATURE_CODE,
        )
    )

    access_mode = entitlement.access_mode if entitlement is not None else "unconfigured"
    limit_value = entitlement.limit_value if entitlement is not None else None
    limit_period = entitlement.limit_period if entitlement is not None else "none"

    usage_row = db.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == user_id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    used_value = int(usage_row.mistake_vault_retries) if usage_row is not None else 0

    if access_mode == "disabled":
        raise MistakeVaultDomainError(
            "আপনার বর্তমান সাবস্ক্রিপশন প্ল্যানে ভুলের খাতায় পুনরায় অনুশীলন অনুমোদিত নয়।",
            code="entitlement_disabled",
            status_code=403,
        )

    if (
        access_mode == "limited"
        and limit_value is not None
        and limit_period == "day"
        and used_value >= limit_value
    ):
        raise MistakeVaultDomainError(
            f"আজকের সর্বোচ্চ {limit_value}টি ভুলের খাতা অনুশীলনের সীমা পূর্ণ হয়েছে।",
            code="entitlement_limit_reached",
            status_code=403,
        )

    return MistakeVaultAccessDecision(
        allowed=True,
        access_mode=access_mode,
        feature_code=MISTAKE_VAULT_FEATURE_CODE,
        effective_plan=sub_status.effective_plan,
        limit_value=limit_value,
        used_value=used_value,
    )


def record_mistake_vault_retry_usage(
    db: Session,
    user_id: uuid.UUID,
) -> None:
    """Atomically increment daily mistake_vault_retries inside the locked transaction."""
    today_dhaka = dhaka_today()
    now_utc = datetime.now(timezone.utc)
    stmt = (
        pg_insert(UserDailyUsage)
        .values(
            user_id=user_id,
            usage_date=today_dhaka,
            mistake_vault_retries=1,
            updated_at=now_utc,
        )
        .on_conflict_do_update(
            index_elements=["user_id", "usage_date"],
            set_={
                "mistake_vault_retries": UserDailyUsage.mistake_vault_retries + 1,
                "updated_at": now_utc,
            },
        )
    )
    db.execute(stmt)
    db.flush()
