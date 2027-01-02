"""Subscription lifecycle, calendar duration, simulated checkout, and entitlement logic."""

import calendar
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import math
import uuid

from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import PostgreSQLRateLimiter
from app.models.subscription import PaymentTransaction, Subscription, SubscriptionPlan
from app.models.user import User
from app.services.subscription.plan_config import BillingOption, get_pro_billing_option


class SubscriptionDomainError(Exception):
    """Structured subscription/checkout error mapped to HTTP responses."""

    def __init__(self, message: str, *, code: str, status_code: int) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class UserSubscriptionStatus:
    """Resolved server-time subscription status and entitlement snapshot."""

    effective_plan: str
    effective_plan_name: str
    effective_plan_name_bn: str
    is_pro: bool
    subscription: Subscription | None
    remaining_seconds: int | None
    remaining_days: int | None
    simulated_checkout_enabled: bool


def add_calendar_months(dt: datetime, months: int) -> datetime:
    """Add exact calendar months in UTC, clamping end-of-month dates safely."""
    utc_dt = dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    total_months = (utc_dt.month - 1) + months
    target_year = utc_dt.year + total_months // 12
    target_month = (total_months % 12) + 1
    max_day = calendar.monthrange(target_year, target_month)[1]
    target_day = min(utc_dt.day, max_day)
    return utc_dt.replace(year=target_year, month=target_month, day=target_day)


def add_billing_duration(starts_at: datetime, billing_cycle: str) -> datetime:
    """Compute exact end timestamp for a monthly or yearly billing cycle."""
    if billing_cycle == "monthly":
        return add_calendar_months(starts_at, 1)
    if billing_cycle == "yearly":
        return add_calendar_months(starts_at, 12)
    raise ValueError(f"Unsupported billing cycle: {billing_cycle}")


def _acquire_user_subscription_lock(db: Session, user_id: uuid.UUID) -> None:
    lock_key = PostgreSQLRateLimiter.advisory_lock_key(
        "user_subscription", str(user_id)
    )
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})


def _settle_expired_active_subscription(
    db: Session,
    user_id: uuid.UUID,
    now: datetime,
) -> bool:
    """Mark an active subscription whose end timestamp has passed as expired."""
    expired_active = db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == user_id,
            Subscription.status == "active",
            Subscription.expires_at.is_not(None),
            Subscription.expires_at <= now,
        )
        .with_for_update()
    )
    if expired_active is None:
        return False
    expired_active.status = "expired"
    db.flush()
    return True


def _expire_stale_pending_checkouts(
    db: Session,
    user_id: uuid.UUID,
    now: datetime,
) -> bool:
    """Mark pending simulated checkouts past checkout_expires_at as expired."""
    result = db.execute(
        update(PaymentTransaction)
        .where(
            PaymentTransaction.user_id == user_id,
            PaymentTransaction.status == "pending",
            PaymentTransaction.checkout_expires_at.is_not(None),
            PaymentTransaction.checkout_expires_at <= now,
        )
        .values(status="expired")
    )
    return bool(result.rowcount)


def _get_unexpired_active_subscription(
    db: Session,
    user_id: uuid.UUID,
    now: datetime,
    *,
    for_update: bool = False,
) -> Subscription | None:
    stmt = select(Subscription).where(
        Subscription.user_id == user_id,
        Subscription.status == "active",
        (Subscription.expires_at.is_(None) | (Subscription.expires_at > now)),
    )
    if for_update:
        stmt = stmt.with_for_update()
    return db.scalar(stmt)


def _ensure_pro_plan(db: Session) -> SubscriptionPlan:
    pro_plan = db.scalar(
        select(SubscriptionPlan).where(SubscriptionPlan.code == "PRO")
    )
    if pro_plan is None or not pro_plan.is_active:
        raise SubscriptionDomainError(
            "প্রো প্ল্যানটি বর্তমানে উপলব্ধ নয়।",
            code="plan_unavailable",
            status_code=503,
        )
    return pro_plan


