"""Core authentication business logic for PreliPath."""

from datetime import datetime, timedelta, timezone
import logging

from sqlalchemy import delete, func, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import PostgreSQLRateLimiter
from app.core.security import (
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    password_needs_rehash,
    validate_password_strength,
    verify_password,
)
from app.models.authentication import AuthAccount, PasswordResetToken, PendingRegistration
from app.models.user import User
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    PasswordPolicyResponse,
    RegisterRequest,
    VerificationRequiredResponse,
)
from app.services.auth.google_service import verify_google_id_token
from app.services.auth.session_service import (
    create_session_and_tokens,
    revoke_all_user_sessions,
)
from app.services.email.agentmail_client import EmailDeliveryError
from app.services.email.email_service import EmailService, email_service as default_email_service

logger = logging.getLogger(__name__)


class AuthDomainError(Exception):
    """Structured domain exception mapped to consistent HTTP JSON responses."""

    def __init__(
        self,
        message: str,
        *,
        code: str,
        status_code: int,
        retry_after_seconds: int | None = None,
        email: str | None = None,
        field_errors: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.retry_after_seconds = retry_after_seconds
        self.email = email
        self.field_errors = field_errors


def get_password_policy() -> PasswordPolicyResponse:
    """Return the active password policy configured for PreliPath."""
    return PasswordPolicyResponse(
        min_length=settings.password_min_length,
        max_length=settings.password_max_length,
        description=f"পাসওয়ার্ড কমপক্ষে {settings.password_min_length} অক্ষরের হতে হবে।",
    )


def _remaining_seconds(target_time: datetime | None, now: datetime) -> int:
    if target_time is None or target_time <= now:
        return 0
    return max(1, int((target_time - now).total_seconds()))


def _find_pending_by_email(db: Session, normalized_email: str) -> PendingRegistration | None:
    return db.scalar(
        select(PendingRegistration).where(
            func.lower(PendingRegistration.email) == normalized_email
        )
    )


def _find_user_by_email(db: Session, normalized_email: str) -> User | None:
    return db.scalar(
        select(User).where(func.lower(User.email) == normalized_email)
    )


def register_pending_user(
    db: Session,
    payload: RegisterRequest,
    *,
    mailer: EmailService | None = None,
) -> VerificationRequiredResponse:
    """Create a temporary pending registration and dispatch a verification email."""
    now = datetime.now(timezone.utc)
    normalized_email = payload.email.strip().lower()
    active_mailer = mailer or default_email_service

    password_error = validate_password_strength(payload.password)
    if password_error:
        raise AuthDomainError(
            password_error,
            code="validation_error",
            status_code=422,
            field_errors={"password": password_error},
        )

    existing_user = _find_user_by_email(db, normalized_email)
    if existing_user is not None:
        raise AuthDomainError(
            "এই ইমেইল ঠিকানা দিয়ে ইতিমধ্যেই একটি যাচাইকৃত অ্যাকাউন্ট রয়েছে। অনুগ্রহ করে লগইন করুন।",
            code="already_verified",
            status_code=409,
            email=normalized_email,
        )

    existing_pending = _find_pending_by_email(db, normalized_email)
    if existing_pending is not None:
        if existing_pending.expires_at > now:
            retry_seconds = (
                _remaining_seconds(existing_pending.resend_available_at, now)
                if existing_pending.email_delivery_status == "sent"
                else 0
            )
            return VerificationRequiredResponse(
                message="Please verify your email address.",
                email=normalized_email,
                retry_after_seconds=retry_seconds,
                email_delivery_status=existing_pending.email_delivery_status,
            )
        db.delete(existing_pending)
        db.commit()

    raw_token = generate_opaque_token(32)
    token_hash = hash_opaque_token(raw_token)
    password_hash = hash_password(payload.password)
    expires_at = now + timedelta(hours=settings.email_verification_expire_hours)
    resend_available_at = now + timedelta(seconds=settings.email_resend_cooldown_seconds)

    pending = PendingRegistration(
        full_name=payload.full_name,
        email=normalized_email,
        password_hash=password_hash,
        target_bcs_batch=payload.target_bcs_batch,
        verification_token_hash=token_hash,
        expires_at=expires_at,
        last_email_sent_at=now,
        resend_available_at=resend_available_at,
        email_delivery_status="pending",
        email_delivery_attempts=1,
    )

    try:
        db.add(pending)
        db.commit()
        db.refresh(pending)
    except IntegrityError:
        db.rollback()
        concurrent_pending = _find_pending_by_email(db, normalized_email)
        if concurrent_pending is not None and concurrent_pending.expires_at > now:
            return VerificationRequiredResponse(
                message="Please verify your email address.",
                email=normalized_email,
                retry_after_seconds=_remaining_seconds(
                    concurrent_pending.resend_available_at, now
                ),
                email_delivery_status=concurrent_pending.email_delivery_status,
            )
        raise AuthDomainError(
            "এই ইমেইল ঠিকানা দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট রয়েছে।",
            code="already_verified",
            status_code=409,
            email=normalized_email,
        )

    # Dispatch email strictly outside the DB transaction.
    try:
        active_mailer.send_registration_verification_email(
            to_email=pending.email,
            full_name=pending.full_name,
            raw_token=raw_token,
        )
        pending.email_delivery_status = "sent"
        db.commit()
    except EmailDeliveryError as exc:
        pending.email_delivery_status = "failed"
        db.commit()
        raise AuthDomainError(
            "যাচাইকরণ ইমেইল পাঠানো যায়নি। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।",
            code="email_delivery_failed",
            status_code=503,
            retry_after_seconds=settings.email_resend_cooldown_seconds,
            email=pending.email,
        ) from exc

    return VerificationRequiredResponse(
        message="Please verify your email address.",
        email=pending.email,
        retry_after_seconds=settings.email_resend_cooldown_seconds,
        email_delivery_status=pending.email_delivery_status,
    )


def resend_verification_email(
    db: Session,
    email: str,
    *,
    mailer: EmailService | None = None,
) -> VerificationRequiredResponse:
    """Issue a new verification token and resend verification email respecting cooldown."""
    now = datetime.now(timezone.utc)
    normalized_email = email.strip().lower()
    active_mailer = mailer or default_email_service

    if _find_user_by_email(db, normalized_email) is not None:
        raise AuthDomainError(
            "এই অ্যাকাউন্টটি ইতিমধ্যেই যাচাইকৃত। অনুগ্রহ করে লগইন করুন।",
            code="already_verified",
            status_code=409,
            email=normalized_email,
        )

    pending = _find_pending_by_email(db, normalized_email)
    if pending is None:
        raise AuthDomainError(
            "এই ইমেইলের জন্য কোনো অপেক্ষমাণ নিবন্ধন পাওয়া যায়নি। অনুগ্রহ করে আবার নিবন্ধন করুন।",
            code="token_expired",
            status_code=404,
            email=normalized_email,
        )

    if pending.expires_at <= now:
        db.delete(pending)
        db.commit()
        raise AuthDomainError(
            "যাচাইকরণ লিংকের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার নিবন্ধন করুন।",
            code="token_expired",
            status_code=410,
            email=normalized_email,
        )

    cooldown_remaining = _remaining_seconds(pending.resend_available_at, now)
    if cooldown_remaining > 0 and pending.email_delivery_status == "sent":
        raise AuthDomainError(
            f"অনুগ্রহ করে {cooldown_remaining} সেকেন্ড পর আবার যাচাইকরণ ইমেইল পাঠান।",
            code="rate_limited",
            status_code=429,
            retry_after_seconds=cooldown_remaining,
            email=normalized_email,
        )

    raw_token = generate_opaque_token(32)
    pending.verification_token_hash = hash_opaque_token(raw_token)
    pending.last_email_sent_at = now
    pending.resend_available_at = now + timedelta(
        seconds=settings.email_resend_cooldown_seconds
    )
    pending.email_delivery_status = "pending"
    pending.email_delivery_attempts += 1
    db.commit()

    try:
        active_mailer.send_registration_verification_email(
            to_email=pending.email,
            full_name=pending.full_name,
            raw_token=raw_token,
        )
        pending.email_delivery_status = "sent"
        db.commit()
    except EmailDeliveryError as exc:
        pending.email_delivery_status = "failed"
        db.commit()
        raise AuthDomainError(
            "যাচাইকরণ ইমেইল পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
            code="email_delivery_failed",
            status_code=503,
            retry_after_seconds=settings.email_resend_cooldown_seconds,
            email=pending.email,
        ) from exc

    return VerificationRequiredResponse(
        message="Please verify your email address.",
        email=pending.email,
        retry_after_seconds=settings.email_resend_cooldown_seconds,
        email_delivery_status=pending.email_delivery_status,
    )


def verify_email_and_create_session(
    db: Session,
    raw_token: str,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
    device_info: str | None = None,
) -> tuple[User, str, str]:
    """Atomically verify pending registration, create User, delete pending row, and log in."""
    now = datetime.now(timezone.utc)
    token_hash = hash_opaque_token(raw_token.strip())

    pending_email = db.scalar(
        select(PendingRegistration.email).where(
            PendingRegistration.verification_token_hash == token_hash
        )
    )
    if pending_email is None:
        raise AuthDomainError(
            "যাচাইকরণ লিংকটি সঠিক নয় অথবা ইতিমধ্যে ব্যবহৃত হয়েছে।",
            code="token_invalid",
            status_code=400,
        )

    lock_key = PostgreSQLRateLimiter.advisory_lock_key(
        "account_email_link", pending_email.strip().lower()
    )
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})

    pending = db.scalar(
        select(PendingRegistration)
        .where(PendingRegistration.verification_token_hash == token_hash)
        .with_for_update()
    )
    if pending is None:
        raise AuthDomainError(
            "যাচাইকরণ লিংকটি সঠিক নয় অথবা ইতিমধ্যে ব্যবহৃত হয়েছে।",
            code="token_invalid",
            status_code=400,
        )

    if pending.expires_at <= now:
        expired_email = pending.email
        db.delete(pending)
        db.commit()
        raise AuthDomainError(
            "যাচাইকরণ লিংকের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার নিবন্ধন করুন।",
            code="token_expired",
            status_code=410,
            email=expired_email,
        )

    if _find_user_by_email(db, pending.email) is not None:
        existing_email = pending.email
        db.delete(pending)
        db.commit()
        raise AuthDomainError(
            "এই ইমেইল ঠিকানা ইতিমধ্যেই যাচাইকৃত। অনুগ্রহ করে লগইন করুন।",
            code="already_verified",
            status_code=409,
            email=existing_email,
        )

    user = User(
        full_name=pending.full_name,
        email=pending.email,
        password_hash=pending.password_hash,
        role="student",
        target_bcs_batch=pending.target_bcs_batch,
        is_active=True,
        email_verified_at=now,
        last_login_at=now,
    )
    db.add(user)
    db.flush()
    db.delete(pending)

    _session, access_token, raw_refresh_token = create_session_and_tokens(
        db,
        user,
        user_agent=user_agent,
        ip_address=ip_address,
        device_info=device_info,
    )
    db.commit()
    db.refresh(user)
    return user, access_token, raw_refresh_token


