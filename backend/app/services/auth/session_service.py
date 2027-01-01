"""Session lifecycle, refresh-token rotation, reuse detection, and cookie helpers."""

from datetime import datetime, timedelta, timezone
import ipaddress
import uuid

from fastapi import Request, Response
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
)
from app.models.authentication import (
    AuthRateLimitEvent,
    AuthRefreshToken,
    AuthSession,
    PendingRegistration,
)
from app.models.user import User


class SessionError(Exception):
    """Raised when session validation or refresh-token rotation fails."""

    def __init__(self, message: str, code: str = "token_invalid", status_code: int = 401) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def _is_trusted_proxy(raw_ip: str | None) -> bool:
    """Return True only when raw_ip falls inside a configured trusted proxy CIDR."""
    if not raw_ip or not settings.trusted_proxy_ips:
        return False
    try:
        addr = ipaddress.ip_address(raw_ip.strip())
    except ValueError:
        return False

    for entry in settings.trusted_proxy_ips:
        try:
            network = ipaddress.ip_network(entry, strict=False)
        except ValueError:
            continue
        if addr in network:
            return True
    return False


def resolve_client_ip(request: Request) -> tuple[str | None, str]:
    """Resolve validated client IP safely without trusting arbitrary X-Forwarded-For."""
    peer_host = request.client.host.strip() if request.client and request.client.host else None
    raw_candidate = peer_host

    if peer_host and _is_trusted_proxy(peer_host):
        forwarded_for = request.headers.get("x-forwarded-for")
        if forwarded_for:
            hops = [hop.strip() for hop in forwarded_for.split(",") if hop.strip()]
            for hop in reversed(hops):
                try:
                    ipaddress.ip_address(hop)
                except ValueError:
                    continue
                if not _is_trusted_proxy(hop):
                    raw_candidate = hop
                    break

    if raw_candidate:
        try:
            validated_ip = str(ipaddress.ip_address(raw_candidate))
            return validated_ip, validated_ip
        except ValueError:
            return None, raw_candidate

    return None, "unknown"


def extract_client_metadata(request: Request) -> tuple[str | None, str | None, str | None]:
    """Extract user_agent, validated IPv4/IPv6 ip_address, and device_info."""
    user_agent = request.headers.get("user-agent")
    ip_address, _rate_key = resolve_client_ip(request)
    device_info = user_agent[:180] if user_agent else None
    return user_agent, ip_address, device_info


def create_session_and_tokens(
    db: Session,
    user: User,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
    device_info: str | None = None,
) -> tuple[AuthSession, str, str]:
    """Create a persistent device session, hashed refresh token, and short-lived JWT."""
    now = datetime.now(timezone.utc)
    refresh_expires_at = now + timedelta(days=settings.refresh_token_expire_days)

    raw_refresh_token = generate_opaque_token(48)
    refresh_hash = hash_opaque_token(raw_refresh_token)

    session = AuthSession(
        user_id=user.id,
        refresh_token_hash=None,
        expires_at=refresh_expires_at,
        device_info=device_info,
        user_agent=user_agent,
        ip_address=ip_address,
        last_used_at=now,
    )
    db.add(session)
    db.flush()

    refresh_record = AuthRefreshToken(
        session_id=session.id,
        token_hash=refresh_hash,
        issued_at=now,
        expires_at=refresh_expires_at,
    )
    db.add(refresh_record)
    db.flush()

    access_token = create_access_token(
        user_id=user.id,
        session_id=session.id,
        role=user.role,
    )
    return session, access_token, raw_refresh_token