def get_user_subscription_status(
    db: Session,
    user_id: uuid.UUID,
    *,
    now: datetime | None = None,
) -> UserSubscriptionStatus:
    """Central entitlement service resolving effective plan (`free` or `pro`) via server time."""
    current_time = now or datetime.now(timezone.utc)
    _acquire_user_subscription_lock(db, user_id)

    settled = _settle_expired_active_subscription(db, user_id, current_time)
    if settled:
        db.commit()

    active_sub = _get_unexpired_active_subscription(db, user_id, current_time)
    if active_sub is not None:
        remaining_sec: int | None = None
        remaining_days: int | None = None
        if active_sub.expires_at is not None:
            diff = max(0.0, (active_sub.expires_at - current_time).total_seconds())
            remaining_sec = int(diff)
            remaining_days = max(0, math.ceil(diff / 86400))
        return UserSubscriptionStatus(
            effective_plan="pro",
            effective_plan_name="Pro",
            effective_plan_name_bn="প্রো",
            is_pro=True,
            subscription=active_sub,
            remaining_seconds=remaining_sec,
            remaining_days=remaining_days,
            simulated_checkout_enabled=settings.simulated_checkout_enabled,
        )

    latest_sub = db.scalar(
        select(Subscription)
        .where(Subscription.user_id == user_id)
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )
    return UserSubscriptionStatus(
        effective_plan="free",
        effective_plan_name="Free",
        effective_plan_name_bn="ফ্রি",
        is_pro=False,
        subscription=latest_sub,
        remaining_seconds=None,
        remaining_days=None,
        simulated_checkout_enabled=settings.simulated_checkout_enabled,
    )


def _compute_period_preview(
    db: Session,
    user_id: uuid.UUID,
    option: BillingOption,
    now: datetime,
) -> tuple[datetime, datetime, bool, Subscription | None]:
    active_sub = _get_unexpired_active_subscription(db, user_id, now)
    if active_sub is not None and active_sub.expires_at is not None:
        est_start = active_sub.expires_at
        est_end = add_billing_duration(active_sub.expires_at, option.billing_cycle)
        return est_start, est_end, True, active_sub
    est_start = now
    est_end = add_billing_duration(now, option.billing_cycle)
    return est_start, est_end, False, None