def login_with_password(
    db: Session,
    payload: LoginRequest,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
    device_info: str | None = None,
) -> VerificationRequiredResponse | tuple[User, str, str]:
    """Authenticate an active verified user or return verification_required for pending email."""
    now = datetime.now(timezone.utc)
    normalized_email = payload.email.strip().lower()

    pending = _find_pending_by_email(db, normalized_email)
    if pending is not None:
        if pending.expires_at > now:
            retry_seconds = (
                _remaining_seconds(pending.resend_available_at, now)
                if pending.email_delivery_status == "sent"
                else 0
            )
            return VerificationRequiredResponse(
                message="Please verify your email address.",
                email=pending.email,
                retry_after_seconds=retry_seconds,
                email_delivery_status=pending.email_delivery_status,
            )
        db.delete(pending)
        db.commit()

    user = _find_user_by_email(db, normalized_email)
    if user is None or not user.password_hash:
        raise AuthDomainError(
            "ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।",
            code="invalid_credentials",
            status_code=401,
        )

    if not verify_password(payload.password, user.password_hash):
        raise AuthDomainError(
            "ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।",
            code="invalid_credentials",
            status_code=401,
        )

    if not user.is_active:
        raise AuthDomainError(
            "আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে। সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।",
            code="account_inactive",
            status_code=403,
        )

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)

    user.last_login_at = now
    _session, access_token, raw_refresh_token = create_session_and_tokens(
        db,
        user,
        user_agent=user_agent,
        ip_address=ip_address,
        device_info=device_info,
    )
    db.commit()
    db.refresh(user)
    return user, access_token, raw_refresh_token


