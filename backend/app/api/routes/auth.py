"""FastAPI authentication routes for PreliPath."""

import uuid

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies.auth import (
    AuthContextPrincipal,
    get_current_principal,
    require_active_user,
    verify_csrf_for_cookie_request,
)
from app.core.config import settings
from app.core.rate_limit import RateLimitStorageError, rate_limiter
from app.core.security import hash_opaque_token
from app.db.dependencies import get_db
from app.models.authentication import AuthSession
from app.models.user import User
from app.schemas.auth import (
    AccountPasswordRequest,
    AuthenticatedResponse,
    ForgotPasswordRequest,
    GenericStatusResponse,
    GoogleAuthRequest,
    GoogleLinkResponse,
    LoginRequest,
    PasswordPolicyResponse,
    RegisterRequest,
    ResendVerificationRequest,
    ResetPasswordRequest,
    SessionInfo,
    SessionsListResponse,
    UserPublic,
    VerificationRequiredResponse,
    VerifyEmailRequest,
)
from app.services.auth.auth_service import (
    AuthDomainError,
    authenticate_with_google,
    get_password_policy,
    link_google_account,
    login_with_password,
    register_pending_user,
    request_password_reset,
    resend_verification_email,
    reset_password_and_login,
    set_or_change_account_password,
    verify_email_and_create_session,
)
from app.services.auth.google_service import GoogleAuthError
from app.services.auth.session_service import (
    SessionError,
    clear_auth_cookies,
    extract_client_metadata,
    resolve_client_ip,
    revoke_all_user_sessions,
    revoke_session,
    rotate_refresh_token,
    set_auth_cookies,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _domain_error_response(error: AuthDomainError) -> JSONResponse:
    content: dict[str, object] = {
        "status": error.code,
        "code": error.code,
        "message": error.message,
    }
    if error.retry_after_seconds is not None:
        content["retry_after_seconds"] = error.retry_after_seconds
    if error.email is not None:
        content["email"] = error.email
    if error.field_errors is not None:
        content["errors"] = error.field_errors
    return JSONResponse(status_code=error.status_code, content=content)


def _enforce_rate_limits(
    db: Session,
    checks: list[tuple[str, str, int]],
) -> JSONResponse | None:
    try:
        allowed, retry_after = rate_limiter.check_many(
            db,
            [
                (bucket, key, limit, settings.rate_limit_window_seconds)
                for bucket, key, limit in checks
            ],
        )
    except RateLimitStorageError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "status": "service_unavailable",
                "code": exc.code,
                "message": exc.message,
            },
        )

    if not allowed:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(retry_after)},
            content={
                "status": "rate_limited",
                "code": "rate_limited",
                "message": f"অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে {retry_after} সেকেন্ড পর আবার চেষ্টা করুন।",
                "retry_after_seconds": retry_after,
            },
        )
    return None


def _build_authenticated_json(
    *,
    user: User,
    access_token: str,
    raw_refresh_token: str,
    include_policy: bool = False,
) -> JSONResponse:
    payload = AuthenticatedResponse(
        access_token=access_token,
        user=UserPublic.model_validate(user),
        password_policy=get_password_policy() if include_policy else None,
    )
    dumped = payload.model_dump(mode="json")
    if not include_policy:
        dumped.pop("password_policy", None)
    response = JSONResponse(
        status_code=status.HTTP_200_OK,
        content=dumped,
    )
    set_auth_cookies(response, raw_refresh_token)
    return response


@router.get(
    "/password-policy",
    response_model=PasswordPolicyResponse,
    summary="Get active password policy",
)
def read_password_policy() -> PasswordPolicyResponse:
    """Expose backend password length constraints to the frontend."""
    return get_password_policy()