def create_simulated_checkout(
    db: Session,
    user: User,
    *,
    plan_code: str,
    billing_cycle: str,
) -> tuple[PaymentTransaction, datetime, datetime, bool]:
    """Create a pending simulated checkout with server-calculated pricing and duration."""
    if not settings.simulated_checkout_enabled:
        raise SubscriptionDomainError(
            "অনলাইন পেমেন্ট সেবা বর্তমানে সাময়িকভাবে বন্ধ আছে।",
            code="simulated_checkout_disabled",
            status_code=503,
        )

    normalized_plan = plan_code.strip().upper()
    if normalized_plan != "PRO":
        raise SubscriptionDomainError(
            "কেবল প্রো (PRO) প্ল্যানের জন্য চেকআউট শুরু করা যাবে।",
            code="invalid_plan",
            status_code=400,
        )

    option = get_pro_billing_option(billing_cycle)
    if option is None:
        raise SubscriptionDomainError(
            "সঠিক বিলিং সাইকেল নির্বাচন করুন (monthly অথবা yearly)।",
            code="invalid_billing_cycle",
            status_code=422,
        )

    _ensure_pro_plan(db)
    now = datetime.now(timezone.utc)
    _acquire_user_subscription_lock(db, user.id)
    _settle_expired_active_subscription(db, user.id, now)
    _expire_stale_pending_checkouts(db, user.id, now)

    est_start, est_end, is_renewal, active_sub = _compute_period_preview(
        db, user.id, option, now
    )
    checkout_expires_at = now + timedelta(
        minutes=settings.simulated_checkout_expire_minutes
    )
    reference = f"SIM-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:10].upper()}"

    tx = PaymentTransaction(
        user_id=user.id,
        subscription_id=active_sub.id if active_sub is not None else None,
        transaction_reference=reference,
        plan_code="PRO",
        billing_cycle=option.billing_cycle,
        payment_method="simulation",
        amount=option.price,
        currency=option.currency,
        status="pending",
        checkout_expires_at=checkout_expires_at,
        transaction_metadata={
            "simulated": True,
            "is_renewal": is_renewal,
            "preview_starts_at": est_start.isoformat(),
            "preview_ends_at": est_end.isoformat(),
        },
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return tx, est_start, est_end, is_renewal


def get_checkout_session(
    db: Session,
    user_id: uuid.UUID,
    checkout_id: uuid.UUID,
) -> tuple[PaymentTransaction, datetime | None, datetime | None, bool]:
    """Retrieve a user's simulated checkout session, enforcing ownership and expiry."""
    now = datetime.now(timezone.utc)
    _acquire_user_subscription_lock(db, user_id)

    tx = db.scalar(
        select(PaymentTransaction)
        .where(PaymentTransaction.id == checkout_id)
        .with_for_update()
    )
    if tx is None or tx.user_id != user_id:
        raise SubscriptionDomainError(
            "চেকআউট সেশনটি পাওয়া যায়নি।",
            code="checkout_not_found",
            status_code=404,
        )

    settled = _settle_expired_active_subscription(db, user_id, now)
    expired_pending = False
    if (
        tx.status == "pending"
        and tx.checkout_expires_at is not None
        and tx.checkout_expires_at <= now
    ):
        tx.status = "expired"
        expired_pending = True

    if settled or expired_pending:
        db.commit()
        db.refresh(tx)

    meta = tx.transaction_metadata or {}
    if tx.status == "pending" and tx.billing_cycle:
        option = get_pro_billing_option(tx.billing_cycle)
        if option is not None:
            est_start, est_end, is_renewal, _sub = _compute_period_preview(
                db, user_id, option, now
            )
            return tx, est_start, est_end, is_renewal

    raw_start = meta.get("activated_starts_at") or meta.get("preview_starts_at")
    raw_end = meta.get("activated_ends_at") or meta.get("preview_ends_at")
    est_start = datetime.fromisoformat(raw_start) if raw_start else None
    est_end = datetime.fromisoformat(raw_end) if raw_end else None
    return tx, est_start, est_end, bool(meta.get("is_renewal", False))


def confirm_simulated_checkout(
    db: Session,
    user: User,
    checkout_id: uuid.UUID,
    *,
    now: datetime | None = None,
) -> tuple[PaymentTransaction, UserSubscriptionStatus, bool]:
    """Atomically confirm a pending simulated checkout and activate or extend Pro."""
    current_time = now or datetime.now(timezone.utc)
    _acquire_user_subscription_lock(db, user.id)

    tx = db.scalar(
        select(PaymentTransaction)
        .where(PaymentTransaction.id == checkout_id)
        .with_for_update()
    )
    if tx is None or tx.user_id != user.id:
        raise SubscriptionDomainError(
            "চেকআউট সেশনটি পাওয়া যায়নি।",
            code="checkout_not_found",
            status_code=404,
        )

    settled = _settle_expired_active_subscription(db, user.id, current_time)

    # Idempotent replay guard: completed checkout returns existing result without double-credit.
    if tx.status == "successful":
        if settled:
            db.commit()
        status_snapshot = get_user_subscription_status(db, user.id, now=current_time)
        return tx, status_snapshot, True

    if not settings.simulated_checkout_enabled:
        if settled:
            db.commit()
        raise SubscriptionDomainError(
            "অনলাইন পেমেন্ট সেবা বর্তমানে সাময়িকভাবে বন্ধ আছে।",
            code="simulated_checkout_disabled",
            status_code=503,
        )

    if tx.status == "cancelled":
        if settled:
            db.commit()
        raise SubscriptionDomainError(
            "বাতিল হওয়া চেকআউট নিশ্চিত করা যাবে না। অনুগ্রহ করে নতুন চেকআউট শুরু করুন।",
            code="checkout_cancelled",
            status_code=409,
        )

    if tx.status == "expired" or (
        tx.checkout_expires_at is not None and tx.checkout_expires_at <= current_time
    ):
        tx.status = "expired"
        db.commit()
        raise SubscriptionDomainError(
            "চেকআউট সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে নতুন চেকআউট শুরু করুন।",
            code="checkout_expired",
            status_code=410,
        )

    if tx.status != "pending":
        if settled:
            db.commit()
        raise SubscriptionDomainError(
            "এই চেকআউটটি বর্তমানে সম্পন্ন করার অবস্থায় নেই।",
            code="invalid_checkout_state",
            status_code=409,
        )

    option = get_pro_billing_option(tx.billing_cycle or "")
    if option is None:
        raise SubscriptionDomainError(
            "চেকআউটের বিলিং সাইকেল সঠিক নয়।",
            code="invalid_billing_cycle",
            status_code=422,
        )

    pro_plan = _ensure_pro_plan(db)

    try:
        active_sub = _get_unexpired_active_subscription(
            db, user.id, current_time, for_update=True
        )
        if active_sub is not None and active_sub.expires_at is not None:
            activated_start = active_sub.expires_at
            activated_end = add_billing_duration(
                active_sub.expires_at, option.billing_cycle
            )
            active_sub.expires_at = activated_end
            active_sub.billing_cycle = option.billing_cycle
            active_sub.amount_paid = (active_sub.amount_paid or Decimal("0.00")) + tx.amount
            active_sub.cancel_at_period_end = False
            active_sub.cancelled_at = None
            target_sub = active_sub
            is_renewal = True
        else:
            activated_start = current_time
            activated_end = add_billing_duration(current_time, option.billing_cycle)
            target_sub = Subscription(
                user_id=user.id,
                plan_id=pro_plan.id,
                status="active",
                plan_code_snapshot="PRO",
                plan_name_snapshot=pro_plan.name,
                billing_cycle=option.billing_cycle,
                amount_paid=tx.amount,
                currency=tx.currency,
                starts_at=activated_start,
                expires_at=activated_end,
                cancel_at_period_end=False,
                cancelled_at=None,
            )
            db.add(target_sub)
            db.flush()
            is_renewal = False

        meta = dict(tx.transaction_metadata or {})
        meta.update(
            {
                "simulated": True,
                "is_renewal": is_renewal,
                "activated_starts_at": activated_start.isoformat(),
                "activated_ends_at": activated_end.isoformat(),
            }
        )
        tx.status = "successful"
        tx.paid_at = current_time
        tx.subscription_id = target_sub.id
        tx.transaction_metadata = meta
        db.commit()
    except SubscriptionDomainError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.refresh(tx)
    status_snapshot = get_user_subscription_status(db, user.id, now=current_time)
    return tx, status_snapshot, False


def cancel_simulated_checkout(
    db: Session,
    user: User,
    checkout_id: uuid.UUID,
) -> PaymentTransaction:
    """Cancel a pending simulated checkout owned by the user."""
    now = datetime.now(timezone.utc)
    _acquire_user_subscription_lock(db, user.id)

    tx = db.scalar(
        select(PaymentTransaction)
        .where(PaymentTransaction.id == checkout_id)
        .with_for_update()
    )
    if tx is None or tx.user_id != user.id:
        raise SubscriptionDomainError(
            "চেকআউট সেশনটি পাওয়া যায়নি।",
            code="checkout_not_found",
            status_code=404,
        )

    if tx.status == "successful":
        raise SubscriptionDomainError(
            "সম্পন্ন হওয়া চেকআউট বাতিল করা যাবে না।",
            code="checkout_already_completed",
            status_code=409,
        )

    if tx.status == "expired" or (
        tx.status == "pending"
        and tx.checkout_expires_at is not None
        and tx.checkout_expires_at <= now
    ):
        tx.status = "expired"
        db.commit()
        raise SubscriptionDomainError(
            "চেকআউট সেশনের মেয়াদ ইতিমধ্যেই শেষ হয়েছে।",
            code="checkout_expired",
            status_code=410,
        )

    if tx.status == "pending":
        tx.status = "cancelled"
        db.commit()
        db.refresh(tx)

    return tx


def cancel_active_subscription(
    db: Session,
    user_id: uuid.UUID,
    *,
    now: datetime | None = None,
) -> UserSubscriptionStatus:
    """Schedule cancellation at period end while preserving Pro access until ends_at."""
    current_time = now or datetime.now(timezone.utc)
    _acquire_user_subscription_lock(db, user_id)

    settled = _settle_expired_active_subscription(db, user_id, current_time)
    active_sub = _get_unexpired_active_subscription(
        db, user_id, current_time, for_update=True
    )
    if active_sub is None:
        if settled:
            db.commit()
        raise SubscriptionDomainError(
            "বাতিল করার মতো কোনো সক্রিয় প্রো সাবস্ক্রিপশন নেই।",
            code="no_active_subscription",
            status_code=409,
        )

    if not active_sub.cancel_at_period_end:
        active_sub.cancel_at_period_end = True
        active_sub.cancelled_at = active_sub.cancelled_at or current_time
        db.commit()
    elif settled:
        db.commit()

    return get_user_subscription_status(db, user_id, now=current_time)


def list_user_transactions(
    db: Session,
    user_id: uuid.UUID,
) -> list[PaymentTransaction]:
    """Return user's subscription transactions ordered newest first."""
    now = datetime.now(timezone.utc)
    _acquire_user_subscription_lock(db, user_id)
    settled = _settle_expired_active_subscription(db, user_id, now)
    expired = _expire_stale_pending_checkouts(db, user_id, now)
    if settled or expired:
        db.commit()

    return list(
        db.scalars(
            select(PaymentTransaction)
            .where(PaymentTransaction.user_id == user_id)
            .order_by(PaymentTransaction.created_at.desc())
        ).all()
    )
