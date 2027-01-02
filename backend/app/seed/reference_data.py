"""Idempotent reference data seeding for exam modes, plans, entitlements, and settings."""

from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import get_session_factory
from app.models.administration import PlatformSetting
from app.models.examination import Exam, ExamMode
from app.models.subscription import PlanEntitlement, SubscriptionPlan

EXAM_MODES_SEED: tuple[dict[str, Any], ...] = (
    {
        "code": "quick_commute",
        "name": "Quick Commute",
        "name_bn": "কুইক কমিউট",
        "target_question_count": 50,
        "duration_seconds": 1800,
        "correct_marks": Decimal("1.00"),
        "incorrect_marks": Decimal("-0.50"),
        "unanswered_marks": Decimal("0.00"),
        "pass_percentage": None,
        "entitlement_code": "quick_commute_run",
        "is_active": True,
    },
    {
        "code": "full_mock",
        "name": "Full Mock",
        "name_bn": "ফুল মক",
        "target_question_count": 100,
        "duration_seconds": 3600,
        "correct_marks": Decimal("1.00"),
        "incorrect_marks": Decimal("-0.50"),
        "unanswered_marks": Decimal("0.00"),
        "pass_percentage": None,
        "entitlement_code": "full_mock_exam",
        "is_active": True,
    },
)

SUBSCRIPTION_PLANS_SEED: tuple[dict[str, Any], ...] = (
    {
        "code": "FREE",
        "name": "Free",
        "name_bn": "ফ্রি",
        "price": Decimal("0.00"),
        "currency": "BDT",
        "duration_days": None,
        "is_active": True,
        "display_order": 1,
    },
    {
        "code": "PRO",
        "name": "Pro",
        "name_bn": "প্রো",
        "price": None,
        "currency": "BDT",
        "duration_days": None,
        "is_active": True,
        "display_order": 2,
    },
)

