"""Comprehensive backend authentication, security, AgentMail mock, and Google tests."""

from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime, timedelta, timezone
import importlib
import re
from types import SimpleNamespace
from urllib.parse import unquote

from agentmail.core.api_error import ApiError
import anyio
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_admin
from app.core.config import settings
from app.core.rate_limit import PostgreSQLRateLimiter, rate_limiter
from app.core.security import hash_opaque_token, hash_password
from app.db.database import get_engine, get_session_factory
from app.db.dependencies import get_db
from app.main import app
from app.models.authentication import (
    AuthAccount,
    AuthRateLimitEvent,
    AuthRefreshToken,
    AuthSession,
    PasswordResetToken,
    PendingRegistration,
)
from app.models.user import User
from app.services.auth import cleanup as cleanup_cli
from app.services.auth.session_service import (
    cleanup_expired_pending_registrations,
    cleanup_expired_rate_limit_events,
    run_auth_cleanup_cycle,
)
from app.services.email.agentmail_client import (
    AgentMailClient,
    EmailDeliveryError,
    EmailDeliveryResult,
    agentmail_client,
)
from app.services.email.email_service import (
    send_password_reset_email,
    send_verification_email,
)


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Isolated PostgreSQL transaction that rolls back after each test."""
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
def captured_emails(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, str]]:
    """Intercept AgentMail email sending so no real external emails are sent in tests."""
    sent: list[dict[str, str]] = []

    def fake_send(
        *,
        to_email: str,
        to_name: str | None = None,
        subject: str,
        html_content: str,
        text_content: str,
    ) -> EmailDeliveryResult:
        sent.append(
            {
                "to_email": to_email,
                "to_name": to_name or "",
                "subject": subject,
                "html_content": html_content,
                "text_content": text_content,
            }
        )
        return EmailDeliveryResult(
            provider="agentmail",
            message_id="mock-agentmail-message-id",
            inbox_id="naim-programmer@agentmail.to",
        )

    monkeypatch.setattr(agentmail_client, "send_transactional_email", fake_send)
    return sent


@pytest.fixture
def client(
    db_session: Session,
    captured_emails: list[dict[str, str]],
) -> Generator[TestClient, None, None]:
    """FastAPI TestClient backed by rolled-back PostgreSQL session and mocked AgentMail."""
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


def _extract_token_from_email(email_entry: dict[str, str], route_name: str) -> str:
    match = re.search(rf"/{route_name}\?token=([^\s\"'<]+)", email_entry["text_content"])
    assert match is not None, f"Token link for /{route_name} not found in email body"
    return unquote(match.group(1))


def _csrf_headers(client: TestClient) -> dict[str, str]:
    csrf_token = client.cookies.get(settings.csrf_cookie_name)
    headers = {"X-Requested-With": "XMLHttpRequest"}
    if csrf_token:
        headers["X-CSRF-Token"] = csrf_token
    return headers


def test_registration_pending_lifecycle_and_verification(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict[str, str]],
) -> None:
    """Register -> pending row only -> duplicate pending -> login pending -> verify -> logged in."""
    reg_payload = {
        "full_name": "Rahim Ahmed",
        "email": "  Rahim.Test@Gmail.com ",
        "target_bcs_batch": "৫০তম বিসিএস",
        "password": "StrongPass123!",
    }

    res1 = client.post("/api/v1/auth/register", json=reg_payload)
    assert res1.status_code == 202
    assert res1.json()["status"] == "verification_required"
    assert res1.json()["email"] == "rahim.test@gmail.com"
    assert "access_token" not in res1.json()
    assert len(captured_emails) == 1

    # Confirm NO user created yet, only pending_registrations with Argon2id + hashed token
    assert db_session.scalar(select(User).where(User.email == "rahim.test@gmail.com")) is None
    pending = db_session.scalar(
        select(PendingRegistration).where(
            PendingRegistration.email == "rahim.test@gmail.com"
        )
    )
    assert pending is not None
    assert pending.password_hash.startswith("$argon2id$")
    assert pending.password_hash != reg_payload["password"]

    raw_token = _extract_token_from_email(captured_emails[0], "verify-email")
    assert pending.verification_token_hash == hash_opaque_token(raw_token)
    assert pending.verification_token_hash != raw_token

    # Duplicate pending registration returns same verification_required and keeps original password
    original_hash = pending.password_hash
    res_dup = client.post(
        "/api/v1/auth/register",
        json={**reg_payload, "password": "DifferentPassword999!"},
    )
    assert res_dup.status_code == 202
    assert res_dup.json()["status"] == "verification_required"
    db_session.refresh(pending)
    assert pending.password_hash == original_hash

    # Login with pending email also returns verification_required
    res_login_pending = client.post(
        "/api/v1/auth/login",
        json={"email": "rahim.test@gmail.com", "password": "StrongPass123!"},
    )
    assert res_login_pending.status_code == 202
    assert res_login_pending.json()["status"] == "verification_required"

    # Resend inside cooldown returns 429 rate_limited
    res_cooldown = client.post(
        "/api/v1/auth/resend-verification",
        json={"email": "rahim.test@gmail.com"},
    )
    assert res_cooldown.status_code == 429
    assert res_cooldown.json()["code"] == "rate_limited"

    # Invalid token rejected
    res_bad_token = client.post(
        "/api/v1/auth/verify-email",
        json={"token": "completely_invalid_token_value"},
    )
    assert res_bad_token.status_code == 400
    assert res_bad_token.json()["code"] == "token_invalid"

    # Valid verification creates real user, deletes pending, sets HttpOnly cookie & returns JWT
    res_verify = client.post("/api/v1/auth/verify-email", json={"token": raw_token})
    assert res_verify.status_code == 200
    body = res_verify.json()
    assert body["status"] == "authenticated"
    assert body["access_token"]
    assert body["user"]["email"] == "rahim.test@gmail.com"
    assert body["user"]["role"] == "student"
    assert "refresh_token" not in body
    assert settings.refresh_cookie_name in client.cookies

    # Pending deleted and user persisted with email_verified_at
    assert (
        db_session.scalar(
            select(PendingRegistration).where(
                PendingRegistration.email == "rahim.test@gmail.com"
            )
        )
        is None
    )
    user = db_session.scalar(select(User).where(User.email == "rahim.test@gmail.com"))
    assert user is not None
    assert user.email_verified_at is not None

    # Repeated verification of same token is prevented
    res_reuse = client.post("/api/v1/auth/verify-email", json={"token": raw_token})
    assert res_reuse.status_code == 400

    # /auth/me succeeds with access token
    me_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "rahim.test@gmail.com"


def test_expired_pending_registration_cleanup_and_reregister(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict[str, str]],
) -> None:
    """Expired pending registrations are rejected, cleaned up, and email becomes reusable."""
    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Expired User",
            "email": "expired.user@gmail.com",
            "target_bcs_batch": "৫০তম বিসিএস",
            "password": "Password123!",
        },
    )
    assert res.status_code == 202
    raw_token = _extract_token_from_email(captured_emails[0], "verify-email")

    pending = db_session.scalar(
        select(PendingRegistration).where(
            PendingRegistration.email == "expired.user@gmail.com"
        )
    )
    assert pending is not None
    pending.expires_at = pending.created_at + timedelta(seconds=1)
    pending.created_at = pending.created_at - timedelta(hours=25)
    pending.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db_session.commit()

    # Clicking expired token deletes pending row and returns 410 token_expired
    res_verify = client.post("/api/v1/auth/verify-email", json={"token": raw_token})
    assert res_verify.status_code == 410
    assert res_verify.json()["code"] == "token_expired"
    assert (
        db_session.scalar(
            select(PendingRegistration).where(
                PendingRegistration.email == "expired.user@gmail.com"
            )
        )
        is None
    )

    # Fresh registration succeeds cleanly
    res_reregister = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Fresh User",
            "email": "expired.user@gmail.com",
            "target_bcs_batch": "৫০তম বিসিএস",
            "password": "NewPassword123!",
        },
    )
    assert res_reregister.status_code == 202

    # Also test scheduled cleanup helper
    pending2 = db_session.scalar(
        select(PendingRegistration).where(
            PendingRegistration.email == "expired.user@gmail.com"
        )
    )
    assert pending2 is not None
    pending2.created_at = datetime.now(timezone.utc) - timedelta(hours=26)
    pending2.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db_session.commit()
    removed = cleanup_expired_pending_registrations(db_session)
    assert removed >= 1


def test_agentmail_failure_keeps_pending_recoverable(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """If AgentMail fails, no User is created and pending row remains recoverable for retry."""
    def failing_send(**_kwargs: object) -> EmailDeliveryResult:
        raise EmailDeliveryError("AgentMail unavailable")

    monkeypatch.setattr(agentmail_client, "send_transactional_email", failing_send)

    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Retry User",
            "email": "agentmail.fail@gmail.com",
            "target_bcs_batch": "৫০তম বিসিএস",
            "password": "Password123!",
        },
    )
    assert res.status_code == 503
    assert res.json()["code"] == "email_delivery_failed"
    assert db_session.scalar(select(User).where(User.email == "agentmail.fail@gmail.com")) is None

    pending = db_session.scalar(
        select(PendingRegistration).where(
            PendingRegistration.email == "agentmail.fail@gmail.com"
        )
    )
    assert pending is not None
    assert pending.email_delivery_status == "failed"


def test_agentmail_client_unit_behavior_and_reusable_helpers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify AgentMailClient config validation, inbox resolution, SDK errors, async threadpool, and helpers."""
    am_mod = importlib.import_module("app.services.email.agentmail_client")
    local_client = AgentMailClient()

    # Missing API key rejected
    monkeypatch.setattr(
        am_mod,
        "settings",
        replace(
            settings,
            email_provider="agentmail",
            agentmail_api_key="",
            agentmail_inbox_id="naim-programmer@agentmail.to",
        ),
    )
    with pytest.raises(EmailDeliveryError, match="API key"):
        local_client.send_transactional_email(
            to_email="student@gmail.com",
            subject="Test",
            html_content="<p>Hi</p>",
            text_content="Hi",
        )

    # Valid config with mocked AgentMail SDK
    monkeypatch.setattr(
        am_mod,
        "settings",
        replace(
            settings,
            email_provider="agentmail",
            agentmail_api_key="am_test_dummy_key",
            agentmail_inbox_id="naim-programmer@agentmail.to",
        ),
    )

    # Invalid recipient rejected
    with pytest.raises(EmailDeliveryError, match="Invalid recipient"):
        local_client.send_transactional_email(
            to_email="not-an-email",
            subject="Test",
            html_content="<p>Hi</p>",
            text_content="Hi",
        )

    sent_calls: list[dict[str, object]] = []

    class FakeMessages:
        def __init__(self, fail_first_404: bool = False, raise_500: bool = False) -> None:
            self.fail_first_404 = fail_first_404
            self.raise_500 = raise_500

        def send(
            self,
            inbox_id: str,
            *,
            to: str,
            subject: str,
            text: str,
            html: str,
        ) -> SimpleNamespace:
            if self.raise_500:
                raise ApiError(status_code=500, body={"error": "Provider failure"})
            if self.fail_first_404 and inbox_id == "naim-programmer@agentmail.to":
                raise ApiError(status_code=404, body={"error": "Inbox not found"})
            sent_calls.append(
                {
                    "inbox_id": inbox_id,
                    "to": to,
                    "subject": subject,
                    "text": text,
                    "html": html,
                }
            )
            return SimpleNamespace(message_id="am_msg_123456", thread_id="am_thr_1")

    class FakeInboxes:
        def __init__(self, *, resolved_id: str = "naim-programmer@agentmail.to", fail_first_404: bool = False, raise_500: bool = False) -> None:
            self.messages = FakeMessages(fail_first_404=fail_first_404, raise_500=raise_500)
            self._resolved_id = resolved_id

        def get(self, inbox_id: str) -> SimpleNamespace:
            if self._resolved_id != inbox_id:
                raise ApiError(status_code=404, body={"error": "Not found by email"})
            return SimpleNamespace(
                inbox_id=self._resolved_id,
                email="naim-programmer@agentmail.to",
                display_name="PreliPath",
                status="active",
            )

        def list(self) -> SimpleNamespace:
            return SimpleNamespace(
                inboxes=[
                    SimpleNamespace(
                        inbox_id=self._resolved_id,
                        email="naim-programmer@agentmail.to",
                        display_name="PreliPath",
                        status="active",
                    )
                ]
            )

    # Provider error wrapped safely into EmailDeliveryError
    failing_sdk = SimpleNamespace(inboxes=FakeInboxes(raise_500=True))
    monkeypatch.setattr(local_client, "_get_client", lambda: failing_sdk)
    with pytest.raises(EmailDeliveryError):
        local_client.send_transactional_email(
            to_email="student@gmail.com",
            subject="Test",
            html_content="<p>Hi</p>",
            text_content="Hi",
        )

    # Inbox ID resolution fallback when AgentMail returns an internal ID different from email
    resolving_sdk = SimpleNamespace(
        inboxes=FakeInboxes(resolved_id="inbox_internal_99", fail_first_404=True)
    )
    monkeypatch.setattr(local_client, "_get_client", lambda: resolving_sdk)

    ver_res = send_verification_email(
        to_email="dynamic.student@example.com",
        full_name="Rahim Ahmed",
        verification_url="http://localhost:5173/verify-email?token=abc",
        client=local_client,
    )
    assert ver_res == EmailDeliveryResult(
        provider="agentmail",
        message_id="am_msg_123456",
        thread_id="am_thr_1",
        inbox_id="inbox_internal_99",
    )
    assert sent_calls[0]["inbox_id"] == "inbox_internal_99"
    assert sent_calls[0]["to"] == "dynamic.student@example.com"
    assert "PreliPath অ্যাকাউন্ট যাচাই করুন" in str(sent_calls[0]["subject"])
    assert "http://localhost:5173/verify-email?token=abc" in str(sent_calls[0]["text"])
    assert "http://localhost:5173/verify-email?token=abc" in str(sent_calls[0]["html"])

    rst_res = send_password_reset_email(
        to_email="reset.student@example.com",
        full_name="Rahim Ahmed",
        reset_url="http://localhost:5173/reset-password?token=xyz",
        client=local_client,
    )
    assert rst_res.message_id == "am_msg_123456"
    assert sent_calls[1]["to"] == "reset.student@example.com"
    assert "PreliPath পাসওয়ার্ড পরিবর্তন করুন" in str(sent_calls[1]["subject"])

    # Async threadpool execution
    async_res = anyio.run(
        lambda: local_client.send_transactional_email_async(
            to_email="async.student@example.com",
            subject="Async Test",
            html_content="<p>Async</p>",
            text_content="Async",
        )
    )
    assert async_res.message_id == "am_msg_123456"
    assert sent_calls[2]["to"] == "async.student@example.com"


