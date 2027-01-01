"""Cryptographic utilities for Argon2id passwords, opaque tokens, and JWT access tokens."""

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import settings

_PASSWORD_HASHER = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
    type=Type.ID,
)


class TokenValidationError(Exception):
    """Raised when a JWT access token fails validation."""

    def __init__(self, message: str, code: str = "token_invalid") -> None:
        super().__init__(message)
        self.code = code


def hash_password(plain_password: str) -> str:
    """Hash a plain-text password using Argon2id."""
    return _PASSWORD_HASHER.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plain-text password against an Argon2id hash."""
    if not password_hash:
        return False
    try:
        return _PASSWORD_HASHER.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    """Return True if an Argon2id hash should be re-hashed with updated parameters."""
    try:
        return _PASSWORD_HASHER.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False


def validate_password_strength(password: str) -> str | None:
    """Return a Bengali validation message if password violates policy, else None."""
    if not password or not password.strip():
        return "পাসওয়ার্ড খালি রাখা যাবে না।"
    if len(password) < settings.password_min_length:
        return f"পাসওয়ার্ড কমপক্ষে {settings.password_min_length} অক্ষরের হতে হবে।"
    if len(password) > settings.password_max_length:
        return f"পাসওয়ার্ড সর্বোচ্চ {settings.password_max_length} অক্ষরের হতে পারে।"
    return None


def generate_opaque_token(nbytes: int = 32) -> str:
    """Generate a URL-safe cryptographically secure random opaque token."""
    return secrets.token_urlsafe(nbytes)


def hash_opaque_token(raw_token: str) -> str:
    """Hash a high-entropy opaque token with SHA-256 before database storage."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def constant_time_equals(a: str, b: str) -> bool:
    """Compare two strings in constant time."""
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def create_access_token(
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    role: str,
) -> str:
    """Create a short-lived signed JWT access token without sensitive claims."""
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "sid": str(session_id),
        "role": role,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "jti": str(uuid.uuid4()),
        "type": "access",
    }
    return jwt.encode(
        payload,
        settings.require_jwt_secret_key(),
        algorithm=settings.jwt_algorithm,
    )


def decode_access_token(token: str) -> dict[str, Any]:
    """Validate JWT signature, issuer, audience, expiry, and access token purpose."""
    try:
        payload = jwt.decode(
            token,
            settings.require_jwt_secret_key(),
            algorithms=[settings.jwt_algorithm],
            issuer=settings.jwt_issuer,
            audience=settings.jwt_audience,
            options={"require": ["sub", "sid", "iss", "aud", "iat", "exp", "jti", "type"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise TokenValidationError("অ্যাক্সেস টোকেনের মেয়াদ শেষ হয়েছে।", code="token_expired") from exc
    except jwt.PyJWTError as exc:
        raise TokenValidationError("অ্যাক্সেস টোকেন সঠিক নয়।", code="token_invalid") from exc

    if payload.get("type") != "access":
        raise TokenValidationError("টোকেনের ধরন সঠিক নয়।", code="token_invalid")

    return payload