@router.post(
    "/register",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=VerificationRequiredResponse,
    summary="Create pending registration and send verification email",
)
def register(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    """Create a pending registration record without inserting into users."""
    _ip_addr, rate_ip = resolve_client_ip(request)
    normalized_email = payload.email.strip().lower()
    rate_error = _enforce_rate_limits(
        db,
        [
            ("auth:register:identity", normalized_email, settings.rate_limit_register_max),
            (
                "auth:register:ip",
                rate_ip,
                settings.rate_limit_register_max * settings.rate_limit_ip_multiplier,
            ),
        ],
    )
    if rate_error is not None:
        return rate_error

    try:
        result = register_pending_user(db, payload)
        return JSONResponse(
            status_code=status.HTTP_202_ACCEPTED,
            content=result.model_dump(mode="json"),
        )
    except AuthDomainError as exc:
        return _domain_error_response(exc)


@router.post(
    "/resend-verification",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=VerificationRequiredResponse,
    summary="Resend email verification link",
)
def resend_verification(
    payload: ResendVerificationRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    """Generate a fresh verification token and resend email respecting cooldown."""
    _ip_addr, rate_ip = resolve_client_ip(request)
    normalized_email = payload.email.strip().lower()
    rate_error = _enforce_rate_limits(
        db,
        [
            (
                "auth:resend_verification:identity",
                normalized_email,
                settings.rate_limit_resend_max,
            ),
            (
                "auth:resend_verification:ip",
                rate_ip,
                settings.rate_limit_resend_max * settings.rate_limit_ip_multiplier,
            ),
        ],
    )
    if rate_error is not None:
        return rate_error

    try:
        result = resend_verification_email(db, payload.email)
        return JSONResponse(
            status_code=status.HTTP_202_ACCEPTED,
            content=result.model_dump(mode="json"),
        )
    except AuthDomainError as exc:
        return _domain_error_response(exc)


@router.post(
    "/verify-email",
    response_model=AuthenticatedResponse,
    summary="Verify pending registration token and establish session",
)
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    """Convert verified pending registration into a real user and active session."""
    user_agent, ip_address, device_info = extract_client_metadata(request)
    _inet_ip, rate_ip = resolve_client_ip(request)
    checks: list[tuple[str, str, int]] = [
        ("auth:verify_email:ip", rate_ip, settings.rate_limit_verify_email_ip_max)
    ]
    cleaned_token = payload.token.strip()
    if cleaned_token:
        checks.append(
            (
                "auth:verify_email:token",
                hash_opaque_token(cleaned_token),
                settings.rate_limit_verify_email_ip_max,
            )
        )
    rate_error = _enforce_rate_limits(db, checks)
    if rate_error is not None:
        return rate_error
    try:
        user, access_token, raw_refresh = verify_email_and_create_session(
            db,
            payload.token,
            user_agent=user_agent,
            ip_address=ip_address,
            device_info=device_info,
        )
        return _build_authenticated_json(
            user=user,
            access_token=access_token,
            raw_refresh_token=raw_refresh,
        )
    except AuthDomainError as exc:
        return _domain_error_response(exc)


@router.post(
    "/login",
    summary="Authenticate with email and password",
)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    """Log in verified user or return verification_required for pending registration."""
    user_agent, ip_address, device_info = extract_client_metadata(request)
    _inet_ip, rate_ip = resolve_client_ip(request)
    normalized_email = payload.email.strip().lower()
    rate_error = _enforce_rate_limits(
        db,
        [
            ("auth:login:identity", normalized_email, settings.rate_limit_login_max),
            (
                "auth:login:ip",
                rate_ip,
                settings.rate_limit_login_max * settings.rate_limit_ip_multiplier,
            ),
        ],
    )
    if rate_error is not None:
        return rate_error

    try:
        outcome = login_with_password(
            db,
            payload,
            user_agent=user_agent,
            ip_address=ip_address,
            device_info=device_info,
        )
    except AuthDomainError as exc:
        return _domain_error_response(exc)

    if isinstance(outcome, VerificationRequiredResponse):
        return JSONResponse(
            status_code=status.HTTP_202_ACCEPTED,
            content=outcome.model_dump(mode="json"),
        )

    user, access_token, raw_refresh = outcome
    return _build_authenticated_json(
        user=user,
        access_token=access_token,
        raw_refresh_token=raw_refresh,
    )


@router.post(
    "/google",
    response_model=AuthenticatedResponse,
    summary="Authenticate using a verified Google ID token",
)
def google_auth(
    payload: GoogleAuthRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    """Verify Google ID token and issue a PreliPath session."""
    user_agent, ip_address, device_info = extract_client_metadata(request)
    _inet_ip, rate_ip = resolve_client_ip(request)
    rate_error = _enforce_rate_limits(
        db,
        [("auth:google:ip", rate_ip, settings.rate_limit_google_ip_max)],
    )
    if rate_error is not None:
        return rate_error
    try:
        user, access_token, raw_refresh = authenticate_with_google(
            db,
            payload.id_token,
            user_agent=user_agent,
            ip_address=ip_address,
            device_info=device_info,
        )
        return _build_authenticated_json(
            user=user,
            access_token=access_token,
            raw_refresh_token=raw_refresh,
        )
    except GoogleAuthError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={"status": exc.code, "code": exc.code, "message": str(exc)},
        )
    except AuthDomainError as exc:
        return _domain_error_response(exc)


@router.post(
    "/refresh",
    response_model=AuthenticatedResponse,
    summary="Rotate HttpOnly refresh cookie and issue a fresh access JWT",
)
def refresh_session(
    request: Request,
    db: Session = Depends(get_db),
    _: None = Depends(verify_csrf_for_cookie_request),
) -> Response:
    """Rotate opaque refresh token cookie and detect replay reuse."""
    raw_refresh = request.cookies.get(settings.refresh_cookie_name, "")
    try:
        user, _session, access_token, new_raw_refresh = rotate_refresh_token(
            db, raw_refresh
        )
        return _build_authenticated_json(
            user=user,
            access_token=access_token,
            raw_refresh_token=new_raw_refresh,
        )
    except SessionError as exc:
        response = JSONResponse(
            status_code=exc.status_code,
            content={"status": exc.code, "code": exc.code, "message": str(exc)},
        )
        clear_auth_cookies(response)
        return response


@router.post(
    "/logout",
    response_model=GenericStatusResponse,
    summary="Revoke current browser session and clear cookies",
)
def logout(
    request: Request,
    db: Session = Depends(get_db),
    _: None = Depends(verify_csrf_for_cookie_request),
) -> Response:
    """Revoke the active session identified by Bearer token or refresh cookie."""
    session_id_to_revoke: uuid.UUID | None = None

    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        try:
            from app.core.security import decode_access_token

            claims = decode_access_token(auth_header.split(" ", 1)[1].strip())
            session_id_to_revoke = uuid.UUID(str(claims["sid"]))
        except Exception:
            session_id_to_revoke = None

    if session_id_to_revoke is None:
        raw_refresh = request.cookies.get(settings.refresh_cookie_name)
        if raw_refresh:
            from app.core.security import hash_opaque_token
            from app.models.authentication import AuthRefreshToken

            token_row = db.scalar(
                select(AuthRefreshToken).where(
                    AuthRefreshToken.token_hash == hash_opaque_token(raw_refresh)
                )
            )
            if token_row is not None:
                session_id_to_revoke = token_row.session_id

    if session_id_to_revoke is not None:
        revoke_session(db, session_id_to_revoke)
        db.commit()

    response = JSONResponse(
        status_code=status.HTTP_200_OK,
        content=GenericStatusResponse(
            status="logged_out",
            message="সফলভাবে লগআউট সম্পন্ন হয়েছে।",
        ).model_dump(mode="json"),
    )
    clear_auth_cookies(response)
    return response


@router.post(
    "/logout-all",
    response_model=GenericStatusResponse,
    summary="Revoke all sessions belonging to the authenticated user",
)
def logout_all(
    principal: AuthContextPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
    _: None = Depends(verify_csrf_for_cookie_request),
) -> Response:
    """Revoke every active device session for the authenticated user."""
    revoke_all_user_sessions(db, principal.user.id)
    db.commit()

    response = JSONResponse(
        status_code=status.HTTP_200_OK,
        content=GenericStatusResponse(
            status="logged_out_all",
            message="সকল ডিভাইস থেকে সফলভাবে লগআউট সম্পন্ন হয়েছে।",
        ).model_dump(mode="json"),
    )
    clear_auth_cookies(response)
    return response


@router.get(
    "/me",
    response_model=UserPublic,
    summary="Get the currently authenticated user",
)
def read_current_user(
    current_user: User = Depends(require_active_user),
) -> UserPublic:
    """Return safe profile details for the authenticated user."""
    return UserPublic.model_validate(current_user)


@router.post(
    "/forgot-password",
    response_model=GenericStatusResponse,
    summary="Request a password reset email",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    """Always return a generic response regardless of account existence."""
    _inet_ip, rate_ip = resolve_client_ip(request)
    normalized_email = payload.email.strip().lower()
    rate_error = _enforce_rate_limits(
        db,
        [
            (
                "auth:forgot_password:identity",
                normalized_email,
                settings.rate_limit_forgot_max,
            ),
            (
                "auth:forgot_password:ip",
                rate_ip,
                settings.rate_limit_forgot_max * settings.rate_limit_ip_multiplier,
            ),
        ],
    )
    if rate_error is not None:
        return rate_error

    request_password_reset(db, payload)
    return JSONResponse(
        status_code=status.HTTP_200_OK,
        content=GenericStatusResponse(
            status="password_reset_email_sent",
            message="If an account exists, reset instructions have been sent.",
        ).model_dump(mode="json"),
    )


@router.post(
    "/reset-password",
    response_model=AuthenticatedResponse,
    summary="Reset password using single-use token and log in automatically",
)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    """Update password, revoke prior sessions, and issue a fresh authenticated session."""
    user_agent, ip_address, device_info = extract_client_metadata(request)
    _inet_ip, rate_ip = resolve_client_ip(request)
    checks: list[tuple[str, str, int]] = [
        (
            "auth:reset_password:ip",
            rate_ip,
            settings.rate_limit_reset_password_ip_max,
        )
    ]
    cleaned_token = payload.token.strip()
    if cleaned_token:
        checks.append(
            (
                "auth:reset_password:token",
                hash_opaque_token(cleaned_token),
                settings.rate_limit_reset_password_ip_max,
            )
        )
    rate_error = _enforce_rate_limits(db, checks)
    if rate_error is not None:
        return rate_error
    try:
        user, access_token, raw_refresh = reset_password_and_login(
            db,
            raw_token=payload.token,
            new_password=payload.new_password,
            user_agent=user_agent,
            ip_address=ip_address,
            device_info=device_info,
        )
        return _build_authenticated_json(
            user=user,
            access_token=access_token,
            raw_refresh_token=raw_refresh,
        )
    except AuthDomainError as exc:
        return _domain_error_response(exc)


@router.get(
    "/sessions",
    response_model=SessionsListResponse,
    summary="List device sessions for the authenticated user",
)
def list_sessions(
    principal: AuthContextPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> SessionsListResponse:
    """Return active and recent device sessions for the authenticated user."""
    rows = db.scalars(
        select(AuthSession)
        .where(AuthSession.user_id == principal.user.id)
        .order_by(AuthSession.created_at.desc())
    ).all()

    return SessionsListResponse(
        sessions=[
            SessionInfo(
                id=row.id,
                device_info=row.device_info,
                user_agent=row.user_agent,
                ip_address=str(row.ip_address) if row.ip_address else None,
                created_at=row.created_at,
                last_used_at=row.last_used_at,
                expires_at=row.expires_at,
                revoked_at=row.revoked_at,
                is_current=row.id == principal.session_id,
            )
            for row in rows
        ]
    )


@router.delete(
    "/sessions/{session_id}",
    response_model=GenericStatusResponse,
    summary="Revoke a specific device session belonging to the authenticated user",
)
def revoke_user_session_by_id(
    session_id: uuid.UUID,
    principal: AuthContextPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> Response:
    """Revoke one of the current user's sessions by ID."""
    target = db.get(AuthSession, session_id)
    if target is None or target.user_id != principal.user.id:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={
                "status": "session_not_found",
                "code": "session_not_found",
                "message": "সংশ্লিষ্ট সেশনটি পাওয়া যায়নি।",
            },
        )

    revoke_session(db, target.id)
    db.commit()

    response = JSONResponse(
        status_code=status.HTTP_200_OK,
        content=GenericStatusResponse(
            status="session_revoked",
            message="সেশনটি সফলভাবে বাতিল করা হয়েছে।",
        ).model_dump(mode="json"),
    )
    if target.id == principal.session_id:
        clear_auth_cookies(response)
    return response


@router.post(
    "/link/google",
    response_model=GoogleLinkResponse,
    summary="Explicitly link a verified Google account to the logged-in user",
)
def link_google(
    payload: GoogleAuthRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> Response:
    """Attach a Google identity after verifying ownership via an active session."""
    try:
        linked = link_google_account(db, current_user, payload.id_token)
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content=GoogleLinkResponse(
                message="Google অ্যাকাউন্ট সফলভাবে যুক্ত হয়েছে।",
                provider_email=linked.provider_email or current_user.email,
            ).model_dump(mode="json"),
        )
    except GoogleAuthError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={"status": exc.code, "code": exc.code, "message": str(exc)},
        )
    except AuthDomainError as exc:
        return _domain_error_response(exc)


@router.post(
    "/password",
    response_model=UserPublic,
    summary="Create a password (for Google-only accounts) or change existing password",
)
def update_account_password(
    payload: AccountPasswordRequest,
    current_user: User = Depends(require_active_user),
    db: Session = Depends(get_db),
) -> Response:
    """Allow an authenticated user to set an initial password or update their current one."""
    try:
        updated_user = set_or_change_account_password(
            db,
            current_user,
            current_password=payload.current_password,
            new_password=payload.new_password,
        )
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content=UserPublic.model_validate(updated_user).model_dump(mode="json"),
        )
    except AuthDomainError as exc:
        return _domain_error_response(exc)