def test_login_outcomes_and_refresh_rotation_reuse_logout(
    client: TestClient,
    db_session: Session,
) -> None:
    """Test login cases, refresh token rotation, reuse detection, logout, and logout-all."""
    active_user = User(
        full_name="Verified Student",
        email="student@prelipath.com",
        password_hash=hash_password("ValidPass123!"),
        role="student",
        target_bcs_batch="৫০তম বিসিএস",
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
    )
    inactive_user = User(
        full_name="Inactive Student",
        email="inactive@prelipath.com",
        password_hash=hash_password("ValidPass123!"),
        role="student",
        is_active=False,
        email_verified_at=datetime.now(timezone.utc),
    )
    google_only_user = User(
        full_name="Google Only",
        email="googleonly@prelipath.com",
        password_hash=None,
        role="student",
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
    )
    db_session.add_all([active_user, inactive_user, google_only_user])
    db_session.commit()

    # Unknown & wrong password return identical 401 invalid_credentials
    r_unknown = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@prelipath.com", "password": "ValidPass123!"},
    )
    r_wrong = client.post(
        "/api/v1/auth/login",
        json={"email": "student@prelipath.com", "password": "WrongPassword!"},
    )
    r_google_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "googleonly@prelipath.com", "password": "ValidPass123!"},
    )
    assert r_unknown.status_code == 401
    assert r_wrong.status_code == 401
    assert r_google_pw.status_code == 401
    assert r_unknown.json()["message"] == r_wrong.json()["message"]

    # Inactive user rejected with 403
    r_inactive = client.post(
        "/api/v1/auth/login",
        json={"email": "inactive@prelipath.com", "password": "ValidPass123!"},
    )
    assert r_inactive.status_code == 403
    assert r_inactive.json()["code"] == "account_inactive"

    # Successful login
    r_ok = client.post(
        "/api/v1/auth/login",
        json={"email": "student@prelipath.com", "password": "ValidPass123!"},
    )
    assert r_ok.status_code == 200
    token_1 = r_ok.json()["access_token"]
    old_refresh_cookie = client.cookies.get(settings.refresh_cookie_name)
    assert old_refresh_cookie

    # CSRF check rejects missing/mismatched X-CSRF-Token when CSRF cookie is present
    r_bad_csrf = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": "wrong-csrf-token"},
    )
    assert r_bad_csrf.status_code == 403

    # Valid refresh rotates refresh token and issues new access token
    r_refresh = client.post("/api/v1/auth/refresh", headers=_csrf_headers(client))
    assert r_refresh.status_code == 200
    token_2 = r_refresh.json()["access_token"]
    new_refresh_cookie = client.cookies.get(settings.refresh_cookie_name)
    assert new_refresh_cookie and new_refresh_cookie != old_refresh_cookie

    # Replay/reuse of old refresh cookie revokes entire session family!
    client.cookies.set(settings.refresh_cookie_name, old_refresh_cookie)
    r_replay = client.post("/api/v1/auth/refresh", headers=_csrf_headers(client))
    assert r_replay.status_code == 401
    assert r_replay.json()["code"] == "token_reuse_detected"

    # Session is now revoked so even token_2 is rejected by get_current_user
    r_me_revoked = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_2}"},
    )
    assert r_me_revoked.status_code == 401

    # Re-login on two sessions and verify sessions list + logout-all
    r_s1 = client.post(
        "/api/v1/auth/login",
        json={"email": "student@prelipath.com", "password": "ValidPass123!"},
    )
    assert r_s1.status_code == 200
    s1_token = r_s1.json()["access_token"]

    sessions_res = client.get(
        "/api/v1/auth/sessions",
        headers={"Authorization": f"Bearer {s1_token}"},
    )
    assert sessions_res.status_code == 200
    assert len(sessions_res.json()["sessions"]) >= 2

    r_logout_all = client.post(
        "/api/v1/auth/logout-all",
        headers={"Authorization": f"Bearer {s1_token}", **_csrf_headers(client)},
    )
    assert r_logout_all.status_code == 200
    active_sessions = db_session.scalar(
        select(func.count(AuthSession.id)).where(
            AuthSession.user_id == active_user.id,
            AuthSession.revoked_at.is_(None),
        )
    )
    assert active_sessions == 0


