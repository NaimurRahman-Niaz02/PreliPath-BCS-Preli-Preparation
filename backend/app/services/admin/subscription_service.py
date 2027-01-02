"""Administrator subscription, simulated transaction, and entitlement management."""

from __future__ import annotations

from datetime import datetime, timezone
import math
from typing import Any
import uuid

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.subscription import (
    PaymentTransaction,
    PlanEntitlement,
    Subscription,
    SubscriptionPlan,
)
from app.models.user import User
from app.services.admin.audit_service import AdminDomainError, record_admin_audit
from app.services.subscription import get_pro_billing_option

ALLOWED_ACCESS_MODES: frozenset[str] = frozenset(
    {"enabled", "limited", "disabled", "unconfigured"}
)
ALLOWED_LIMIT_PERIODS: frozenset[str] = frozenset({"day", "month", "lifetime", "none"})


def _get_subscription_overview_counts(db: Session, now_utc: datetime) -> dict[str, Any]:
    total_users = int(db.scalar(select(func.count(User.id))) or 0)
    active_pro_sq = (
        select(Subscription.user_id)
        .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
        .where(
            SubscriptionPlan.code == "PRO",
            Subscription.status == "active",
            Subscription.starts_at <= now_utc,
            (Subscription.expires_at.is_(None) | (Subscription.expires_at > now_utc)),
        )
        .distinct()
    )
    active_pro_subscribers = int(
        db.scalar(select(func.count()).select_from(active_pro_sq.subquery())) or 0
    )
    free_users = max(0, total_users - active_pro_subscribers)

    sub_counts = db.execute(
        select(
            func.count(case((Subscription.status == "expired", Subscription.id))).label(
                "expired"
            ),
            func.count(
                case(
                    (
                        (Subscription.status == "active")
                        & (Subscription.cancel_at_period_end.is_(True)),
                        Subscription.id,
                    )
                )
            ).label("cancel_at_period_end"),
        )
    ).one()

    tx_counts = db.execute(
        select(
            func.count(case((PaymentTransaction.status == "pending", PaymentTransaction.id))).label(
                "pending"
            ),
            func.count(
                case((PaymentTransaction.status == "successful", PaymentTransaction.id))
            ).label("successful"),
            func.count(case((PaymentTransaction.status == "failed", PaymentTransaction.id))).label(
                "failed"
            ),
        )
    ).one()

    return {
        "free_users": free_users,
        "active_pro_subscribers": active_pro_subscribers,
        "expired_subscriptions": int(sub_counts.expired or 0),
        "cancel_at_period_end_subscriptions": int(sub_counts.cancel_at_period_end or 0),
        "pending_transactions": int(tx_counts.pending or 0),
        "successful_transactions": int(tx_counts.successful or 0),
        "failed_transactions": int(tx_counts.failed or 0),
        "payments_are_simulated": True,
    }


