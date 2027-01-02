"""Centralized AI entitlement enforcement, concurrency-safe quota reservation, and logging."""

from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any
import uuid

from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.rate_limit import PostgreSQLRateLimiter
from app.db.base import DHAKA_TIMEZONE, dhaka_today
from app.models.learning import AIInteraction
from app.models.subscription import PlanEntitlement, SubscriptionPlan, UserDailyUsage
from app.services.ai.context_builder import AIDomainError
from app.services.subscription import get_user_subscription_status

AI_EXPLANATION_FEATURE_CODE = "ai_explanation"
WEAKNESS_ANALYSIS_FEATURE_CODE = "weakness_analysis"
STUDY_STRATEGY_FEATURE_CODE = "study_strategy"
EXPLAIN_QUESTION_TYPE = "explain_question"
WEAKNESS_ANALYSIS_TYPE = "weakness_analysis"
STUDY_STRATEGY_TYPE = "study_strategy"


@dataclass(frozen=True)
class ReservedAIRequest:
    """Handle representing a committed quota reservation + pending AIInteraction row."""

    interaction_id: uuid.UUID
    reserved_usage_date: date
    effective_plan: str


def _acquire_ai_user_lock(db: Session, user_id: uuid.UUID) -> None:
    lock_key = PostgreSQLRateLimiter.advisory_lock_key(
        "ai_explanation_user", str(user_id)
    )
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})


def _dhaka_month_start_utc(today_dhaka: date) -> datetime:
    month_start_local = datetime(
        today_dhaka.year,
        today_dhaka.month,
        1,
        0,
        0,
        0,
        tzinfo=DHAKA_TIMEZONE,
    )
    return month_start_local.astimezone(timezone.utc)


def _resolve_plan_entitlement(
    db: Session,
    user_id: uuid.UUID,
    feature_code: str,
) -> tuple[str, PlanEntitlement | None]:
    sub_status = get_user_subscription_status(db, user_id)
    plan_code = "PRO" if sub_status.is_pro else "FREE"
    entitlement = db.scalar(
        select(PlanEntitlement)
        .join(SubscriptionPlan, SubscriptionPlan.id == PlanEntitlement.plan_id)
        .where(
            SubscriptionPlan.code == plan_code,
            PlanEntitlement.feature_code == feature_code,
        )
    )
    return sub_status.effective_plan, entitlement


def verify_ai_feature_access(
    db: Session,
    *,
    user_id: uuid.UUID,
    feature_code: str,
) -> str:
    """Verify the user's current plan allows the requested AI feature (enabled or limited)."""
    effective_plan, entitlement = _resolve_plan_entitlement(db, user_id, feature_code)
    access_mode = entitlement.access_mode if entitlement is not None else "disabled"
    if access_mode in {"disabled", "unconfigured"}:
        raise AIDomainError(
            "এই সুবিধাটি ব্যবহার করতে আপনার সাবস্ক্রিপশন আপডেট করুন।",
            code="entitlement_disabled",
            status_code=403,
        )
    return effective_plan