def test_google_authentication_flows(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Test valid/invalid/unverified Google tokens, new/existing Google user, and local conflict."""
    monkeypatch.setattr(
        "app.services.auth.google_service.settings",
        replace(settings, google_client_id="test-google-client-id"),
    )

    # 1. Invalid token
    def raise_invalid(*_args: object, **_kwargs: object) -> dict[str, object]:
        raise ValueError("Invalid token signature")

    monkeypatch.setattr("app.services.auth.google_service.google_id_token.verify_oauth2_token", raise_invalid)
    r_invalid = client.post("/api/v1/auth/google", json={"id_token": "bad.google.token"})
    assert r_invalid.status_code == 401

    # 2. Unverified email rejected
    monkeypatch.setattr(
        "app.services.auth.google_service.google_id_token.verify_oauth2_token",
        lambda *_a, **_kw: {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-unverified",
            "email": "unverified@gmail.com",
            "email_verified": False,
            "name": "Unverified",
        },
    )
    r_unverified = client.post("/api/v1/auth/google", json={"id_token": "valid.unverified.jwt"})
    assert r_unverified.status_code == 403

    # 3. Valid new Google user created with nullable target_bcs_batch and has_password=False
    monkeypatch.setattr(
        "app.services.auth.google_service.google_id_token.verify_oauth2_token",
        lambda *_a, **_kw: {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-12345",
            "email": "google.student@gmail.com",
            "email_verified": True,
            "name": "Google Student",
        },
    )
    r_new = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt"})
    assert r_new.status_code == 200
    assert r_new.json()["user"]["email"] == "google.student@gmail.com"
    assert r_new.json()["user"]["target_bcs_batch"] is None
    assert r_new.json()["user"]["has_password"] is False
    google_access_token = r_new.json()["access_token"]

    # Google-only user can create an initial password from Account section without current_password
    r_create_pw = client.post(
        "/api/v1/auth/password",
        json={"new_password": "GoogleCreatedPass123!"},
        headers={"Authorization": f"Bearer {google_access_token}"},
    )
    assert r_create_pw.status_code == 200
    assert r_create_pw.json()["has_password"] is True

    # Now user can log in with email+password AND change password requiring current_password
    r_pw_login = client.post(
        "/api/v1/auth/login",
        json={"email": "google.student@gmail.com", "password": "GoogleCreatedPass123!"},
    )
    assert r_pw_login.status_code == 200

    r_bad_change = client.post(
        "/api/v1/auth/password",
        json={"current_password": "WrongCurrent!", "new_password": "UpdatedPass456!"},
        headers={"Authorization": f"Bearer {google_access_token}"},
    )
    assert r_bad_change.status_code == 401

    r_good_change = client.post(
        "/api/v1/auth/password",
        json={"current_password": "GoogleCreatedPass123!", "new_password": "UpdatedPass456!"},
        headers={"Authorization": f"Bearer {google_access_token}"},
    )
    assert r_good_change.status_code == 200
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "google.student@gmail.com", "password": "UpdatedPass456!"},
        ).status_code
        == 200
    )

    # 4. Existing Google identity signs into same user
    r_existing = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt"})
    assert r_existing.status_code == 200
    assert r_existing.json()["user"]["id"] == r_new.json()["user"]["id"]

    # 5. Existing verified email/password account automatically merges on Google sign-in
    local_user = User(
        full_name="Local Password User",
        email="local.merge@gmail.com",
        password_hash=hash_password("LocalPass123!"),
        role="student",
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
    )
    db_session.add(local_user)
    db_session.commit()

    monkeypatch.setattr(
        "app.services.auth.google_service.google_id_token.verify_oauth2_token",
        lambda *_a, **_kw: {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-merge",
            "email": "local.merge@gmail.com",
            "email_verified": True,
            "name": "Local Merge",
        },
    )
    r_merged = client.post("/api/v1/auth/google", json={"id_token": "merge.google.jwt"})
    assert r_merged.status_code == 200
    assert r_merged.json()["user"]["id"] == str(local_user.id)
    assert r_merged.json()["user"]["has_password"] is True
    assert set(r_merged.json()["user"]["auth_providers"]) == {"email", "google"}

    # Both Google AND email/password continue working for the merged user
    r_local_login = client.post(
        "/api/v1/auth/login",
        json={"email": "local.merge@gmail.com", "password": "LocalPass123!"},
    )
    assert r_local_login.status_code == 200
    assert r_local_login.json()["user"]["id"] == str(local_user.id)
    assert set(r_local_login.json()["user"]["auth_providers"]) == {"email", "google"}


def test_password_recovery_and_auto_login(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict[str, str]],
) -> None:
    """Forgot password is generic; reset updates password, revokes sessions, and logs in."""
    user = User(
        full_name="Reset Candidate",
        email="reset.me@gmail.com",
        password_hash=hash_password("OldPassword123!"),
        role="student",
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
    )
    db_session.add(user)
    db_session.commit()

    # Log in to create an existing session that must be revoked upon reset
    r_old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset.me@gmail.com", "password": "OldPassword123!"},
    )
    old_access_token = r_old_login.json()["access_token"]

    # Unknown vs registered email return identical generic response
    r_unknown = client.post(
        "/api/v1/auth/forgot-password", json={"email": "doesnotexist@gmail.com"}
    )
    r_known = client.post(
        "/api/v1/auth/forgot-password", json={"email": "reset.me@gmail.com"}
    )
    assert r_unknown.status_code == 200
    assert r_known.status_code == 200
    assert r_unknown.json() == r_known.json()
    assert len(captured_emails) == 1

    reset_token = _extract_token_from_email(captured_emails[0], "reset-password")

    # Reset updates password, revokes old session, creates new session & logs in automatically
    r_reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "BrandNewPassword456!"},
    )
    assert r_reset.status_code == 200
    reset_body = r_reset.json()
    assert reset_body["status"] == "authenticated"
    assert reset_body["access_token"]
    assert settings.refresh_cookie_name in client.cookies

    # Old access token's session was revoked
    r_old_me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {old_access_token}"},
    )
    assert r_old_me.status_code == 401

    # New access token works immediately
    r_new_me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {reset_body['access_token']}"},
    )
    assert r_new_me.status_code == 200

    # Re-using reset token rejected
    r_reuse = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "AnotherPassword789!"},
    )
    assert r_reuse.status_code == 410
    assert r_reuse.json()["code"] == "token_used"

    # Old password fails, new password succeeds
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "reset.me@gmail.com", "password": "OldPassword123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "reset.me@gmail.com", "password": "BrandNewPassword456!"},
        ).status_code
        == 200
    )


def test_role_based_dependency_foundation(
    client: TestClient,
    db_session: Session,
) -> None:
    """Verify require_admin allows admins and blocks students with HTTP 403."""
    @app.get("/api/v1/auth/_test_admin_only")
    def _admin_only_probe(admin: User = Depends(require_admin)) -> dict[str, str]:
        return {"role": admin.role}

    try:
        student = User(
            full_name="Student",
            email="rbac.student@gmail.com",
            password_hash=hash_password("Pass1234!"),
            role="student",
            is_active=True,
            email_verified_at=datetime.now(timezone.utc),
        )
        admin = User(
            full_name="Admin",
            email="rbac.admin@gmail.com",
            password_hash=hash_password("Pass1234!"),
            role="admin",
            is_active=True,
            email_verified_at=datetime.now(timezone.utc),
        )
        db_session.add_all([student, admin])
        db_session.commit()

        s_token = client.post(
            "/api/v1/auth/login",
            json={"email": "rbac.student@gmail.com", "password": "Pass1234!"},
        ).json()["access_token"]
        a_token = client.post(
            "/api/v1/auth/login",
            json={"email": "rbac.admin@gmail.com", "password": "Pass1234!"},
        ).json()["access_token"]

        assert client.get("/api/v1/auth/_test_admin_only").status_code == 401
        assert (
            client.get(
                "/api/v1/auth/_test_admin_only",
                headers={"Authorization": f"Bearer {s_token}"},
            ).status_code
            == 403
        )
        r_admin = client.get(
            "/api/v1/auth/_test_admin_only",
            headers={"Authorization": f"Bearer {a_token}"},
        )
        assert r_admin.status_code == 200
        assert r_admin.json() == {"role": "admin"}
    finally:
        app.router.routes = [
            route
            for route in app.router.routes
            if getattr(route, "path", None) != "/api/v1/auth/_test_admin_only"
        ]


def test_admin_overview_and_users_endpoints_and_auth_providers(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify real admin overview/users endpoints enforce RBAC and return auth_providers."""
    monkeypatch.setattr(
        "app.services.auth.google_service.google_id_token.verify_oauth2_token",
        lambda *_a, **_kw: {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-rbac-provider",
            "email": "provider.google@gmail.com",
            "email_verified": True,
            "name": "Google Provider User",
        },
    )
    r_google = client.post("/api/v1/auth/google", json={"id_token": "rbac.google.jwt"})
    assert r_google.status_code == 200
    assert r_google.json()["user"]["auth_providers"] == ["google"]
    google_token = r_google.json()["access_token"]

    # Create password for Google user -> auth_providers becomes email + google
    r_pw = client.post(
        "/api/v1/auth/password",
        headers={"Authorization": f"Bearer {google_token}"},
        json={"new_password": "AddedPassword123!"},
    )
    assert r_pw.status_code == 200
    r_me_after = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {google_token}"},
    )
    assert r_me_after.status_code == 200
    assert set(r_me_after.json()["auth_providers"]) == {"email", "google"}

    # Email-only student and admin users
    student = User(
        full_name="Email Only Student",
        email="admin.test.student@gmail.com",
        password_hash=hash_password("Pass1234!"),
        role="student",
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
    )
    admin = User(
        full_name="Platform Admin",
        email="admin.test.boss@gmail.com",
        password_hash=hash_password("Pass1234!"),
        role="admin",
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
    )
    db_session.add_all([student, admin])
    db_session.commit()

    r_s_login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin.test.student@gmail.com", "password": "Pass1234!"},
    )
    assert r_s_login.status_code == 200
    assert r_s_login.json()["user"]["auth_providers"] == ["email"]
    s_token = r_s_login.json()["access_token"]

    a_token = client.post(
        "/api/v1/auth/login",
        json={"email": "admin.test.boss@gmail.com", "password": "Pass1234!"},
    ).json()["access_token"]

    # Unauthenticated -> 401
    assert client.get("/api/v1/admin/overview").status_code == 401
    assert client.get("/api/v1/admin/users").status_code == 401

    # Student -> 403
    assert (
        client.get(
            "/api/v1/admin/overview",
            headers={"Authorization": f"Bearer {s_token}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/v1/admin/users",
            headers={"Authorization": f"Bearer {s_token}"},
        ).status_code
        == 403
    )

    # Admin -> 200
    r_overview = client.get(
        "/api/v1/admin/overview",
        headers={"Authorization": f"Bearer {a_token}"},
    )
    assert r_overview.status_code == 200
    overview = r_overview.json()
    assert overview["total_users"] >= 3
    assert overview["admin_count"] >= 1
    assert overview["student_count"] >= 2
    assert overview["total_questions"] >= 50
    assert overview["total_subjects"] >= 10

    r_users = client.get(
        "/api/v1/admin/users",
        headers={"Authorization": f"Bearer {a_token}"},
    )
    assert r_users.status_code == 200
    users_payload = r_users.json()
    assert len(users_payload["users"]) >= 3
    by_email = {item["email"]: item for item in users_payload["users"]}
    assert set(by_email["provider.google@gmail.com"]["auth_providers"]) == {
        "email",
        "google",
    }
    assert by_email["admin.test.student@gmail.com"]["auth_providers"] == ["email"]


def test_postgresql_rate_limiter_sharing_window_and_storage_failure(
    db_session: Session,
) -> None:
    """Verify multi-instance state sharing, sliding-window expiry, PII hashing, and fail-closed DB error."""
    rate_limiter.reset(db_session)
    limiter_a = PostgreSQLRateLimiter()
    limiter_b = PostgreSQLRateLimiter()

    raw_email = "Student.Test@Gmail.com"
    normalized_key = raw_email.strip().lower()

    assert limiter_a.check(db_session, "auth:test:identity", normalized_key, 2, 60) == (True, 0)
    assert limiter_b.check(db_session, "auth:test:identity", normalized_key, 2, 60) == (True, 0)

    # Different bucket does not collide
    assert limiter_a.check(db_session, "auth:other:identity", normalized_key, 2, 60) == (True, 0)

    # 3rd attempt in same bucket rejected with accurate retry_after and NO extra row inserted
    allowed, retry_after = limiter_a.check(db_session, "auth:test:identity", normalized_key, 2, 60)
    assert allowed is False
    assert 1 <= retry_after <= 60

    rows = db_session.scalars(
        select(AuthRateLimitEvent).where(AuthRateLimitEvent.bucket == "auth:test:identity")
    ).all()
    assert len(rows) == 2
    assert all(len(row.key_hash) == 64 for row in rows)
    assert all(row.key_hash == limiter_a.hash_key(normalized_key) for row in rows)
    assert all(raw_email not in row.key_hash and normalized_key not in row.key_hash for row in rows)

    # Another rejected request still does not insert rows or extend the oldest timestamp
    oldest_before = min(row.created_at for row in rows)
    allowed_again, _ = limiter_b.check(db_session, "auth:test:identity", normalized_key, 2, 60)
    assert allowed_again is False
    rows_after = db_session.scalars(
        select(AuthRateLimitEvent).where(AuthRateLimitEvent.bucket == "auth:test:identity")
    ).all()
    assert len(rows_after) == 2
    assert min(row.created_at for row in rows_after) == oldest_before

    # Expire one event outside the sliding window -> next check succeeds
    oldest_row = min(rows_after, key=lambda item: item.created_at)
    oldest_row.created_at = datetime.now(timezone.utc) - timedelta(seconds=65)
    db_session.commit()

    assert limiter_a.check(db_session, "auth:test:identity", normalized_key, 2, 60) == (True, 0)

    # Simulated database failure raises RateLimitStorageError (never fails open)
    class BrokenSession:
        def execute(self, *_args: object, **_kwargs: object) -> object:
            raise OperationalError("SELECT 1", {}, Exception("db down"))

        def rollback(self) -> None:
            pass

    from app.core.rate_limit import RateLimitStorageError

    with pytest.raises(RateLimitStorageError):
        limiter_a.check(BrokenSession(), "auth:test:identity", normalized_key, 2, 60)  # type: ignore[arg-type]


def test_postgresql_rate_limiter_concurrency_across_sessions() -> None:
    """Verify pg_advisory_xact_lock prevents concurrent requests from exceeding the limit."""
    bucket = "auth:concurrency:test"
    session_factory = get_session_factory()
    rate_limiter.reset(bucket=bucket)

    def attempt_once(_idx: int) -> bool:
        limiter = PostgreSQLRateLimiter()
        with session_factory() as thread_db:
            allowed, _retry = limiter.check(thread_db, bucket, "shared-key", 3, 60)
            return allowed

    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            outcomes = list(pool.map(attempt_once, range(8)))

        assert outcomes.count(True) == 3
        assert outcomes.count(False) == 5

        with session_factory() as verify_db:
            stored = verify_db.scalar(
                select(func.count(AuthRateLimitEvent.id)).where(
                    AuthRateLimitEvent.bucket == bucket
                )
            )
            assert stored == 3
    finally:
        rate_limiter.reset(bucket=bucket)


def test_auth_endpoints_rate_limiting_and_proxy_trust(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify endpoint rate-limit dimensions, normalized keys, Retry-After header, and proxy trust."""
    monkeypatch.setattr(
        "app.api.routes.auth.settings",
        replace(
            settings,
            rate_limit_window_seconds=300,
            rate_limit_ip_multiplier=2,
            rate_limit_login_max=2,
            rate_limit_register_max=2,
            rate_limit_resend_max=2,
            rate_limit_forgot_max=2,
            rate_limit_google_ip_max=2,
            rate_limit_verify_email_ip_max=2,
            rate_limit_reset_password_ip_max=2,
            trusted_proxy_ips=[],
        ),
    )

    # 1. Normalized email key matches across casing & whitespace on /login
    assert client.post(
        "/api/v1/auth/login",
        json={"email": " RateUser@Gmail.com ", "password": "Wrong123!"},
    ).status_code == 401
    assert client.post(
        "/api/v1/auth/login",
        json={"email": "rateuser@gmail.com", "password": "Wrong123!"},
    ).status_code == 401

    # 3rd login hits identity limit (2) and returns 429 + Retry-After, even with spoofed XFF
    r_login_429 = client.post(
        "/api/v1/auth/login",
        headers={"X-Forwarded-For": "203.0.113.99"},
        json={"email": "rateuser@gmail.com", "password": "Wrong123!"},
    )
    assert r_login_429.status_code == 429
    assert r_login_429.json()["status"] == "rate_limited"
    assert r_login_429.json()["code"] == "rate_limited"
    assert r_login_429.json()["retry_after_seconds"] >= 1
    assert int(r_login_429.headers["Retry-After"]) >= 1

    # 2. Other endpoints keep independent buckets (/forgot-password works for same email!)
    assert (
        client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "rateuser@gmail.com"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "rateuser@gmail.com"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "rateuser@gmail.com"},
        ).status_code
        == 429
    )

    # /register and /resend-verification independent limits
    assert (
        client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Limit Reg",
                "email": "ratereg@gmail.com",
                "target_bcs_batch": "৫০তম বিসিএস",
                "password": "ValidPassword123!",
            },
        ).status_code
        == 202
    )
    assert (
        client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Limit Reg",
                "email": "ratereg@gmail.com",
                "target_bcs_batch": "৫০তম বিসিএস",
                "password": "ValidPassword123!",
            },
        ).status_code
        == 202
    )
    assert (
        client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Limit Reg",
                "email": "ratereg@gmail.com",
                "target_bcs_batch": "৫০তম বিসিএস",
                "password": "ValidPassword123!",
            },
        ).status_code
        == 429
    )

    # Resend returns 429 either from cooldown or rate limiter; 3rd attempt hits rate limit 429
    client.post("/api/v1/auth/resend-verification", json={"email": "otherresend@gmail.com"})
    client.post("/api/v1/auth/resend-verification", json={"email": "otherresend@gmail.com"})
    assert (
        client.post(
            "/api/v1/auth/resend-verification",
            json={"email": "otherresend@gmail.com"},
        ).status_code
        == 429
    )

    # 3. IP-only limits & hashed token limits on /google, /verify-email, /reset-password
    assert client.post("/api/v1/auth/google", json={"id_token": "bad.google.token.1"}).status_code in (401, 503)
    assert client.post("/api/v1/auth/google", json={"id_token": "bad.google.token.2"}).status_code in (401, 503)
    # Spoofed X-Forwarded-For ignored when untrusted -> IP limit still blocks 3rd call
    assert (
        client.post(
            "/api/v1/auth/google",
            headers={"X-Forwarded-For": "198.51.100.10"},
            json={"id_token": "bad.google.token.3"},
        ).status_code
        == 429
    )

    assert client.post("/api/v1/auth/verify-email", json={"token": "verify.token.value.a"}).status_code == 400
    assert client.post("/api/v1/auth/verify-email", json={"token": "verify.token.value.b"}).status_code == 400
    assert client.post("/api/v1/auth/verify-email", json={"token": "verify.token.value.c"}).status_code == 429

    assert (
        client.post(
            "/api/v1/auth/reset-password",
            json={"token": "reset.token.value.1", "new_password": "Password123!"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/auth/reset-password",
            json={"token": "reset.token.value.2", "new_password": "Password123!"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/auth/reset-password",
            json={"token": "reset.token.value.3", "new_password": "Password123!"},
        ).status_code
        == 429
    )

    # 4. Proxy-trust check: resolve_client_ip ignores XFF unless peer IP is trusted
    from starlette.requests import Request
    from app.services.auth.session_service import resolve_client_ip

    scope = {
        "type": "http",
        "client": ("10.0.0.5", 12345),
        "headers": [(b"x-forwarded-for", b"203.0.113.44")],
    }
    monkeypatch.setattr(
        "app.services.auth.session_service.settings",
        replace(settings, trusted_proxy_ips=[]),
    )
    assert resolve_client_ip(Request(scope))[1] == "10.0.0.5"

    monkeypatch.setattr(
        "app.services.auth.session_service.settings",
        replace(settings, trusted_proxy_ips=["10.0.0.0/24"]),
    )
    assert resolve_client_ip(Request(scope))[1] == "203.0.113.44"

    # 5. Rate-limiter DB error returns HTTP 503 instead of failing open
    from app.core.rate_limit import RateLimitStorageError

    monkeypatch.setattr(
        rate_limiter,
        "check_many",
        lambda *_a, **_kw: (_ for _ in ()).throw(RateLimitStorageError()),
    )
    r_503 = client.post(
        "/api/v1/auth/login",
        json={"email": "another@gmail.com", "password": "Password123!"},
    )
    assert r_503.status_code == 503
    assert r_503.json()["code"] == "rate_limiter_unavailable"


def test_account_linking_scenarios_and_edge_cases(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict[str, str]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify Scenarios A, B, C (active & expired pending), D, and non-merging rules."""
    monkeypatch.setattr(
        "app.services.auth.google_service.settings",
        replace(settings, google_client_id="test-google-client-id"),
    )

    def mock_google(sub: str, email: str, name: str) -> None:
        monkeypatch.setattr(
            "app.services.auth.google_service.google_id_token.verify_oauth2_token",
            lambda *_a, **_kw: {
                "iss": "https://accounts.google.com",
                "sub": sub,
                "email": email,
                "email_verified": True,
                "name": name,
            },
        )

    # Scenario A: Register + verify first -> Google sign-in merges without overwriting profile
    assert (
        client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Naimur Original",
                "email": "naim.dot@gmail.com",
                "target_bcs_batch": "৪৭তম বিসিএস",
                "password": "OriginalPass123!",
            },
        ).status_code
        == 202
    )
    tok_a = _extract_token_from_email(captured_emails[-1], "verify-email")
    r_verify_a = client.post("/api/v1/auth/verify-email", json={"token": tok_a})
    assert r_verify_a.status_code == 200
    user_a_id = r_verify_a.json()["user"]["id"]

    mock_google("sub-scenario-a", "naim.dot@gmail.com", "Different Google Name")
    r_google_a = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt.a"})
    assert r_google_a.status_code == 200
    user_a_payload = r_google_a.json()["user"]
    assert user_a_payload["id"] == user_a_id
    assert user_a_payload["full_name"] == "Naimur Original"
    assert user_a_payload["target_bcs_batch"] == "৪৭তম বিসিএস"
    assert set(user_a_payload["auth_providers"]) == {"email", "google"}

    # Original password login still works
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "naim.dot@gmail.com", "password": "OriginalPass123!"},
        ).status_code
        == 200
    )

    # Approximate emails (without dot, with +alias) or matching display name MUST NOT merge
    mock_google("sub-no-dot", "naimdot@gmail.com", "Naimur Original")
    r_nodot = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt.nodot"})
    assert r_nodot.status_code == 200
    assert r_nodot.json()["user"]["id"] != user_a_id

    mock_google("sub-plus-alias", "naim.dot+bcs@gmail.com", "Naimur Original")
    r_plus = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt.plus"})
    assert r_plus.status_code == 200
    assert r_plus.json()["user"]["id"] not in {user_a_id, r_nodot.json()["user"]["id"]}

    # Scenario C (unexpired pending): Pending email/pass -> Google sign-in keeps pending password & batch
    assert (
        client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Pending Candidate",
                "email": "pending.merge@gmail.com",
                "target_bcs_batch": "৪৮তম বিসিএস",
                "password": "PendingPassword123!",
            },
        ).status_code
        == 202
    )
    mock_google("sub-scenario-c", "pending.merge@gmail.com", "Google Alias Name")
    r_google_c = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt.c"})
    assert r_google_c.status_code == 200
    c_user = r_google_c.json()["user"]
    assert c_user["full_name"] == "Pending Candidate"
    assert c_user["target_bcs_batch"] == "৪৮তম বিসিএস"
    assert c_user["has_password"] is True
    assert set(c_user["auth_providers"]) == {"email", "google"}
    assert (
        db_session.scalar(
            select(PendingRegistration).where(
                PendingRegistration.email == "pending.merge@gmail.com"
            )
        )
        is None
    )
    # Original pending password now works immediately!
    r_c_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "pending.merge@gmail.com", "password": "PendingPassword123!"},
    )
    assert r_c_pw.status_code == 200
    assert r_c_pw.json()["user"]["id"] == c_user["id"]

    # Scenario C (expired pending): Expired pending -> Google creates clean Google-only user
    now = datetime.now(timezone.utc)
    expired_pending = PendingRegistration(
        full_name="Expired Name",
        email="expired.pending@gmail.com",
        password_hash=hash_password("ExpiredPass123!"),
        target_bcs_batch="৪৬তম বিসিএস",
        verification_token_hash=hash_opaque_token("expired-pending-tok"),
        expires_at=now - timedelta(minutes=5),
        created_at=now - timedelta(hours=25),
        updated_at=now - timedelta(hours=25),
        email_delivery_status="sent",
        email_delivery_attempts=1,
    )
    db_session.add(expired_pending)
    db_session.commit()

    mock_google("sub-expired-c", "expired.pending@gmail.com", "Fresh Google User")
    r_exp_c = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt.exp"})
    assert r_exp_c.status_code == 200
    assert r_exp_c.json()["user"]["full_name"] == "Fresh Google User"
    assert r_exp_c.json()["user"]["target_bcs_batch"] is None
    assert r_exp_c.json()["user"]["has_password"] is False
    assert r_exp_c.json()["user"]["auth_providers"] == ["google"]
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "expired.pending@gmail.com", "password": "ExpiredPass123!"},
        ).status_code
        == 401
    )

    # Scenario B + Reset Option 2: Google-first user sets password via Forgot Password, keeps Google link
    mock_google("sub-google-first-reset", "google.reset@gmail.com", "Google Resetter")
    r_gf = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt.gf"})
    assert r_gf.status_code == 200
    gf_id = r_gf.json()["user"]["id"]
    assert r_gf.json()["user"]["has_password"] is False

    before_emails = len(captured_emails)
    assert (
        client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "google.reset@gmail.com"},
        ).status_code
        == 200
    )
    assert len(captured_emails) == before_emails + 1
    reset_tok = _extract_token_from_email(captured_emails[-1], "reset-password")
    r_gf_reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_tok, "new_password": "ResetGooglePass123!"},
    )
    assert r_gf_reset.status_code == 200
    assert r_gf_reset.json()["user"]["id"] == gf_id
    assert r_gf_reset.json()["user"]["has_password"] is True
    assert set(r_gf_reset.json()["user"]["auth_providers"]) == {"email", "google"}

    # Scenario D: Existing Google provider logs in same user even when Google display name changes
    mock_google("sub-google-first-reset", "google.reset@gmail.com", "Changed Display Name")
    r_d = client.post("/api/v1/auth/google", json={"id_token": "valid.google.jwt.d"})
    assert r_d.status_code == 200
    assert r_d.json()["user"]["id"] == gf_id


