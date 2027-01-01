"""Application configuration loaded from environment variables."""

from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
import os
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env", override=True)


def _parse_origins(raw_origins: str | None) -> list[str]:
    """Parse comma-separated CORS origins into a clean list."""
    default_origins = [
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ]
    if not raw_origins:
        return default_origins
    origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
    return origins or default_origins


def _parse_csv_list(raw_value: str | None) -> list[str]:
    """Parse a comma-separated configuration value into a trimmed list."""
    if not raw_value:
        return []
    return [item.strip() for item in raw_value.split(",") if item.strip()]


def _parse_bool(raw_value: str | None, default: bool) -> bool:
    if raw_value is None or raw_value.strip() == "":
        return default
    return raw_value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_int(raw_value: str | None, default: int, minimum: int = 1) -> int:
    if raw_value is None or raw_value.strip() == "":
        return default
    try:
        parsed = int(raw_value.strip())
    except ValueError:
        return default
    return parsed if parsed >= minimum else default


def _parse_decimal(
    raw_value: str | None,
    default: str,
    minimum: Decimal = Decimal("0.00"),
) -> Decimal:
    candidate = raw_value.strip() if raw_value and raw_value.strip() else default
    try:
        parsed = Decimal(candidate).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        return Decimal(default).quantize(Decimal("0.01"))
    return parsed if parsed >= minimum else Decimal(default).quantize(Decimal("0.01"))


def validate_database_url(database_url: str | None) -> str:
    """Validate that DATABASE_URL is present and non-empty."""
    if not database_url or not database_url.strip():
        raise ValueError(
            "DATABASE_URL environment variable is required and cannot be empty."
        )
    return database_url.strip()


def redact_database_url(database_url: str | None) -> str:
    """Return a credential-redacted database URL safe for logs and diagnostics."""
    if not database_url or not database_url.strip():
        return "<not-configured>"

    parsed = urlsplit(database_url.strip())
    if not parsed.hostname:
        return "<configured>"

    netloc = parsed.hostname
    if parsed.port:
        netloc = f"{netloc}:{parsed.port}"
    if parsed.username:
        netloc = f"{parsed.username}:***@{netloc}"

    return urlunsplit((parsed.scheme, netloc, parsed.path, parsed.query, ""))


