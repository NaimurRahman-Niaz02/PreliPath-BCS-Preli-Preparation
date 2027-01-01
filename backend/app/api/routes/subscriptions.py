"""FastAPI routes for subscription catalog, status, simulated checkout, and history."""

from datetime import datetime
import uuid

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_active_user
from app.core.config import settings
from app.db.dependencies import get_db
from app.models.subscription import PaymentTransaction, Subscription
from app.models.user import User
from app.schemas.subscription import (
    BillingOptionPublic,
    CheckoutConfirmResponse,
    CheckoutCreateRequest,
    CheckoutSessionResponse,
    PlanPublic,
    PlansCatalogResponse,
    SubscriptionCancelResponse,
    SubscriptionPeriodPublic,
    SubscriptionStatusResponse,
    TransactionHistoryResponse,
    TransactionPublic,
)
from app.services.subscription import (
    SubscriptionDomainError,
    UserSubscriptionStatus,
    cancel_active_subscription,
    cancel_simulated_checkout,
    confirm_simulated_checkout,
    create_simulated_checkout,
    get_checkout_session,
    get_plan_catalog,
    get_user_subscription_status,
    list_user_transactions,
)

router = APIRouter(prefix="/subscriptions", tags=["Subscriptions"])


def _domain_error_response(error: SubscriptionDomainError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status_code,
        content={
            "status": error.code,
            "code": error.code,
            "message": error.message,
        },
    )


def _serialize_subscription_period(
    sub: Subscription | None,
    *,
    remaining_seconds: int | None = None,
    remaining_days: int | None = None,
) -> SubscriptionPeriodPublic | None:
    if sub is None:
        return None
    return SubscriptionPeriodPublic(
        id=sub.id,
        plan_code=sub.plan_code_snapshot,
        plan_name=sub.plan_name_snapshot,
        billing_cycle=sub.billing_cycle,
        status=sub.status,
        starts_at=sub.starts_at,
        ends_at=sub.expires_at,
        cancel_at_period_end=sub.cancel_at_period_end,
        cancelled_at=sub.cancelled_at,
        amount_paid=sub.amount_paid,
        currency=sub.currency,
        remaining_seconds=remaining_seconds,
        remaining_days=remaining_days,
    )


def _serialize_status(snapshot: UserSubscriptionStatus) -> SubscriptionStatusResponse:
    return SubscriptionStatusResponse(
        effective_plan=snapshot.effective_plan,
        effective_plan_name=snapshot.effective_plan_name,
        effective_plan_name_bn=snapshot.effective_plan_name_bn,
        is_pro=snapshot.is_pro,
        subscription=_serialize_subscription_period(
            snapshot.subscription,
            remaining_seconds=snapshot.remaining_seconds,
            remaining_days=snapshot.remaining_days,
        ),
        simulated_checkout_enabled=snapshot.simulated_checkout_enabled,
    )


def _serialize_checkout(
    tx: PaymentTransaction,
    *,
    est_start: datetime | None,
    est_end: datetime | None,
    is_renewal: bool,
) -> CheckoutSessionResponse:
    return CheckoutSessionResponse(
        id=tx.id,
        transaction_reference=tx.transaction_reference,
        plan_code=tx.plan_code,
        billing_cycle=tx.billing_cycle or "monthly",
        amount=tx.amount,
        currency=tx.currency,
        status=tx.status,
        payment_method=tx.payment_method,
        is_simulated=tx.payment_method in {"simulation", "simulated"},
        is_renewal=is_renewal,
        estimated_starts_at=est_start,
        estimated_ends_at=est_end,
        checkout_expires_at=tx.checkout_expires_at,
        completed_at=tx.paid_at,
        created_at=tx.created_at,
    )


@router.get(
    "/plans",
    response_model=PlansCatalogResponse,
    summary="List available subscription plans and configured billing options",
)
def read_subscription_plans() -> PlansCatalogResponse:
    """Return centralized Free and Pro plans with configured prices."""
    plans = [
        PlanPublic(
            code=item.code,
            name=item.name,
            name_bn=item.name_bn,
            badge_bn=item.badge_bn,
            description_bn=item.description_bn,
            is_default_free=item.is_default_free,
            billing_options=[
                BillingOptionPublic(
                    billing_cycle=opt.billing_cycle,
                    label=opt.label,
                    label_bn=opt.label_bn,
                    duration_months=opt.duration_months,
                    duration_label_bn=opt.duration_label_bn,
                    price=opt.price,
                    currency=opt.currency,
                )
                for opt in item.billing_options
            ],
            notes_bn=list(item.notes_bn),
        )
        for item in get_plan_catalog()
    ]
    return PlansCatalogResponse(
        plans=plans,
        simulated_checkout_enabled=settings.simulated_checkout_enabled,
        is_demo_pricing=True,
    )