def reserve_ai_quota(
    db: Session,
    *,
    user_id: uuid.UUID,
    feature_code: str,
    interaction_type: str,
    question_id: uuid.UUID | None,
    provider_name: str,
    model_name: str,
    request_metadata: dict[str, Any],
) -> ReservedAIRequest:
    """Verify entitlement, reserve quota under user lock, log pending AIInteraction, and commit."""
    # Resolve subscription plan first (may settle an expired Pro period cleanly).
    sub_status = get_user_subscription_status(db, user_id)
    plan_code = "PRO" if sub_status.is_pro else "FREE"

    _acquire_ai_user_lock(db, user_id)

    entitlement = db.scalar(
        select(PlanEntitlement)
        .join(SubscriptionPlan, SubscriptionPlan.id == PlanEntitlement.plan_id)
        .where(
            SubscriptionPlan.code == plan_code,
            PlanEntitlement.feature_code == feature_code,
        )
    )

    access_mode = entitlement.access_mode if entitlement is not None else "disabled"
    limit_value = entitlement.limit_value if entitlement is not None else None
    limit_period = entitlement.limit_period if entitlement is not None else "none"

    if access_mode in {"disabled", "unconfigured"}:
        raise AIDomainError(
            "এই সুবিধাটি ব্যবহার করতে আপনার সাবস্ক্রিপশন আপডেট করুন।",
            code="entitlement_disabled",
            status_code=403,
        )

    today_dhaka = dhaka_today()

    if access_mode == "limited" and limit_value is not None:
        if limit_period == "day":
            usage_row = db.scalar(
                select(UserDailyUsage).where(
                    UserDailyUsage.user_id == user_id,
                    UserDailyUsage.usage_date == today_dhaka,
                )
            )
            used_today = int(usage_row.ai_requests) if usage_row is not None else 0
            if used_today >= limit_value:
                raise AIDomainError(
                    "আপনার AI ব্যাখ্যার দৈনিক সীমা শেষ হয়েছে।",
                    code="entitlement_limit_reached",
                    status_code=403,
                )
        elif limit_period == "month":
            month_start_utc = _dhaka_month_start_utc(today_dhaka)
            used_month = int(
                db.scalar(
                    select(func.count(AIInteraction.id)).where(
                        AIInteraction.user_id == user_id,
                        AIInteraction.interaction_type == interaction_type,
                        AIInteraction.status.in_(("pending", "completed")),
                        AIInteraction.created_at >= month_start_utc,
                    )
                )
                or 0
            )
            if used_month >= limit_value:
                raise AIDomainError(
                    "আপনার এই মাসের AI সুবিধার সীমা শেষ হয়েছে।",
                    code="entitlement_limit_reached",
                    status_code=403,
                )
        elif limit_period == "lifetime":
            used_lifetime = int(
                db.scalar(
                    select(func.count(AIInteraction.id)).where(
                        AIInteraction.user_id == user_id,
                        AIInteraction.interaction_type == interaction_type,
                        AIInteraction.status.in_(("pending", "completed")),
                    )
                )
                or 0
            )
            if used_lifetime >= limit_value:
                raise AIDomainError(
                    "আপনার AI সুবিধার নির্ধারিত সীমা শেষ হয়েছে।",
                    code="entitlement_limit_reached",
                    status_code=403,
                )

    now_utc = datetime.now(timezone.utc)

    # Atomically reserve 1 daily request slot before releasing DB lock for external Gemini call.
    usage_stmt = (
        pg_insert(UserDailyUsage)
        .values(
            user_id=user_id,
            usage_date=today_dhaka,
            ai_requests=1,
            updated_at=now_utc,
        )
        .on_conflict_do_update(
            index_elements=["user_id", "usage_date"],
            set_={
                "ai_requests": UserDailyUsage.ai_requests + 1,
                "updated_at": now_utc,
            },
        )
    )
    db.execute(usage_stmt)

    meta = dict(request_metadata)
    meta["reserved_usage_date"] = today_dhaka.isoformat()

    interaction = AIInteraction(
        user_id=user_id,
        question_id=question_id,
        exam_attempt_id=None,
        interaction_type=interaction_type,
        provider=provider_name,
        model=model_name,
        status="pending",
        request_metadata=meta,
        response_text=None,
    )
    db.add(interaction)
    db.commit()

    return ReservedAIRequest(
        interaction_id=interaction.id,
        reserved_usage_date=today_dhaka,
        effective_plan=sub_status.effective_plan,
    )


def reserve_ai_explanation_quota(
    db: Session,
    *,
    user_id: uuid.UUID,
    question_id: uuid.UUID,
    provider_name: str,
    model_name: str,
    request_metadata: dict[str, Any],
) -> ReservedAIRequest:
    """Backwards-compatible quota reservation wrapper for Question Explainer."""
    return reserve_ai_quota(
        db,
        user_id=user_id,
        feature_code=AI_EXPLANATION_FEATURE_CODE,
        interaction_type=EXPLAIN_QUESTION_TYPE,
        question_id=question_id,
        provider_name=provider_name,
        model_name=model_name,
        request_metadata=request_metadata,
    )


def finalize_ai_interaction_success(
    db: Session,
    *,
    interaction_id: uuid.UUID,
    model_name: str,
    response_text: str,
    telemetry_metadata: dict[str, Any],
) -> None:
    """Mark a pending AIInteraction as completed with serialized structured output."""
    interaction = db.get(AIInteraction, interaction_id)
    if interaction is None:
        return

    merged_meta = dict(interaction.request_metadata or {})
    merged_meta.update(telemetry_metadata)
    interaction.status = "completed"
    interaction.model = model_name
    interaction.response_text = response_text
    interaction.request_metadata = merged_meta
    db.commit()


def finalize_ai_interaction_failure(
    db: Session,
    *,
    user_id: uuid.UUID,
    interaction_id: uuid.UUID,
    reserved_usage_date: date,
    failure_category: str,
    duration_ms: int = 0,
) -> None:
    """Transition pending -> failed once and release the reserved daily slot without double-refunds."""
    _acquire_ai_user_lock(db, user_id)

    interaction = db.get(AIInteraction, interaction_id)
    if interaction is None:
        db.rollback()
        return

    merged_meta = dict(interaction.request_metadata or {})
    merged_meta["failure_category"] = failure_category
    merged_meta["processing_duration_ms"] = max(0, int(duration_ms))

    transitioned_id = db.scalar(
        update(AIInteraction)
        .where(
            AIInteraction.id == interaction_id,
            AIInteraction.status == "pending",
        )
        .values(
            status="failed",
            request_metadata=merged_meta,
        )
        .returning(AIInteraction.id)
    )

    if transitioned_id is not None:
        db.execute(
            update(UserDailyUsage)
            .where(
                UserDailyUsage.user_id == user_id,
                UserDailyUsage.usage_date == reserved_usage_date,
            )
            .values(
                ai_requests=func.greatest(UserDailyUsage.ai_requests - 1, 0),
                updated_at=datetime.now(timezone.utc),
            )
        )

    db.commit()