def test_cleanup_expired_pending_and_rate_limit_events_and_cli(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Verify cleanup removes only expired pending rows & old rate events safely and via CLI."""
    now = datetime.now(timezone.utc)
    expired_p = PendingRegistration(
        full_name="Expired Pending",
        email="cleanup.expired@gmail.com",
        password_hash=hash_password("Pass1234!"),
        target_bcs_batch="৫০তম বিসিএস",
        verification_token_hash=hash_opaque_token("cleanup-exp-tok"),
        expires_at=now - timedelta(minutes=1),
        created_at=now - timedelta(hours=25),
        updated_at=now - timedelta(hours=25),
        email_delivery_status="sent",
        email_delivery_attempts=1,
    )
    active_p = PendingRegistration(
        full_name="Active Pending",
        email="cleanup.active@gmail.com",
        password_hash=hash_password("Pass1234!"),
        target_bcs_batch="৫০তম বিসিএস",
        verification_token_hash=hash_opaque_token("cleanup-act-tok"),
        expires_at=now + timedelta(hours=10),
        created_at=now,
        updated_at=now,
        email_delivery_status="sent",
        email_delivery_attempts=1,
    )
    old_rl = AuthRateLimitEvent(
        bucket="auth:cleanup:test",
        key_hash=PostgreSQLRateLimiter.hash_key("old-key"),
        created_at=now - timedelta(seconds=settings.rate_limit_window_seconds + 30),
    )
    fresh_rl = AuthRateLimitEvent(
        bucket="auth:cleanup:test",
        key_hash=PostgreSQLRateLimiter.hash_key("fresh-key"),
        created_at=now - timedelta(seconds=10),
    )
    db_session.add_all([expired_p, active_p, old_rl, fresh_rl])
    db_session.commit()

    p_count, rl_count = run_auth_cleanup_cycle(db_session)
    assert p_count >= 1
    assert rl_count >= 1

    # Active rows remain intact
    assert (
        db_session.scalar(
            select(PendingRegistration).where(
                PendingRegistration.email == "cleanup.active@gmail.com"
            )
        )
        is not None
    )
    assert (
        db_session.scalar(
            select(AuthRateLimitEvent).where(
                AuthRateLimitEvent.bucket == "auth:cleanup:test",
                AuthRateLimitEvent.key_hash == PostgreSQLRateLimiter.hash_key("fresh-key"),
            )
        )
        is not None
    )

    # Repeated cleanup is safe & idempotent
    assert run_auth_cleanup_cycle(db_session) == (0, 0)

    # CLI command reports individual counts
    monkeypatch.setattr(cleanup_cli, "run_cleanup_cli", lambda: (3, 7))
    assert cleanup_cli.main() == 0
    stdout = capsys.readouterr().out
    assert "3 expired pending registration(s)" in stdout
    assert "7 expired rate-limit event(s)" in stdout


