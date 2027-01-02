"""Pydantic schemas for PreliPath subscription plans, status, checkout, and transactions."""

from datetime import datetime
from decimal import Decimal
import uuid

from pydantic import BaseModel, ConfigDict, Field


class BillingOptionPublic(BaseModel):
    """Server-configured billing option for a paid plan."""

    billing_cycle: str
    label: str
    label_bn: str
    duration_months: int
    duration_label_bn: str
    price: Decimal
    currency: str


class PlanPublic(BaseModel):
    """Public plan description for landing and upgrade screens."""

    code: str
    name: str
    name_bn: str
    badge_bn: str
    description_bn: str
    is_default_free: bool
    billing_options: list[BillingOptionPublic] = Field(default_factory=list)
    notes_bn: list[str] = Field(default_factory=list)


class PlansCatalogResponse(BaseModel):
    """Available subscription plans and simulation metadata."""

    plans: list[PlanPublic]
    simulated_checkout_enabled: bool
    is_demo_pricing: bool = True


class SubscriptionPeriodPublic(BaseModel):
    """Active or most recent Pro subscription period snapshot."""

    id: uuid.UUID
    plan_code: str
    plan_name: str
    billing_cycle: str | None = None
    status: str
    starts_at: datetime
    ends_at: datetime | None = None
    cancel_at_period_end: bool
    cancelled_at: datetime | None = None
    amount_paid: Decimal
    currency: str
    remaining_seconds: int | None = None
    remaining_days: int | None = None


class SubscriptionStatusResponse(BaseModel):
    """Resolved effective subscription state for the authenticated user."""

    effective_plan: str
    effective_plan_name: str
    effective_plan_name_bn: str
    is_pro: bool
    subscription: SubscriptionPeriodPublic | None = None
    simulated_checkout_enabled: bool


class CheckoutCreateRequest(BaseModel):
    """Client request to initiate a simulated Pro checkout session."""

    model_config = ConfigDict(extra="ignore")

    plan_code: str = Field(default="PRO", min_length=2, max_length=20)
    billing_cycle: str = Field(min_length=3, max_length=20)


class CheckoutSessionResponse(BaseModel):
    """Simulated checkout summary returned by create/get/cancel endpoints."""

    id: uuid.UUID
    transaction_reference: str
    plan_code: str
    billing_cycle: str
    amount: Decimal
    currency: str
    status: str
    payment_method: str
    is_simulated: bool = True
    is_renewal: bool = False
    estimated_starts_at: datetime | None = None
    estimated_ends_at: datetime | None = None
    checkout_expires_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    notice_bn: str = "সাবস্ক্রিপশন নিশ্চিত হলে সাথে সাথেই আপনার প্রো সুবিধা চালু হয়ে যাবে।"


class CheckoutConfirmResponse(BaseModel):
    """Response returned when simulated checkout confirmation succeeds."""

    status: str = "completed"
    already_completed: bool = False
    message: str
    checkout: CheckoutSessionResponse
    subscription_status: SubscriptionStatusResponse


class TransactionPublic(BaseModel):
    """User-visible simulated or payment transaction entry."""

    id: uuid.UUID
    transaction_reference: str
    subscription_id: uuid.UUID | None = None
    plan_code: str
    billing_cycle: str | None = None
    amount: Decimal
    currency: str
    status: str
    payment_method: str
    is_simulated: bool = True
    checkout_expires_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime


class TransactionHistoryResponse(BaseModel):
    """Authenticated user's subscription transaction history."""

    transactions: list[TransactionPublic] = Field(default_factory=list)


class SubscriptionCancelResponse(BaseModel):
    """Confirmation payload after scheduling Pro cancellation at period end."""

    status: str = "cancellation_scheduled"
    message: str
    subscription_status: SubscriptionStatusResponse