def authenticate_with_google(
    db: Session,
    id_token: str,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
    device_info: str | None = None,
) -> tuple[User, str, str]:
    """Authenticate or register a verified Google identity with atomic account linking."""
    now = datetime.now(timezone.utc)
    identity = verify_google_id_token(id_token)

    # Serialize concurrent sign-in / verification races for the same verified email.
    lock_key = PostgreSQLRateLimiter.advisory_lock_key(
        "account_email_link", identity.email
    )
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})

    auth_account = db.scalar(
        select(AuthAccount)
        .where(
            AuthAccount.provider == "google",
            AuthAccount.provider_user_id == identity.sub,
        )
        .with_for_update()
    )

    if auth_account is not None:
        user = db.get(User, auth_account.user_id)
        if user is None or not user.is_active:
            raise AuthDomainError(
                "আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে। সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।",
                code="account_inactive",
                status_code=403,
            )
        user.last_login_at = now
        if user.email_verified_at is None:
            user.email_verified_at = now
        if auth_account.provider_email != identity.email:
            auth_account.provider_email = identity.email
    else:
        existing_user = db.scalar(
            select(User)
            .where(func.lower(User.email) == identity.email)
            .with_for_update()
        )
        if existing_user is not None:
            if not existing_user.is_active:
                raise AuthDomainError(
                    "আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে। সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।",
                    code="account_inactive",
                    status_code=403,
                )
            user = existing_user
            user.last_login_at = now
            if user.email_verified_at is None:
                user.email_verified_at = now
        else:
            pending = db.scalar(
                select(PendingRegistration)
                .where(func.lower(PendingRegistration.email) == identity.email)
                .with_for_update()
            )
            if pending is not None and pending.expires_at > now:
                # Complete unexpired pending registration, keeping original credentials.
                user = User(
                    full_name=pending.full_name,
                    email=pending.email,
                    password_hash=pending.password_hash,
                    role="student",
                    target_bcs_batch=pending.target_bcs_batch,
                    is_active=True,
                    email_verified_at=now,
                    last_login_at=now,
                )
                db.add(user)
                db.flush()
                db.delete(pending)
            else:
                if pending is not None:
                    db.delete(pending)
                user = User(
                    full_name=identity.full_name,
                    email=identity.email,
                    password_hash=None,
                    role="student",
                    target_bcs_batch=None,
                    is_active=True,
                    email_verified_at=now,
                    last_login_at=now,
                )
                db.add(user)
                db.flush()

        auth_account = AuthAccount(
            user_id=user.id,
            provider="google",
            provider_user_id=identity.sub,
            provider_email=identity.email,
        )
        db.add(auth_account)

    _session, access_token, raw_refresh_token = create_session_and_tokens(
        db,
        user,
        user_agent=user_agent,
        ip_address=ip_address,
        device_info=device_info,
    )
    db.commit()
    db.refresh(user)
    return user, access_token, raw_refresh_token


