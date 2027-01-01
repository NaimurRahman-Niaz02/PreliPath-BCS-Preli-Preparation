"""Pydantic schemas for PreliPath authentication requests and responses."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validate_clean_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not cleaned or "@" not in cleaned or "." not in cleaned.split("@", 1)[-1]:
        raise ValueError("সঠিক ইমেইল ঠিকানা লিখুন।")
    return cleaned


class RegisterRequest(BaseModel):
    """Request payload for email/password pending registration."""

    full_name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    target_bcs_batch: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("full_name", "target_bcs_batch")
    @classmethod
    def _strip_required(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("এই তথ্যটি আবশ্যক।")
        return stripped

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        return _validate_clean_email(value)


class LoginRequest(BaseModel):
    """Request payload for email/password authentication."""

    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        return _validate_clean_email(value)


class GoogleAuthRequest(BaseModel):
    """Request payload containing a Google Identity Services ID token."""

    id_token: str = Field(min_length=10)


class VerifyEmailRequest(BaseModel):
    """Request payload containing the email verification token."""

    token: str = Field(min_length=10)


class ResendVerificationRequest(BaseModel):
    """Request payload to resend an email verification link."""

    email: str = Field(min_length=3, max_length=255)

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        return _validate_clean_email(value)


class ForgotPasswordRequest(BaseModel):
    """Request payload to initiate password recovery."""

    email: str = Field(min_length=3, max_length=255)

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        return _validate_clean_email(value)


class ResetPasswordRequest(BaseModel):
    """Request payload to complete password reset with a single-use token."""

    token: str = Field(min_length=10)
    new_password: str = Field(min_length=1, max_length=128)


class AccountPasswordRequest(BaseModel):
    """Request payload for setting or changing password from an authenticated session."""

    current_password: str | None = Field(default=None, max_length=128)
    new_password: str = Field(min_length=1, max_length=128)


class PasswordPolicyResponse(BaseModel):
    """Backend-enforced password policy exposed to the frontend."""

    min_length: int
    max_length: int
    description: str


class UserPublic(BaseModel):
    """Safe public representation of an authenticated PreliPath user."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    role: str
    target_bcs_batch: str | None = None
    is_active: bool
    has_password: bool = False
    auth_providers: list[str] = Field(default_factory=list)
    email_verified_at: datetime | None = None


class AuthenticatedResponse(BaseModel):
    """Response returned upon establishing an authenticated session."""

    status: str = "authenticated"
    access_token: str
    token_type: str = "bearer"
    user: UserPublic
    password_policy: PasswordPolicyResponse | None = None


class VerificationRequiredResponse(BaseModel):
    """Response returned when registration or login requires email verification."""

    status: str = "verification_required"
    message: str
    email: str
    retry_after_seconds: int = 60
    email_delivery_status: str | None = None


class GenericStatusResponse(BaseModel):
    """Generic status response for logout, password reset request, or session actions."""

    status: str
    message: str


class SessionInfo(BaseModel):
    """Metadata describing an active or historical user device session."""

    id: uuid.UUID
    device_info: str | None = None
    user_agent: str | None = None
    ip_address: str | None = None
    created_at: datetime
    last_used_at: datetime | None = None
    expires_at: datetime
    revoked_at: datetime | None = None
    is_current: bool = False


class SessionsListResponse(BaseModel):
    """List of device sessions belonging to the authenticated user."""

    sessions: list[SessionInfo]


class GoogleLinkResponse(BaseModel):
    """Confirmation after linking a Google identity to the current user."""

    status: str = "google_linked"
    message: str
    provider: str = "google"
    provider_email: str
