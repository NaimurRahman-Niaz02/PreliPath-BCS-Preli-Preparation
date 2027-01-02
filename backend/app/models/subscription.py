"""Subscription plans, entitlements, user subscriptions, payments, and daily usage."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    CreatedAtMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    dhaka_today,
    utc_now,
)

if TYPE_CHECKING:
    from app.models.user import User


class SubscriptionPlan(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Platform subscription tier definition (FREE, PRO)."""

    __tablename__ = "subscription_plans"
    __table_args__ = (
        UniqueConstraint("code"),
        CheckConstraint("price IS NULL OR price >= 0", name="price"),
        CheckConstraint(
            "duration_days IS NULL OR duration_days > 0", name="duration_days"
        ),
    )

    code: Mapped[str] = mapped_column(String(20), nullable=False)
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    name_bn: Mapped[str] = mapped_column(String(60), nullable=False)
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="BDT", server_default="BDT"
    )
    duration_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    display_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )

    entitlements: Mapped[list[PlanEntitlement]] = relationship(
        back_populates="plan", cascade="all, delete-orphan", passive_deletes=True
    )
    subscriptions: Mapped[list[Subscription]] = relationship(
        back_populates="plan", passive_deletes=True
    )


class PlanEntitlement(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Feature permission and numeric limit rule for a subscription plan."""

    __tablename__ = "plan_entitlements"
    __table_args__ = (
        UniqueConstraint("plan_id", "feature_code"),
        CheckConstraint(
            "feature_code IN ('daily_practice', 'quick_commute_run', 'full_mock_exam', "
            "'mistake_vault_retry', 'ai_explanation', 'weakness_analysis', "
            "'study_strategy', 'advanced_analytics', 'basic_results')",
            name="feature_code",
        ),
        CheckConstraint(
            "access_mode IN ('enabled', 'limited', 'disabled', 'unconfigured')",
            name="access_mode",
        ),
        CheckConstraint(
            "limit_period IS NULL OR limit_period IN ('day', 'month', 'lifetime', 'none')",
            name="limit_period",
        ),
        CheckConstraint(
            "(access_mode = 'limited' AND limit_value IS NOT NULL AND limit_value > 0 "
            "AND limit_period IN ('day', 'month', 'lifetime')) "
            "OR (access_mode IN ('enabled', 'disabled', 'unconfigured') "
            "AND limit_value IS NULL AND (limit_period IS NULL OR limit_period = 'none'))",
            name="mode_limits",
        ),
    )

    plan_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("subscription_plans.id", ondelete="CASCADE"),
        nullable=False,
    )
    feature_code: Mapped[str] = mapped_column(String(80), nullable=False)
    access_mode: Mapped[str] = mapped_column(String(20), nullable=False)
    limit_value: Mapped[int | None] = mapped_column(Integer, nullable=True)
    limit_period: Mapped[str | None] = mapped_column(String(20), nullable=True)

    plan: Mapped[SubscriptionPlan] = relationship(back_populates="entitlements")


class Subscription(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """User paid subscription record (Free is implicit when no active subscription exists)."""

    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'active', 'expired', 'cancelled', 'superseded')",
            name="status",
        ),
        CheckConstraint(
            "billing_cycle IS NULL OR billing_cycle IN ('monthly', 'yearly')",
            name="billing_cycle",
        ),
        CheckConstraint("amount_paid >= 0", name="amount_paid"),
        CheckConstraint(
            "expires_at IS NULL OR expires_at > starts_at", name="dates_valid"
        ),
        Index("ix_subscriptions_user_id_status", "user_id", "status"),
        Index(
            "uq_subscriptions_one_active_per_user",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    plan_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("subscription_plans.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    plan_code_snapshot: Mapped[str] = mapped_column(String(20), nullable=False)
    plan_name_snapshot: Mapped[str] = mapped_column(String(60), nullable=False)
    billing_cycle: Mapped[str | None] = mapped_column(String(20), nullable=True)
    amount_paid: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="BDT", server_default="BDT"
    )
    starts_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancel_at_period_end: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    user: Mapped[User] = relationship(back_populates="subscriptions")
    plan: Mapped[SubscriptionPlan] = relationship(back_populates="subscriptions")
    payment_transactions: Mapped[list[PaymentTransaction]] = relationship(
        back_populates="subscription", passive_deletes=True
    )


class PaymentTransaction(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Checkout and simulated payment transaction record."""

    __tablename__ = "payment_transactions"
    __table_args__ = (
        UniqueConstraint("transaction_reference"),
        CheckConstraint("amount >= 0", name="amount"),
        CheckConstraint(
            "status IN ('pending', 'successful', 'failed', 'cancelled', 'expired', 'refunded')",
            name="status",
        ),
        CheckConstraint(
            "billing_cycle IS NULL OR billing_cycle IN ('monthly', 'yearly')",
            name="billing_cycle",
        ),
        Index("ix_payment_transactions_user_id_created_at", "user_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    subscription_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("subscriptions.id", ondelete="RESTRICT"),
        nullable=True,
    )
    transaction_reference: Mapped[str] = mapped_column(String(100), nullable=False)
    plan_code: Mapped[str] = mapped_column(
        String(20), nullable=False, default="PRO", server_default="PRO"
    )
    billing_cycle: Mapped[str | None] = mapped_column(String(20), nullable=True)
    payment_method: Mapped[str] = mapped_column(
        String(30), nullable=False, default="simulation", server_default="simulation"
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="BDT", server_default="BDT"
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    checkout_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    paid_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    transaction_metadata: Mapped[dict[str, Any] | None] = mapped_column(
        "metadata", JSONB, nullable=True
    )

    user: Mapped[User] = relationship(back_populates="payment_transactions")
    subscription: Mapped[Subscription | None] = relationship(
        back_populates="payment_transactions"
    )


class UserDailyUsage(Base):
    """Daily feature usage counters keyed by (user_id, Asia/Dhaka usage_date)."""

    __tablename__ = "user_daily_usage"
    __table_args__ = (
        CheckConstraint(
            "practice_questions_used >= 0 AND quick_run_attempts >= 0 "
            "AND full_mock_attempts >= 0 AND mistake_vault_retries >= 0 "
            "AND ai_requests >= 0",
            name="counters_non_negative",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        primary_key=True,
    )
    usage_date: Mapped[date] = mapped_column(
        Date, primary_key=True, default=dhaka_today
    )
    practice_questions_used: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    quick_run_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    full_mock_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    mistake_vault_retries: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    ai_requests: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
        server_default=func.now(),
    )

    user: Mapped[User] = relationship(back_populates="daily_usages")