def link_google_account(
    db: Session,
    user: User,
    id_token: str,
) -> AuthAccount:
    """Explicitly link a verified Google identity to the currently authenticated user."""
    identity = verify_google_id_token(id_token)

    existing_provider = db.scalar(
        select(AuthAccount).where(
            AuthAccount.provider == "google",
            AuthAccount.provider_user_id == identity.sub,
        )
    )
    if existing_provider is not None:
        if existing_provider.user_id != user.id:
            raise AuthDomainError(
                "এই Google অ্যাকাউন্টটি ইতিমধ্যেই অন্য একটি PreliPath অ্যাকাউন্টের সাথে যুক্ত।",
                code="google_already_linked",
                status_code=409,
            )
        return existing_provider

    if identity.email != user.email.lower():
        raise AuthDomainError(
            "লিংক করার জন্য Google অ্যাকাউন্টের ইমেইলটি আপনার PreliPath ইমেইলের সাথে মিলতে হবে।",
            code="email_mismatch",
            status_code=400,
        )

    account = AuthAccount(
        user_id=user.id,
        provider="google",
        provider_user_id=identity.sub,
        provider_email=identity.email,
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


def request_password_reset(
    db: Session,
    payload: ForgotPasswordRequest,
    *,
    mailer: EmailService | None = None,
) -> None:
    """Create a single-use password reset token and email it if the user exists."""
    now = datetime.now(timezone.utc)
    normalized_email = payload.email.strip().lower()
    active_mailer = mailer or default_email_service

    user = _find_user_by_email(db, normalized_email)
    if user is None or not user.is_active:
        return

    raw_token = generate_opaque_token(32)
    token_hash = hash_opaque_token(raw_token)
    expires_at = now + timedelta(minutes=settings.password_reset_expire_minutes)

    # Invalidate earlier unused reset tokens for this user before issuing a fresh one.
    db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
    )
    db.commit()

    try:
        active_mailer.send_password_reset_email(
            to_email=user.email,
            full_name=user.full_name,
            raw_token=raw_token,
        )
    except EmailDeliveryError:
        # Never reveal account existence or provider internals on forgot-password.
        logger.warning(
            "Password reset email delivery failed for domain=%s",
            user.email.split("@")[-1],
        )


