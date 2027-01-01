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
            description_bn="নতুন অ্যাকাউন্ট খুললেই স্বয়ংক্রিয়ভাবে সক্রিয় হয়—কোনো চেকআউট বা মেয়াদ নেই।",
            is_default_free=True,
            billing_options=(),
            notes_bn=(
                "প্রো মেয়াদ শেষ হলে স্বয়ংক্রিয়ভাবে ফ্রি প্ল্যানে ফিরে আসে",
                "ভবিষ্যতে প্রস্তুতি মডিউল চালু হলে নির্ধারিত ফ্রি সীমা প্রযোজ্য হবে",
            ),
        ),
        PlanDisplayConfig(
            code="PRO",
            name="Pro",
            name_bn="প্রো",
            badge_bn="সিমুলেটেড চেকআউট",
            description_bn="মাসিক বা বার্ষিক ক্যালেন্ডার মেয়াদভিত্তিক প্রো সাবস্ক্রিপশন কাঠামো (ডেমো মূল্য)।",
            is_default_free=False,
            billing_options=get_pro_billing_options(),
            notes_bn=(
                "সক্রিয় প্রো থাকা অবস্থায় নবায়ন করলে বর্তমান মেয়াদের পর থেকেই নতুন মেয়াদ যুক্ত হয়",
                "বাতিল করলেও নির্ধারিত মেয়াদ শেষ না হওয়া পর্যন্ত প্রো অ্যাক্সেস চালু থাকে",
                "ভবিষ্যতে প্রো ফিচার ও সীমা যুক্ত হলে তা এই প্ল্যানের আওতায় থাকবে",
            ),
        ),
    )