PLAN_ENTITLEMENTS_SEED: dict[str, tuple[dict[str, Any], ...]] = {
    "FREE": (
        {
            "feature_code": "basic_results",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "daily_practice",
            "access_mode": "unconfigured",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "quick_commute_run",
            "access_mode": "unconfigured",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "full_mock_exam",
            "access_mode": "unconfigured",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "mistake_vault_retry",
            "access_mode": "unconfigured",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "ai_explanation",
            "access_mode": "disabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "weakness_analysis",
            "access_mode": "disabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "study_strategy",
            "access_mode": "disabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "advanced_analytics",
            "access_mode": "disabled",
            "limit_value": None,
            "limit_period": "none",
        },
    ),
    "PRO": (
        {
            "feature_code": "basic_results",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "daily_practice",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "quick_commute_run",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "full_mock_exam",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "mistake_vault_retry",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "ai_explanation",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "weakness_analysis",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "study_strategy",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
        {
            "feature_code": "advanced_analytics",
            "access_mode": "enabled",
            "limit_value": None,
            "limit_period": "none",
        },
    ),
}

PLATFORM_SETTINGS_SEED: tuple[dict[str, Any], ...] = (
    {
        "setting_key": "mistake_vault_mastery_threshold",
        "setting_value": {"value": 2},
        "description": "Consecutive correct retries required to mark a Mistake Vault item as mastered.",
    },
    {
        "setting_key": "default_language",
        "setting_value": {"value": "bn"},
        "description": "Default UI language code for PreliPath.",
    },
    {
        "setting_key": "usage_timezone",
        "setting_value": {"value": "Asia/Dhaka"},
        "description": "IANA timezone used to compute student daily usage dates.",
    },
    {
        "setting_key": "daily_quick_commute_schedule",
        "setting_value": {
            "enabled": True,
            "exam_slug": "daily-quick-commute",
            "start_time": "21:00",
            "timezone": "Asia/Dhaka",
            "horizon_days": 14,
            "cancelled_dates": [],
        },
        "description": "Central recurring daily Quick Commute exam schedule configuration.",
    },
)

DAILY_QUICK_COMMUTE_EXAM_SEED: dict[str, Any] = {
    "code": "daily-quick-commute",
    "slug": "daily-quick-commute",
    "title": "Daily Quick Commute",
    "title_bn": "দৈনিক কুইক কমিউট",
    "description": (
        "নির্ধারিত দৈনিক সময়সূচি অনুযায়ী ৫০টি প্রশ্নের ৩০ মিনিটের "
        "দ্রুত বিসিএস প্রিলিমিনারি প্রস্তুতিমূলক পরীক্ষা।"
    ),
    "mode_code": "quick_commute",
    "availability_type": "daily_scheduled",
    "status": "published",
}


@dataclass(frozen=True)
class SeedSummary:
    """Counts of newly inserted reference rows during a seed run."""

    exam_modes_created: int
    plans_created: int
    entitlements_created: int
    settings_created: int
    exams_created: int = 0


def _seed_exam_modes(db: Session) -> int:
    created = 0
    for item in EXAM_MODES_SEED:
        existing = db.scalar(select(ExamMode).where(ExamMode.code == item["code"]))
        if existing is None:
            db.add(ExamMode(**item))
            created += 1
    return created


def _seed_plans_and_entitlements(db: Session) -> tuple[int, int]:
    plans_created = 0
    entitlements_created = 0
    plan_by_code: dict[str, SubscriptionPlan] = {}

    for item in SUBSCRIPTION_PLANS_SEED:
        plan = db.scalar(
            select(SubscriptionPlan).where(SubscriptionPlan.code == item["code"])
        )
        if plan is None:
            plan = SubscriptionPlan(**item)
            db.add(plan)
            db.flush()
            plans_created += 1
        plan_by_code[plan.code] = plan

    for plan_code, entitlements in PLAN_ENTITLEMENTS_SEED.items():
        plan = plan_by_code[plan_code]
        for ent in entitlements:
            existing = db.scalar(
                select(PlanEntitlement).where(
                    PlanEntitlement.plan_id == plan.id,
                    PlanEntitlement.feature_code == ent["feature_code"],
                )
            )
            if existing is None:
                db.add(PlanEntitlement(plan_id=plan.id, **ent))
                entitlements_created += 1

    return plans_created, entitlements_created


def _seed_platform_settings(db: Session) -> int:
    created = 0
    for item in PLATFORM_SETTINGS_SEED:
        existing = db.scalar(
            select(PlatformSetting).where(
                PlatformSetting.setting_key == item["setting_key"]
            )
        )
        if existing is None:
            db.add(PlatformSetting(**item))
            created += 1
    return created


def _seed_daily_exam_catalogue(db: Session) -> int:
    existing = db.scalar(
        select(Exam).where(Exam.slug == DAILY_QUICK_COMMUTE_EXAM_SEED["slug"])
    )
    if existing is not None:
        return 0

    mode = db.scalar(
        select(ExamMode).where(
            ExamMode.code == DAILY_QUICK_COMMUTE_EXAM_SEED["mode_code"]
        )
    )
    if mode is None:
        return 0

    db.add(
        Exam(
            code=DAILY_QUICK_COMMUTE_EXAM_SEED["code"],
            slug=DAILY_QUICK_COMMUTE_EXAM_SEED["slug"],
            title=DAILY_QUICK_COMMUTE_EXAM_SEED["title"],
            title_bn=DAILY_QUICK_COMMUTE_EXAM_SEED["title_bn"],
            description=DAILY_QUICK_COMMUTE_EXAM_SEED["description"],
            exam_mode_id=mode.id,
            availability_type=DAILY_QUICK_COMMUTE_EXAM_SEED["availability_type"],
            status=DAILY_QUICK_COMMUTE_EXAM_SEED["status"],
            published_at=datetime.now(timezone.utc),
        )
    )
    return 1


def seed_reference_data(db: Session) -> SeedSummary:
    """Insert missing reference records idempotently and commit the transaction."""
    exam_modes_created = _seed_exam_modes(db)
    plans_created, entitlements_created = _seed_plans_and_entitlements(db)
    settings_created = _seed_platform_settings(db)
    exams_created = _seed_daily_exam_catalogue(db)
    db.commit()
    return SeedSummary(
        exam_modes_created=exam_modes_created,
        plans_created=plans_created,
        entitlements_created=entitlements_created,
        settings_created=settings_created,
        exams_created=exams_created,
    )


def main() -> int:
    """CLI entry point for seeding reference data."""
    session_factory = get_session_factory()
    with session_factory() as db:
        summary = seed_reference_data(db)
    print(
        "Reference data seed completed:",
        f"exam_modes_created={summary.exam_modes_created},",
        f"plans_created={summary.plans_created},",
        f"entitlements_created={summary.entitlements_created},",
        f"settings_created={summary.settings_created},",
        f"exams_created={summary.exams_created}",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