def reset_password_and_login(
    db: Session,
    *,
    raw_token: str,
    new_password: str,
    user_agent: str | None = None,
    ip_address: str | None = None,
    device_info: str | None = None,
) -> tuple[User, str, str]:
    """Validate single-use reset token, update password, revoke old sessions, and log in."""
    password_error = validate_password_strength(new_password)
    if password_error:
        raise AuthDomainError(
            password_error,
            code="validation_error",
            status_code=422,
            field_errors={"new_password": password_error},
        )

    now = datetime.now(timezone.utc)
    token_hash = hash_opaque_token(raw_token.strip())

    reset_row = db.scalar(
        select(PasswordResetToken)
        .where(PasswordResetToken.token_hash == token_hash)
        .with_for_update()
    )
    if reset_row is None:
        raise AuthDomainError(
            "পাসওয়ার্ড পরিবর্তনের লিংকটি সঠিক নয়।",
            code="token_invalid",
            status_code=400,
        )

    if reset_row.used_at is not None:
        raise AuthDomainError(
            "পাসওয়ার্ড পরিবর্তনের এই লিংকটি ইতিমধ্যে ব্যবহার করা হয়েছে।",
            code="token_used",
            status_code=410,
        )

    if reset_row.expires_at <= now:
        raise AuthDomainError(
            "পাসওয়ার্ড পরিবর্তনের লিংকের মেয়াদ শেষ হয়েছে।",
            code="token_expired",
            status_code=410,
        )

    user = db.get(User, reset_row.user_id)
    if user is None:
        raise AuthDomainError(
            "সংশ্লিষ্ট অ্যাকাউন্টটি পাওয়া যায়নি।",
            code="token_invalid",
            status_code=400,
        )
    if not user.is_active:
        raise AuthDomainError(
            "আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে।",
            code="account_inactive",
            status_code=403,
        )

    user.password_hash = hash_password(new_password)
    user.last_login_at = now
    if user.email_verified_at is None:
        user.email_verified_at = now
    reset_row.used_at = now

    revoke_all_user_sessions(db, user.id)

    _session, access_token, raw_refresh_token = create_session_and_tokens(
        db,
        user,
        user_agent=user_agent,
        ip_address=ip_address,
        device_info=device_info,
    )
    db.commit()
    db.refresh(user)
    return user, access_token, raw_refresh_token


def set_or_change_account_password(
    db: Session,
    user: User,
    *,
    current_password: str | None,
    new_password: str,
) -> User:
    """Create a password for Google-only users or change password for password users."""
    if user.password_hash is not None:
        if not current_password or not verify_password(current_password, user.password_hash):
            raise AuthDomainError(
                "বর্তমান পাসওয়ার্ডটি সঠিক নয়।",
                code="invalid_credentials",
                status_code=401,
                field_errors={"current_password": "বর্তমান পাসওয়ার্ডটি সঠিক নয়।"},
            )

    password_error = validate_password_strength(new_password)
    if password_error:
        raise AuthDomainError(
            password_error,
            code="validation_error",
            status_code=422,
            field_errors={"new_password": password_error},
        )

    user.password_hash = hash_password(new_password)
    db.commit()
    db.refresh(user)
    return user