def rotate_refresh_token(
    db: Session,
    raw_refresh_token: str,
) -> tuple[User, AuthSession, str, str]:
    """Validate and rotate an opaque refresh token, revoking the session on reuse."""
    if not raw_refresh_token:
        raise SessionError("রিফ্রেশ টোকেন পাওয়া যায়নি।", code="token_invalid", status_code=401)

    now = datetime.now(timezone.utc)
    token_hash = hash_opaque_token(raw_refresh_token)

    token_row = db.scalar(
        select(AuthRefreshToken)
        .where(AuthRefreshToken.token_hash == token_hash)
        .with_for_update()
    )
    if token_row is None:
        raise SessionError("সেশন টোকেন সঠিক নয়।", code="token_invalid", status_code=401)

    session = db.scalar(
        select(AuthSession)
        .where(AuthSession.id == token_row.session_id)
        .with_for_update()
    )
    if session is None:
        raise SessionError("সেশন পাওয়া যায়নি।", code="token_invalid", status_code=401)

    # Reuse detection: an already-used token indicates potential replay/theft.
    if token_row.used_at is not None:
        revoke_session(db, session.id)
        db.commit()
        raise SessionError(
            "সেশন টোকেন পুনঃব্যবহার শনাক্ত হয়েছে। নিরাপত্তার জন্য আবার লগইন করুন।",
            code="token_reuse_detected",
            status_code=401,
        )

    if token_row.revoked_at is not None or session.revoked_at is not None:
        raise SessionError("সেশনটি বাতিল করা হয়েছে। অনুগ্রহ করে আবার লগইন করুন।", code="session_revoked", status_code=401)

    if token_row.expires_at <= now or session.expires_at <= now:
        raise SessionError("সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।", code="token_expired", status_code=401)

    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        revoke_session(db, session.id)
        db.commit()
        raise SessionError(
            "আপনার অ্যাকাউন্টটি সক্রিয় নয়।",
            code="account_inactive",
            status_code=403,
        )

    new_raw_refresh = generate_opaque_token(48)
    new_refresh_hash = hash_opaque_token(new_raw_refresh)
    new_expires_at = now + timedelta(days=settings.refresh_token_expire_days)

    replacement = AuthRefreshToken(
        session_id=session.id,
        token_hash=new_refresh_hash,
        issued_at=now,
        expires_at=new_expires_at,
    )
    db.add(replacement)
    db.flush()

    token_row.used_at = now
    token_row.replaced_by_id = replacement.id
    session.last_used_at = now
    session.expires_at = new_expires_at

    access_token = create_access_token(
        user_id=user.id,
        session_id=session.id,
        role=user.role,
    )
    db.commit()
    return user, session, access_token, new_raw_refresh


def revoke_session(db: Session, session_id: uuid.UUID) -> bool:
    """Revoke a single auth session and all of its unrevoked refresh tokens."""
    now = datetime.now(timezone.utc)
    result = db.execute(
        update(AuthSession)
        .where(AuthSession.id == session_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.execute(
        update(AuthRefreshToken)
        .where(
            AuthRefreshToken.session_id == session_id,
            AuthRefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    return (result.rowcount or 0) > 0


def revoke_all_user_sessions(db: Session, user_id: uuid.UUID) -> int:
    """Revoke every active session and refresh token family for a user."""
    now = datetime.now(timezone.utc)
    session_ids_subq = select(AuthSession.id).where(AuthSession.user_id == user_id)

    db.execute(
        update(AuthRefreshToken)
        .where(
            AuthRefreshToken.session_id.in_(session_ids_subq),
            AuthRefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    result = db.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    return int(result.rowcount or 0)


def set_auth_cookies(response: Response, raw_refresh_token: str) -> None:
    """Set HttpOnly refresh token cookie and readable double-submit CSRF cookie."""
    max_age = settings.refresh_token_expire_days * 86400
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=raw_refresh_token,
        max_age=max_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path=f"{settings.api_v1_prefix}/auth",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=generate_opaque_token(24),
        max_age=max_age,
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    """Clear refresh and CSRF cookies from the client browser."""
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=f"{settings.api_v1_prefix}/auth",
    )
    response.delete_cookie(
        key=settings.csrf_cookie_name,
        path="/",
    )


def cleanup_expired_pending_registrations(db: Session) -> int:
    """Delete all expired pending registration rows and return deleted count."""
    now = datetime.now(timezone.utc)
    result = db.execute(
        delete(PendingRegistration).where(PendingRegistration.expires_at <= now)
    )
    db.commit()
    return int(result.rowcount or 0)


def cleanup_expired_rate_limit_events(
    db: Session,
    *,
    retention_seconds: int | None = None,
) -> int:
    """Delete rate-limit events older than the active retention window."""
    window = (
        retention_seconds
        if retention_seconds is not None
        else settings.rate_limit_window_seconds
    )
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=window)
    result = db.execute(
        delete(AuthRateLimitEvent).where(AuthRateLimitEvent.created_at <= cutoff)
    )
    db.commit()
    return int(result.rowcount or 0)


def run_auth_cleanup_cycle(
    db: Session,
    *,
    retention_seconds: int | None = None,
) -> tuple[int, int]:
    """Run both expired pending-registration and rate-limit cleanups."""
    pending_removed = cleanup_expired_pending_registrations(db)
    rate_events_removed = cleanup_expired_rate_limit_events(
        db, retention_seconds=retention_seconds
    )
    return pending_removed, rate_events_removed