def list_admin_subscriptions(
    db: Session,
    *,
    q: str | None = None,
    plan_code: str | None = None,
    status: str | None = None,
    billing_cycle: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """Return subscription overview KPIs alongside paginated user subscriptions."""
    now_utc = datetime.now(timezone.utc)
    stmt = (
        select(Subscription)
        .options(joinedload(Subscription.user))
        .join(User, User.id == Subscription.user_id)
    )
    count_stmt = select(func.count(Subscription.id)).join(
        User, User.id == Subscription.user_id
    )

    conditions = []
    if q and q.strip():
        pat = f"%{q.strip()}%"
        conditions.append(or_(User.full_name.ilike(pat), User.email.ilike(pat)))
    if plan_code and plan_code.strip():
        conditions.append(func.upper(Subscription.plan_code_snapshot) == plan_code.strip().upper())
    if status and status.strip():
        conditions.append(Subscription.status == status.strip())
    if billing_cycle and billing_cycle.strip():
        conditions.append(Subscription.billing_cycle == billing_cycle.strip())

    for cond in conditions:
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total_items = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    offset = (page - 1) * page_size

    rows = list(
        db.scalars(
            stmt.order_by(Subscription.created_at.desc()).offset(offset).limit(page_size)
        ).all()
    )

    return {
        "overview": _get_subscription_overview_counts(db, now_utc),
        "items": [
            {
                "id": sub.id,
                "user_id": sub.user_id,
                "user_name": sub.user.full_name if sub.user else "Unknown",
                "user_email": sub.user.email if sub.user else "",
                "plan_code": sub.plan_code_snapshot,
                "plan_name": sub.plan_name_snapshot,
                "billing_cycle": sub.billing_cycle,
                "status": sub.status,
                "amount_paid": float(sub.amount_paid),
                "currency": sub.currency,
                "starts_at": sub.starts_at,
                "expires_at": sub.expires_at,
                "cancel_at_period_end": sub.cancel_at_period_end,
                "cancelled_at": sub.cancelled_at,
                "created_at": sub.created_at,
            }
            for sub in rows
        ],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
    }


def list_admin_transactions(
    db: Session,
    *,
    q: str | None = None,
    plan_code: str | None = None,
    payment_status: str | None = None,
    billing_cycle: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """Return paginated simulated payment transactions clearly marked as simulated."""
    stmt = (
        select(PaymentTransaction)
        .options(joinedload(PaymentTransaction.user))
        .join(User, User.id == PaymentTransaction.user_id)
    )
    count_stmt = select(func.count(PaymentTransaction.id)).join(
        User, User.id == PaymentTransaction.user_id
    )

    conditions = []
    if q and q.strip():
        pat = f"%{q.strip()}%"
        conditions.append(
            or_(
                User.full_name.ilike(pat),
                User.email.ilike(pat),
                PaymentTransaction.transaction_reference.ilike(pat),
            )
        )
    if plan_code and plan_code.strip():
        conditions.append(func.upper(PaymentTransaction.plan_code) == plan_code.strip().upper())
    if payment_status and payment_status.strip():
        conditions.append(PaymentTransaction.status == payment_status.strip())
    if billing_cycle and billing_cycle.strip():
        conditions.append(PaymentTransaction.billing_cycle == billing_cycle.strip())

    for cond in conditions:
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total_items = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    offset = (page - 1) * page_size

    rows = list(
        db.scalars(
            stmt.order_by(PaymentTransaction.created_at.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )

    return {
        "items": [
            {
                "id": tx.id,
                "user_id": tx.user_id,
                "user_name": tx.user.full_name if tx.user else "Unknown",
                "user_email": tx.user.email if tx.user else "",
                "transaction_reference": tx.transaction_reference,
                "plan_code": tx.plan_code,
                "billing_cycle": tx.billing_cycle,
                "payment_method": tx.payment_method,
                "is_simulated": tx.payment_method == "simulation",
                "amount": float(tx.amount),
                "currency": tx.currency,
                "status": tx.status,
                "created_at": tx.created_at,
                "paid_at": tx.paid_at,
                "checkout_expires_at": tx.checkout_expires_at,
            }
            for tx in rows
        ],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
    }


def list_admin_plan_entitlements(db: Session) -> dict[str, Any]:
    """List SubscriptionPlans alongside their PlanEntitlement rules."""
    plans = list(
        db.scalars(
            select(SubscriptionPlan)
            .options(selectinload(SubscriptionPlan.entitlements))
            .order_by(SubscriptionPlan.display_order.asc())
        ).all()
    )
    monthly_pro = float(get_pro_billing_option("monthly").price)
    yearly_pro = float(get_pro_billing_option("yearly").price)

    return {
        "plans": [
            {
                "id": p.id,
                "code": p.code,
                "name": p.name,
                "name_bn": p.name_bn,
                "monthly_price": monthly_pro if p.code == "PRO" else float(p.price or 0),
                "yearly_price": yearly_pro if p.code == "PRO" else float(p.price or 0),
                "currency": p.currency,
                "is_active": p.is_active,
                "entitlements": [
                    {
                        "id": ent.id,
                        "feature_code": ent.feature_code,
                        "access_mode": ent.access_mode,
                        "limit_value": ent.limit_value,
                        "limit_period": ent.limit_period,
                        "updated_at": ent.updated_at,
                    }
                    for ent in sorted(p.entitlements, key=lambda e: e.feature_code)
                ],
            }
            for p in plans
        ]
    }


def update_admin_entitlement(
    db: Session,
    *,
    actor: User,
    entitlement_id: uuid.UUID,
    access_mode: str,
    limit_value: int | None,
    limit_period: str | None,
) -> dict[str, Any]:
    """Update an existing PlanEntitlement enforcing PostgreSQL check constraints and audit logs."""
    entitlement = db.scalar(
        select(PlanEntitlement)
        .options(joinedload(PlanEntitlement.plan))
        .where(PlanEntitlement.id == entitlement_id)
    )
    if entitlement is None:
        raise AdminDomainError(
            "এনটাইটেলমেন্ট নিয়মটি পাওয়া যায়নি।",
            code="entitlement_not_found",
            status_code=404,
        )

    clean_mode = access_mode.strip().lower()
    if clean_mode not in ALLOWED_ACCESS_MODES:
        raise AdminDomainError(
            "অবৈধ access_mode নির্বাচন করা হয়েছে।",
            code="invalid_access_mode",
            status_code=422,
        )

    clean_period = limit_period.strip().lower() if limit_period else "none"
    if clean_period not in ALLOWED_LIMIT_PERIODS:
        raise AdminDomainError(
            "অবৈধ limit_period নির্বাচন করা হয়েছে।",
            code="invalid_limit_period",
            status_code=422,
        )

    if clean_mode == "limited":
        if limit_value is None or int(limit_value) <= 0:
            raise AdminDomainError(
                "সীমিত (limited) মোডের জন্য limit_value অবশ্যই শূন্যের চেয়ে বেশি হতে হবে।",
                code="invalid_limit_value",
                status_code=422,
            )
        if clean_period not in {"day", "month", "lifetime"}:
            raise AdminDomainError(
                "সীমিত (limited) মোডের জন্য সময়কাল day, month বা lifetime হতে হবে।",
                code="invalid_limited_period",
                status_code=422,
            )
        final_limit_value = int(limit_value)
        final_limit_period = clean_period
    else:
        if limit_value is not None:
            raise AdminDomainError(
                "অ-সীমিত (enabled/disabled/unconfigured) মোডে limit_value অবশ্যই খালি রাখতে হবে।",
                code="unexpected_limit_value",
                status_code=422,
            )
        if clean_period != "none":
            raise AdminDomainError(
                "এই মোডে limit_period অবশ্যই none হতে হবে।",
                code="unexpected_limit_period",
                status_code=422,
            )
        final_limit_value = None
        final_limit_period = "none"

    prev_snapshot = {
        "access_mode": entitlement.access_mode,
        "limit_value": entitlement.limit_value,
        "limit_period": entitlement.limit_period,
    }
    entitlement.access_mode = clean_mode
    entitlement.limit_value = final_limit_value
    entitlement.limit_period = final_limit_period

    record_admin_audit(
        db,
        actor=actor,
        action="plan_entitlement_updated",
        entity_type="plan_entitlement",
        entity_id=entitlement.id,
        details={
            "plan_code": entitlement.plan.code if entitlement.plan else None,
            "feature_code": entitlement.feature_code,
            "previous": prev_snapshot,
            "new": {
                "access_mode": clean_mode,
                "limit_value": final_limit_value,
                "limit_period": final_limit_period,
            },
        },
    )
    db.commit()
    db.refresh(entitlement)
    return {
        "id": entitlement.id,
        "feature_code": entitlement.feature_code,
        "access_mode": entitlement.access_mode,
        "limit_value": entitlement.limit_value,
        "limit_period": entitlement.limit_period,
        "updated_at": entitlement.updated_at,
    }