@router.get(
    "/me",
    response_model=SubscriptionStatusResponse,
    summary="Get authenticated user's resolved subscription status",
)
def read_my_subscription(
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> SubscriptionStatusResponse:
    """Resolve active Free or Pro plan using PostgreSQL and server time."""
    snapshot = get_user_subscription_status(db, current_user.id)
    return _serialize_status(snapshot)


@router.get(
    "/me/transactions",
    response_model=TransactionHistoryResponse,
    summary="List authenticated user's subscription transaction history",
)
def read_my_transactions(
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> TransactionHistoryResponse:
    """Return the authenticated user's simulated checkout/payment history."""
    rows = list_user_transactions(db, current_user.id)
    return TransactionHistoryResponse(
        transactions=[
            TransactionPublic(
                id=row.id,
                transaction_reference=row.transaction_reference,
                subscription_id=row.subscription_id,
                plan_code=row.plan_code,
                billing_cycle=row.billing_cycle,
                amount=row.amount,
                currency=row.currency,
                status=row.status,
                payment_method=row.payment_method,
                is_simulated=row.payment_method in {"simulation", "simulated"},
                checkout_expires_at=row.checkout_expires_at,
                completed_at=row.paid_at,
                created_at=row.created_at,
            )
            for row in rows
        ]
    )


@router.post(
    "/checkout",
    status_code=status.HTTP_201_CREATED,
    response_model=CheckoutSessionResponse,
    summary="Create a pending simulated Pro checkout session",
)
def start_checkout(
    payload: CheckoutCreateRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> JSONResponse:
    """Create a pending checkout with server-side price calculation."""
    try:
        tx, est_start, est_end, is_renewal = create_simulated_checkout(
            db,
            current_user,
            plan_code=payload.plan_code,
            billing_cycle=payload.billing_cycle,
        )
        return JSONResponse(
            status_code=status.HTTP_201_CREATED,
            content=_serialize_checkout(
                tx,
                est_start=est_start,
                est_end=est_end,
                is_renewal=is_renewal,
            ).model_dump(mode="json"),
        )
    except SubscriptionDomainError as exc:
        return _domain_error_response(exc)


@router.get(
    "/checkout/{checkout_id}",
    response_model=CheckoutSessionResponse,
    summary="Inspect an owned simulated checkout session",
)
def read_checkout(
    checkout_id: uuid.UUID,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> JSONResponse:
    """Return details for a checkout owned by the current user."""
    try:
        tx, est_start, est_end, is_renewal = get_checkout_session(
            db, current_user.id, checkout_id
        )
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content=_serialize_checkout(
                tx,
                est_start=est_start,
                est_end=est_end,
                is_renewal=is_renewal,
            ).model_dump(mode="json"),
        )
    except SubscriptionDomainError as exc:
        return _domain_error_response(exc)


@router.post(
    "/checkout/{checkout_id}/confirm",
    response_model=CheckoutConfirmResponse,
    summary="Confirm simulated payment and activate or extend Pro subscription",
)
def confirm_checkout(
    checkout_id: uuid.UUID,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> JSONResponse:
    """Idempotently confirm an unexpired pending checkout and grant Pro."""
    try:
        tx, snapshot, already_completed = confirm_simulated_checkout(
            db, current_user, checkout_id
        )
        meta = tx.transaction_metadata or {}
        raw_start = meta.get("activated_starts_at") or meta.get("preview_starts_at")
        raw_end = meta.get("activated_ends_at") or meta.get("preview_ends_at")
        checkout_payload = _serialize_checkout(
            tx,
            est_start=datetime.fromisoformat(raw_start) if raw_start else None,
            est_end=datetime.fromisoformat(raw_end) if raw_end else None,
            is_renewal=bool(meta.get("is_renewal", False)),
        )
        message = (
            "এই সিমুলেটেড চেকআউটটি ইতিমধ্যেই সম্পন্ন হয়েছে।"
            if already_completed
            else "সিমুলেটেড পেমেন্ট সফল হয়েছে! আপনার প্রো সাবস্ক্রিপশন এখন সক্রিয়।"
        )
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content=CheckoutConfirmResponse(
                already_completed=already_completed,
                message=message,
                checkout=checkout_payload,
                subscription_status=_serialize_status(snapshot),
            ).model_dump(mode="json"),
        )
    except SubscriptionDomainError as exc:
        return _domain_error_response(exc)


@router.post(
    "/checkout/{checkout_id}/cancel",
    response_model=CheckoutSessionResponse,
    summary="Cancel a pending simulated checkout session",
)
def cancel_checkout(
    checkout_id: uuid.UUID,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> JSONResponse:
    """Mark an owned pending checkout as cancelled."""
    try:
        tx = cancel_simulated_checkout(db, current_user, checkout_id)
        meta = tx.transaction_metadata or {}
        raw_start = meta.get("preview_starts_at")
        raw_end = meta.get("preview_ends_at")
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content=_serialize_checkout(
                tx,
                est_start=datetime.fromisoformat(raw_start) if raw_start else None,
                est_end=datetime.fromisoformat(raw_end) if raw_end else None,
                is_renewal=bool(meta.get("is_renewal", False)),
            ).model_dump(mode="json"),
        )
    except SubscriptionDomainError as exc:
        return _domain_error_response(exc)


@router.post(
    "/me/cancel",
    response_model=SubscriptionCancelResponse,
    summary="Cancel active Pro subscription at period end",
)
def cancel_my_subscription(
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> JSONResponse:
    """Set cancel_at_period_end=true while keeping Pro active until ends_at."""
    try:
        snapshot = cancel_active_subscription(db, current_user.id)
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content=SubscriptionCancelResponse(
                message="বাতিল নির্ধারিত হয়েছে। বর্তমান মেয়াদ শেষ হওয়া পর্যন্ত প্রো অ্যাক্সেস সক্রিয় থাকবে।",
                subscription_status=_serialize_status(snapshot),
            ).model_dump(mode="json"),
        )
    except SubscriptionDomainError as exc:
        return _domain_error_response(exc)
