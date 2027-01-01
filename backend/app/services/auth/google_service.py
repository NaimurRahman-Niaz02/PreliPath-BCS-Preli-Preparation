"""Google Identity Services ID token verification."""

from dataclasses import dataclass

from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.core.config import settings

_VALID_GOOGLE_ISSUERS = frozenset({"accounts.google.com", "https://accounts.google.com"})


class GoogleAuthError(Exception):
    """Raised when Google ID token verification fails or Google OAuth is unconfigured."""

    def __init__(self, message: str, code: str = "token_invalid", status_code: int = 401) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class GoogleIdentity:
    """Verified Google user claims extracted from a validated ID token."""

    sub: str
    email: str
    full_name: str
    email_verified: bool


def verify_google_id_token(raw_id_token: str) -> GoogleIdentity:
    """Verify a Google ID token signature, issuer, audience, expiry, and email verification."""
    if not settings.google_client_id:
        raise GoogleAuthError(
            "Google সাইন-ইন সার্ভার কনফিগার করা হয়নি।",
            code="google_not_configured",
            status_code=503,
        )

    if not raw_id_token or not raw_id_token.strip():
        raise GoogleAuthError("Google ID টোকেন প্রদান করা হয়নি।", code="token_invalid", status_code=400)

    try:
        claims = google_id_token.verify_oauth2_token(
            raw_id_token.strip(),
            google_requests.Request(),
            audience=settings.google_client_id,
        )
    except ValueError as exc:
        raise GoogleAuthError(
            "Google পরিচয় যাচাই করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
            code="token_invalid",
            status_code=401,
        ) from exc

    issuer = claims.get("iss")
    if issuer not in _VALID_GOOGLE_ISSUERS:
        raise GoogleAuthError("Google টোকেনের issuer সঠিক নয়।", code="token_invalid", status_code=401)

    sub = claims.get("sub")
    email = claims.get("email")
    email_verified = bool(claims.get("email_verified"))

    if not sub or not email:
        raise GoogleAuthError("Google অ্যাকাউন্ট থেকে প্রয়োজনীয় তথ্য পাওয়া যায়নি।", code="token_invalid", status_code=401)

    if not email_verified:
        raise GoogleAuthError(
            "Google অ্যাকাউন্টের ইমেইলটি যাচাইকৃত নয়।",
            code="google_email_unverified",
            status_code=403,
        )

    full_name = (claims.get("name") or email.split("@")[0]).strip()[:120]

    return GoogleIdentity(
        sub=str(sub),
        email=str(email).strip().lower(),
        full_name=full_name,
        email_verified=email_verified,
    )
