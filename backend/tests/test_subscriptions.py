"""Integration and unit tests for PreliPath Pro subscriptions and simulated checkout."""

from collections.abc import Generator
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.core.security import hash_password
from app.db.database import get_engine
from app.db.dependencies import get_db
from app.main import app
from app.models.subscription import PaymentTransaction, Subscription
from app.models.user import User
from app.services.subscription import (
    add_billing_duration,
    add_calendar_months,
    confirm_simulated_checkout,
    get_user_subscription_status,
)


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Isolated PostgreSQL transaction rolled back after each test."""
    engine = get_engine()
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """FastAPI TestClient backed by rolled-back PostgreSQL session."""
    rate_limiter.reset(db_session)

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        rate_limiter.reset(db_session)


def _create_verified_user_and_token(
    client: TestClient,
    db_session: Session,
    email: str,
    *,
    full_name: str = "Subscription Tester",
) -> tuple[User, str]:
    user = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password("ValidPass123!"),
        role="student",
        target_bcs_batch="৫০তম বিসিএস",
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "ValidPass123!"},
    )
    assert login_res.status_code == 200
    return user, login_res.json()["access_token"]


def test_calendar_duration_calculations() -> None:
    """Monthly and yearly durations follow exact UTC calendar boundaries."""
    jan_31 = datetime(2027, 1, 31, 10, 30, 0, tzinfo=timezone.utc)
    feb_end = add_calendar_months(jan_31, 1)
    assert feb_end == datetime(2027, 2, 28, 10, 30, 0, tzinfo=timezone.utc)

    leap_day = datetime(2024, 2, 29, 8, 0, 0, tzinfo=timezone.utc)
    next_year = add_billing_duration(leap_day, "yearly")
    assert next_year == datetime(2025, 2, 28, 8, 0, 0, tzinfo=timezone.utc)

    apr_15 = datetime(2027, 4, 15, 12, 0, 0, tzinfo=timezone.utc)
    assert add_billing_duration(apr_15, "monthly") == datetime(
        2027, 5, 15, 12, 0, 0, tzinfo=timezone.utc
    )
    assert add_billing_duration(apr_15, "yearly") == datetime(
        2028, 4, 15, 12, 0, 0, tzinfo=timezone.utc
    )


def test_plans_catalog_and_free_default_for_new_and_google_users(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """New email and Google users default to Free; plans endpoint returns configured catalog."""
    r_plans = client.get("/api/v1/subscriptions/plans")
    assert r_plans.status_code == 200
    catalog = r_plans.json()
    assert catalog["is_demo_pricing"] is True
    plan_codes = {item["code"] for item in catalog["plans"]}
    assert plan_codes == {"FREE", "PRO"}
    pro_plan = next(item for item in catalog["plans"] if item["code"] == "PRO")
    cycles = {opt["billing_cycle"]: opt for opt in pro_plan["billing_options"]}
    assert set(cycles.keys()) == {"monthly", "yearly"}
    assert Decimal(cycles["monthly"]["price"]) == settings.pro_monthly_price
    assert Decimal(cycles["yearly"]["price"]) == settings.pro_yearly_price

    # Email user without subscription rows resolves to Free
    _user, token = _create_verified_user_and_token(
        client, db_session, "free.email@gmail.com"
    )
    r_me = client.get(
        "/api/v1/subscriptions/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r_me.status_code == 200
    assert r_me.json()["effective_plan"] == "free"
    assert r_me.json()["is_pro"] is False
    assert r_me.json()["subscription"] is None

    # Google-registered user also resolves to Free
    monkeypatch.setattr(
        "app.services.auth.google_service.settings",
        replace(settings, google_client_id="test-google-client-id"),
    )
    monkeypatch.setattr(
        "app.services.auth.google_service.google_id_token.verify_oauth2_token",
        lambda *_a, **_kw: {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-sub-test",
            "email": "free.google@gmail.com",
            "email_verified": True,
            "name": "Google Free",
        },
    )
    r_google = client.post(
        "/api/v1/auth/google",
        json={"id_token": "valid.google.jwt.subtest"},
    )
    assert r_google.status_code == 200
    g_token = r_google.json()["access_token"]
    r_g_me = client.get(
        "/api/v1/subscriptions/me",
        headers={"Authorization": f"Bearer {g_token}"},
    )
    assert r_g_me.status_code == 200
    assert r_g_me.json()["effective_plan"] == "free"


def test_pro_activation_calendar_end_renewal_cancellation_and_expiration(
    client: TestClient,
    db_session: Session,
) -> None:
    """Verify full lifecycle: monthly activation, active renewal extension, cancel, expiry, repurchase."""
    user, token = _create_verified_user_and_token(
        client, db_session, "lifecycle.pro@gmail.com"
    )
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Create monthly checkout (ignores spoofed client price/amount)
    r_chk_1 = client.post(
        "/api/v1/subscriptions/checkout",
        headers=headers,
        json={
            "plan_code": "PRO",
            "billing_cycle": "monthly",
            "amount": 1,
            "price": 0,
        },
    )
    assert r_chk_1.status_code == 201
    chk1 = r_chk_1.json()
    assert Decimal(chk1["amount"]) == settings.pro_monthly_price
    assert chk1["payment_method"] == "simulation"
    assert chk1["status"] == "pending"

    # 2. Confirm checkout activates Pro for 1 calendar month
    r_conf_1 = client.post(
        f"/api/v1/subscriptions/checkout/{chk1['id']}/confirm",
        headers=headers,
    )
    assert r_conf_1.status_code == 200
    conf1 = r_conf_1.json()
    assert conf1["already_completed"] is False
    assert conf1["subscription_status"]["effective_plan"] == "pro"
    assert conf1["subscription_status"]["is_pro"] is True

    sub1_data = conf1["subscription_status"]["subscription"]
    sub1_start = datetime.fromisoformat(sub1_data["starts_at"])
    sub1_end = datetime.fromisoformat(sub1_data["ends_at"])
    assert sub1_end == add_billing_duration(sub1_start, "monthly")

    # Repeated confirmation is idempotent and does NOT extend or duplicate
    r_conf_repeat = client.post(
        f"/api/v1/subscriptions/checkout/{chk1['id']}/confirm",
        headers=headers,
    )
    assert r_conf_repeat.status_code == 200
    assert r_conf_repeat.json()["already_completed"] is True
    assert r_conf_repeat.json()["subscription_status"]["subscription"]["ends_at"] == sub1_data["ends_at"]

    # 3. Cancel active Pro -> cancel_at_period_end=True, Pro access remains active until end date
    r_cancel_sub = client.post("/api/v1/subscriptions/me/cancel", headers=headers)
    assert r_cancel_sub.status_code == 200
    cancelled_status = r_cancel_sub.json()["subscription_status"]
    assert cancelled_status["effective_plan"] == "pro"
    assert cancelled_status["is_pro"] is True
    assert cancelled_status["subscription"]["cancel_at_period_end"] is True
    assert cancelled_status["subscription"]["cancelled_at"] is not None

    # 4. Renew with yearly while Pro is still active -> extends existing period from sub1_end
    r_chk_2 = client.post(
        "/api/v1/subscriptions/checkout",
        headers=headers,
        json={"plan_code": "PRO", "billing_cycle": "yearly"},
    )
    assert r_chk_2.status_code == 201
    chk2 = r_chk_2.json()
    assert Decimal(chk2["amount"]) == settings.pro_yearly_price
    assert chk2["is_renewal"] is True

    r_conf_2 = client.post(
        f"/api/v1/subscriptions/checkout/{chk2['id']}/confirm",
        headers=headers,
    )
    assert r_conf_2.status_code == 200
    sub2_data = r_conf_2.json()["subscription_status"]["subscription"]
    assert sub2_data["id"] == sub1_data["id"]
    assert datetime.fromisoformat(sub2_data["ends_at"]) == add_billing_duration(
        sub1_end, "yearly"
    )
    assert sub2_data["billing_cycle"] == "yearly"
    assert sub2_data["cancel_at_period_end"] is False

    # Still only 1 active Subscription row, but 2 separate completed transactions
    active_subs = db_session.scalars(
        select(Subscription).where(
            Subscription.user_id == user.id, Subscription.status == "active"
        )
    ).all()
    assert len(active_subs) == 1

    # 5. Simulate expiration -> backend resolves effective plan to Free and marks DB row expired
    past_now = datetime.now(timezone.utc)
    active_subs[0].starts_at = past_now - timedelta(days=365)
    active_subs[0].expires_at = past_now - timedelta(seconds=5)
    db_session.commit()

    r_expired_me = client.get("/api/v1/subscriptions/me", headers=headers)
    assert r_expired_me.status_code == 200
    exp_body = r_expired_me.json()
    assert exp_body["effective_plan"] == "free"
    assert exp_body["is_pro"] is False
    assert exp_body["subscription"]["status"] == "expired"
    assert exp_body["subscription"]["id"] == sub1_data["id"]

    # Central entitlement function resolves identically
    entitlement = get_user_subscription_status(db_session, user.id)
    assert entitlement.effective_plan == "free"
    assert entitlement.is_pro is False

    # 6. Repurchasing after expiration creates a NEW Subscription period from now
    r_chk_3 = client.post(
        "/api/v1/subscriptions/checkout",
        headers=headers,
        json={"plan_code": "PRO", "billing_cycle": "monthly"},
    )
    assert r_chk_3.status_code == 201
    r_conf_3 = client.post(
        f"/api/v1/subscriptions/checkout/{r_chk_3.json()['id']}/confirm",
        headers=headers,
    )
    assert r_conf_3.status_code == 200
    sub3_data = r_conf_3.json()["subscription_status"]["subscription"]
    assert sub3_data["id"] != sub1_data["id"]
    assert r_conf_3.json()["subscription_status"]["effective_plan"] == "pro"

    all_subs = db_session.scalars(
        select(Subscription).where(Subscription.user_id == user.id)
    ).all()
    assert len(all_subs) == 2
    assert {s.status for s in all_subs} == {"expired", "active"}


def test_checkout_security_expiry_cancellation_isolation_and_rollback(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify auth, ownership, checkout cancellation/expiry, transaction isolation, and atomic rollback."""
    # Unauthenticated access rejected with 401
    assert client.get("/api/v1/subscriptions/me").status_code == 401
    assert client.get("/api/v1/subscriptions/me/transactions").status_code == 401
    assert (
        client.post(
            "/api/v1/subscriptions/checkout",
            json={"plan_code": "PRO", "billing_cycle": "monthly"},
        ).status_code
        == 401
    )
    assert client.post("/api/v1/subscriptions/me/cancel").status_code == 401

    user_a, token_a = _create_verified_user_and_token(
        client, db_session, "owner.a@gmail.com"
    )
    user_b, token_b = _create_verified_user_and_token(
        client, db_session, "other.b@gmail.com"
    )
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # Owner A creates pending checkout; User B cannot view, confirm, or cancel it
    chk_pending = client.post(
        "/api/v1/subscriptions/checkout",
        headers=headers_a,
        json={"plan_code": "PRO", "billing_cycle": "monthly"},
    ).json()
    chk_id = chk_pending["id"]

    assert client.get(f"/api/v1/subscriptions/checkout/{chk_id}", headers=headers_b).status_code == 404
    assert client.post(f"/api/v1/subscriptions/checkout/{chk_id}/confirm", headers=headers_b).status_code == 404
    assert client.post(f"/api/v1/subscriptions/checkout/{chk_id}/cancel", headers=headers_b).status_code == 404

    # Cancel pending checkout -> cannot confirm afterwards
    r_cancel_chk = client.post(
        f"/api/v1/subscriptions/checkout/{chk_id}/cancel",
        headers=headers_a,
    )
    assert r_cancel_chk.status_code == 200
    assert r_cancel_chk.json()["status"] == "cancelled"

    r_confirm_cancelled = client.post(
        f"/api/v1/subscriptions/checkout/{chk_id}/confirm",
        headers=headers_a,
    )
    assert r_confirm_cancelled.status_code == 409
    assert r_confirm_cancelled.json()["code"] == "checkout_cancelled"

    # Expired checkout cannot be confirmed
    chk_exp = client.post(
        "/api/v1/subscriptions/checkout",
        headers=headers_a,
        json={"plan_code": "PRO", "billing_cycle": "yearly"},
    ).json()
    exp_tx = db_session.get(PaymentTransaction, uuid.UUID(chk_exp["id"]))
    assert exp_tx is not None
    exp_tx.checkout_expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db_session.commit()

    r_confirm_expired = client.post(
        f"/api/v1/subscriptions/checkout/{chk_exp['id']}/confirm",
        headers=headers_a,
    )
    assert r_confirm_expired.status_code == 410
    assert r_confirm_expired.json()["code"] == "checkout_expired"

    # Pending + successful checkouts for transaction history state check
    chk_still_pending = client.post(
        "/api/v1/subscriptions/checkout",
        headers=headers_a,
        json={"plan_code": "PRO", "billing_cycle": "monthly"},
    ).json()
    chk_done = client.post(
        "/api/v1/subscriptions/checkout",
        headers=headers_a,
        json={"plan_code": "PRO", "billing_cycle": "monthly"},
    ).json()
    assert (
        client.post(
            f"/api/v1/subscriptions/checkout/{chk_done['id']}/confirm",
            headers=headers_a,
        ).status_code
        == 200
    )

    # Transaction history lists completed, pending, cancelled, and expired cleanly and is user-isolated
    r_tx_a = client.get("/api/v1/subscriptions/me/transactions", headers=headers_a)
    assert r_tx_a.status_code == 200
    statuses_a = {item["status"] for item in r_tx_a.json()["transactions"]}
    assert statuses_a == {"successful", "pending", "cancelled", "expired"}
    assert all(item["is_simulated"] is True for item in r_tx_a.json()["transactions"])

    r_tx_b = client.get("/api/v1/subscriptions/me/transactions", headers=headers_b)
    assert r_tx_b.status_code == 200
    assert r_tx_b.json()["transactions"] == []

    # DB failure during confirmation rolls back atomically (no dangling subscription or partial tx)
    chk_fail = client.post(
        "/api/v1/subscriptions/checkout",
        headers=headers_b,
        json={"plan_code": "PRO", "billing_cycle": "monthly"},
    ).json()

    original_flush = db_session.flush

    def failing_flush(*args: object, **kwargs: object) -> None:
        raise OperationalError("INSERT", {}, Exception("simulated DB write error"))

    monkeypatch.setattr(db_session, "flush", failing_flush)
    with pytest.raises(OperationalError):
        confirm_simulated_checkout(db_session, user_b, uuid.UUID(chk_fail["id"]))
    monkeypatch.setattr(db_session, "flush", original_flush)

    tx_after_fail = db_session.get(PaymentTransaction, uuid.UUID(chk_fail["id"]))
    assert tx_after_fail is not None
    assert tx_after_fail.status == "pending"
    assert tx_after_fail.subscription_id is None
    assert (
        db_session.scalar(
            select(Subscription).where(Subscription.user_id == user_b.id)
        )
        is None
    )
    assert chk_still_pending["id"]
    assert user_a.id != user_b.id