@dataclass(frozen=True)
class Settings:
    """Immutable application settings."""

    app_name: str = field(
        default_factory=lambda: os.getenv("APP_NAME", "PreliPath API")
    )
    app_description: str = (
        "Backend API for the PreliPath BCS Preliminary Preparation Platform."
    )
    app_version: str = "0.1.0"
    app_env: str = field(
        default_factory=lambda: os.getenv("APP_ENV", "development").strip()
    )
    app_debug: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("APP_DEBUG"), True)
    )
    api_v1_prefix: str = field(
        default_factory=lambda: os.getenv("API_V1_PREFIX", "/api/v1").strip()
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_origins(os.getenv("CORS_ORIGINS"))
    )
    frontend_url: str = field(
        default_factory=lambda: os.getenv(
            "FRONTEND_URL", "http://127.0.0.1:5173"
        ).strip().rstrip("/")
    )
    database_url: str = field(
        default_factory=lambda: os.getenv("DATABASE_URL", "").strip()
    )

    # JWT and Cookie settings
    jwt_secret_key: str = field(
        default_factory=lambda: os.getenv("JWT_SECRET_KEY", "").strip()
    )
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = field(
        default_factory=lambda: os.getenv("JWT_ISSUER", "prelipath-api").strip()
    )
    jwt_audience: str = field(
        default_factory=lambda: os.getenv("JWT_AUDIENCE", "prelipath-web").strip()
    )
    access_token_expire_minutes: int = field(
        default_factory=lambda: _parse_int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES"), 10)
    )
    refresh_token_expire_days: int = field(
        default_factory=lambda: _parse_int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS"), 30)
    )
    cookie_secure: bool = field(
        default_factory=lambda: _parse_bool(
            os.getenv("COOKIE_SECURE"),
            os.getenv("APP_ENV", "development").strip().lower() == "production",
        )
    )
    cookie_samesite: str = field(
        default_factory=lambda: os.getenv("COOKIE_SAMESITE", "lax").strip().lower()
    )
    refresh_cookie_name: str = "prelipath_refresh_token"
    csrf_cookie_name: str = "prelipath_csrf"

    # Google OAuth settings
    google_client_id: str = field(
        default_factory=lambda: os.getenv("GOOGLE_CLIENT_ID", "").strip()
    )

    # AgentMail transactional email settings
    email_provider: str = field(
        default_factory=lambda: os.getenv("EMAIL_PROVIDER", "agentmail").strip().lower()
    )
    agentmail_api_key: str = field(
        default_factory=lambda: os.getenv("AGENTMAIL_API_KEY", "").strip()
    )
    agentmail_inbox_id: str = field(
        default_factory=lambda: os.getenv(
            "AGENTMAIL_INBOX_ID", "naim-programmer@agentmail.to"
        ).strip()
    )
    email_timeout_seconds: float = field(
        default_factory=lambda: float(_parse_int(os.getenv("EMAIL_TIMEOUT_SECONDS"), 10))
    )

    # Verification and reset lifetimes
    email_verification_expire_hours: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("EMAIL_VERIFICATION_EXPIRE_HOURS"), 24
        )
    )
    email_resend_cooldown_seconds: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("EMAIL_RESEND_COOLDOWN_SECONDS"), 60
        )
    )
    password_reset_expire_minutes: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("PASSWORD_RESET_EXPIRE_MINUTES"), 30
        )
    )

    # Rate limits (per window)
    rate_limit_window_seconds: int = field(
        default_factory=lambda: _parse_int(os.getenv("RATE_LIMIT_WINDOW_SECONDS"), 300)
    )
    rate_limit_ip_multiplier: int = field(
        default_factory=lambda: _parse_int(os.getenv("RATE_LIMIT_IP_MULTIPLIER"), 5)
    )
    rate_limit_login_max: int = field(
        default_factory=lambda: _parse_int(os.getenv("RATE_LIMIT_LOGIN_MAX"), 10)
    )
    rate_limit_register_max: int = field(
        default_factory=lambda: _parse_int(os.getenv("RATE_LIMIT_REGISTER_MAX"), 5)
    )
    rate_limit_resend_max: int = field(
        default_factory=lambda: _parse_int(os.getenv("RATE_LIMIT_RESEND_MAX"), 5)
    )
    rate_limit_forgot_max: int = field(
        default_factory=lambda: _parse_int(os.getenv("RATE_LIMIT_FORGOT_MAX"), 5)
    )
    rate_limit_google_ip_max: int = field(
        default_factory=lambda: _parse_int(os.getenv("RATE_LIMIT_GOOGLE_IP_MAX"), 20)
    )
    rate_limit_verify_email_ip_max: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("RATE_LIMIT_VERIFY_EMAIL_IP_MAX"), 20
        )
    )
    rate_limit_reset_password_ip_max: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("RATE_LIMIT_RESET_PASSWORD_IP_MAX"), 10
        )
    )
    trusted_proxy_ips: list[str] = field(
        default_factory=lambda: _parse_csv_list(os.getenv("TRUSTED_PROXY_IPS"))
    )
    auth_cleanup_interval_seconds: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("AUTH_CLEANUP_INTERVAL_SECONDS"), 900
        )
    )

    # Password policy
    password_min_length: int = 8
    password_max_length: int = 128

    # Subscription & simulated checkout settings
    # SECURITY WARNING: Enabling SIMULATED_CHECKOUT_ENABLED permits instant Pro activation
    # without processing real money. Keep false in real production payment environments.
    simulated_checkout_enabled: bool = field(
        default_factory=lambda: _parse_bool(
            os.getenv("SIMULATED_CHECKOUT_ENABLED"), True
        )
    )
    simulated_checkout_expire_minutes: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("SIMULATED_CHECKOUT_EXPIRE_MINUTES"), 30
        )
    )
    subscription_currency: str = field(
        default_factory=lambda: (
            os.getenv("SUBSCRIPTION_CURRENCY", "BDT").strip().upper() or "BDT"
        )[:3]
    )
    # Demo configurable pricing (update before commercial launch)
    pro_monthly_price: Decimal = field(
        default_factory=lambda: _parse_decimal(
            os.getenv("PRO_MONTHLY_PRICE"), "199.00", minimum=Decimal("1.00")
        )
    )
    pro_yearly_price: Decimal = field(
        default_factory=lambda: _parse_decimal(
            os.getenv("PRO_YEARLY_PRICE"), "1990.00", minimum=Decimal("1.00")
        )
    )

    # Gemini Interactions API & AI Explainer settings
    ai_provider: str = field(
        default_factory=lambda: os.getenv("AI_PROVIDER", "gemini").strip().lower()
        or "gemini"
    )
    gemini_api_key: str = field(
        default_factory=lambda: os.getenv("GEMINI_API_KEY", "").strip(),
        repr=False,
    )
    gemini_model: str = field(
        default_factory=lambda: os.getenv("GEMINI_MODEL", "gemini-4-hydrogen").strip()
        or "gemini-4-hydrogen"
    )
    gemini_api_base_url: str = field(
        default_factory=lambda: os.getenv(
            "GEMINI_API_BASE_URL", "https://generativelanguage.googleapis.com"
        )
        .strip()
        .rstrip("/")
        or "https://generativelanguage.googleapis.com"
    )
    gemini_api_version: str = field(
        default_factory=lambda: os.getenv("GEMINI_API_VERSION", "v1beta").strip()
        or "v1beta"
    )
    ai_request_timeout: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("AI_REQUEST_TIMEOUT"), 30, minimum=1
        )
    )
    ai_max_output_tokens: int = field(
        default_factory=lambda: _parse_int(
            os.getenv("AI_MAX_OUTPUT_TOKENS"), 2048, minimum=64
        )
    )
    ai_thinking_level: str = field(
        default_factory=lambda: os.getenv("AI_THINKING_LEVEL", "low").strip().lower()
        or "low"
    )

    def require_database_url(self) -> str:
        """Return a validated DATABASE_URL or raise ValueError if missing."""
        return validate_database_url(self.database_url)

    def require_jwt_secret_key(self) -> str:
        """Return a validated JWT signing key or raise RuntimeError if missing."""
        if not self.jwt_secret_key:
            raise RuntimeError(
                "JWT_SECRET_KEY environment variable is required for authentication."
            )
        return self.jwt_secret_key


settings = Settings()
