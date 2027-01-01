"""FastAPI authentication, RBAC, and CSRF protection dependencies."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timezone
import uuid
from urllib.parse import urlsplit

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.security import (
    TokenValidationError,
    constant_time_equals,
    decode_access_token,
)
from app.db.dependencies import get_db
from app.models.authentication import AuthSession
from app.models.user import User

_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthContextPrincipal:
    """Authenticated user paired with the active database session ID."""

    user: User
    session_id: uuid.UUID


def _auth_http_error(
    status_code: int,
    code: str,
    message: str,
    headers: dict[str, str] | None = None,
) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"status": code, "code": code, "message": message},
        headers=headers,
    )


def _extract_origin(header_value: str | None) -> str | None:
    if not header_value:
        return None
    parsed = urlsplit(header_value.strip())
    if not parsed.scheme or not parsed.netloc:
        return None
    return f"{parsed.scheme}://{parsed.netloc}".lower()


def verify_csrf_for_cookie_request(request: Request) -> None:
    """Enforce Origin/Referer trust and double-submit CSRF token on cookie endpoints."""
    allowed_origins = {origin.rstrip("/").lower() for origin in settings.cors_origins}
    origin_header = _extract_origin(request.headers.get("origin"))
    referer_origin = _extract_origin(request.headers.get("referer"))
    request_origin = origin_header or referer_origin

    if request_origin is not None and request_origin not in allowed_origins:
        raise _auth_http_error(
            status.HTTP_403_FORBIDDEN,
            "csrf_origin_mismatch",
            "অনুরোধের উৎস অনুমোদিত নয়।",
        )

    csrf_cookie = request.cookies.get(settings.csrf_cookie_name)
    refresh_cookie = request.cookies.get(settings.refresh_cookie_name)

    if csrf_cookie:
        csrf_header = request.headers.get("x-csrf-token", "")
        if not csrf_header or not constant_time_equals(csrf_header, csrf_cookie):
            raise _auth_http_error(
                status.HTTP_403_FORBIDDEN,
                "csrf_token_invalid",
                "CSRF যাচাইকরণ ব্যর্থ হয়েছে।",
            )
    elif refresh_cookie:
        # Defense in depth when refresh cookie is sent without CSRF cookie (e.g., cross-site form post)
        has_xhr_header = request.headers.get("x-requested-with") == "XMLHttpRequest"
        if request_origin is None and not has_xhr_header:
            raise _auth_http_error(
                status.HTTP_403_FORBIDDEN,
                "csrf_token_invalid",
                "CSRF সুরক্ষা হেডার অনুপস্থিত।",
            )


def get_current_principal(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthContextPrincipal:
    """Validate Bearer JWT and return the active user and session principal."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _auth_http_error(
            status.HTTP_401_UNAUTHORIZED,
            "not_authenticated",
            "লগইন প্রমাণীকরণ প্রয়োজন।",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        claims = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(str(claims["sub"]))
        session_id = uuid.UUID(str(claims["sid"]))
    except (TokenValidationError, ValueError, KeyError) as exc:
        code = exc.code if isinstance(exc, TokenValidationError) else "token_invalid"
        msg = str(exc) if isinstance(exc, TokenValidationError) else "অ্যাক্সেস টোকেন সঠিক নয়।"
        raise _auth_http_error(
            status.HTTP_401_UNAUTHORIZED,
            code,
            msg,
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    now = datetime.now(timezone.utc)
    session = db.get(AuthSession, session_id)
    if (
        session is None
        or session.user_id != user_id
        or session.revoked_at is not None
        or session.expires_at <= now
    ):
        raise _auth_http_error(
            status.HTTP_401_UNAUTHORIZED,
            "session_revoked",
            "আপনার সেশনটি আর সক্রিয় নেই। অনুগ্রহ করে আবার লগইন করুন।",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.scalar(
        select(User)
        .options(selectinload(User.auth_accounts))
        .where(User.id == user_id)
    )
    if user is None:
        raise _auth_http_error(
            status.HTTP_401_UNAUTHORIZED,
            "not_authenticated",
            "ব্যবহারকারীর অ্যাকাউন্ট পাওয়া যায়নি।",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise _auth_http_error(
            status.HTTP_403_FORBIDDEN,
            "account_inactive",
            "আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে।",
        )

    return AuthContextPrincipal(user=user, session_id=session.id)


def get_current_user(
    principal: AuthContextPrincipal = Depends(get_current_principal),
) -> User:
    """Return the authenticated active User from the validated Bearer token."""
    return principal.user


def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    """Return the authenticated User if a valid Bearer token is present, else None."""
    if credentials is None:
        return None
    try:
        principal = get_current_principal(credentials=credentials, db=db)
        return principal.user
    except HTTPException:
        return None


def require_active_user(
    current_user: User = Depends(get_current_user),
) -> User:
    """Ensure the authenticated user account is active."""
    if not current_user.is_active:
        raise _auth_http_error(
            status.HTTP_403_FORBIDDEN,
            "account_inactive",
            "আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে।",
        )
    return current_user


def require_role(*allowed_roles: str) -> Callable[[User], User]:
    """Dependency factory enforcing that the authenticated user holds an allowed role."""
    normalized_roles = frozenset(allowed_roles)

    def _role_guard(current_user: User = Depends(require_active_user)) -> User:
        if current_user.role not in normalized_roles:
            raise _auth_http_error(
                status.HTTP_403_FORBIDDEN,
                "insufficient_permissions",
                "এই কাজটি করার অনুমতি আপনার অ্যাকাউন্টে নেই।",
            )
        return current_user

    return _role_guard


require_admin = require_role("admin")
