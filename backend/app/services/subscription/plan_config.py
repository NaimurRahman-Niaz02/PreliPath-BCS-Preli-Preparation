"""Centralized plan catalog and configurable demo pricing for PreliPath."""

from dataclasses import dataclass
from decimal import Decimal

from app.core.config import settings


@dataclass(frozen=True)
class BillingOption:
    """Server-side billing cycle definition with configured demo price."""

    billing_cycle: str
    label: str
    label_bn: str
    duration_months: int
    duration_label_bn: str
    price: Decimal
    currency: str


@dataclass(frozen=True)
class PlanDisplayConfig:
    """Central plan presentation and configuration metadata."""

    code: str
    name: str
    name_bn: str
    badge_bn: str
    description_bn: str
    is_default_free: bool
    billing_options: tuple[BillingOption, ...]
    notes_bn: tuple[str, ...]


def get_pro_billing_options() -> tuple[BillingOption, ...]:
    """Return configured Pro monthly and yearly billing options."""
    currency = settings.subscription_currency
    return (
        BillingOption(
            billing_cycle="monthly",
            label="Monthly",
            label_bn="মাসিক",
            duration_months=1,
            duration_label_bn="১ ক্যালেন্ডার মাস",
            price=settings.pro_monthly_price,
            currency=currency,
        ),
        BillingOption(
            billing_cycle="yearly",
            label="Yearly",
            label_bn="বার্ষিক",
            duration_months=12,
            duration_label_bn="১ ক্যালেন্ডার বছর",
            price=settings.pro_yearly_price,
            currency=currency,
        ),
    )


def get_pro_billing_option(billing_cycle: str) -> BillingOption | None:
    """Look up a Pro billing option strictly by normalized cycle name."""
    normalized = billing_cycle.strip().lower()
    for option in get_pro_billing_options():
        if option.billing_cycle == normalized:
            return option
    return None


def get_plan_catalog() -> tuple[PlanDisplayConfig, ...]:
    """Return the centralized Free and Pro catalog for landing and account views."""
    return (
        PlanDisplayConfig(
            code="FREE",
            name="Free",
            name_bn="ফ্রি",
            badge_bn="ডিফল্ট প্ল্যান",
            description_bn="নতুন অ্যাকাউন্ট খুললেই স্বয়ংক্রিয়ভাবে সক্রিয় হয়—কোনো সাবস্ক্রিপশন ফি বা মেয়াদ নেই।",
            is_default_free=True,
            billing_options=(),
            notes_bn=(
                "সকল বিষয়ের প্রশ্নব্যাংক ও টপিকভিত্তিক অনুশীলন",
                "দৈনিক কুইক কমিউট ও নির্ধারিত মক পরীক্ষায় অংশগ্রহণ",
                "পরীক্ষার তাৎক্ষণিক ফলাফল ও ভুলের খাতা সংরক্ষণ",
                "দৈনিক নির্ধারিত সীমায় AI প্রশ্ন ব্যাখ্যা সুবিধা",
            ),
        ),
        PlanDisplayConfig(
            code="PRO",
            name="Pro",
            name_bn="প্রো",
            badge_bn="পূর্ণাঙ্গ সুবিধা",
            description_bn="বিসিএস প্রিলিমিনারি প্রস্তুতিকে আরও গতিশীল ও সুশৃঙ্খল করতে মাসিক বা বার্ষিক পূর্ণাঙ্গ প্রো অ্যাক্সেস।",
            is_default_free=False,
            billing_options=get_pro_billing_options(),
            notes_bn=(
                "ফ্রি প্ল্যানের সকল অনুশীলন ও পরীক্ষার সম্পূর্ণ সুবিধা",
                "সীমাহীন AI প্রশ্ন ব্যাখ্যা ও তাৎক্ষণিক কনসেপ্ট সমাধান",
                "AI দুর্বলতা বিশ্লেষণ — বিষয় ও টপিকভিত্তিক ব্যক্তিগত রিপোর্ট",
                "ব্যক্তিগতকৃত AI স্টাডি প্ল্যান ও দৈনিক অনুশীলন রুটিন",
                "সীমাহীন ভুলের খাতা রিভিশন ও অগ্রগতি পর্যবেক্ষণ",
            ),
        ),
    )
