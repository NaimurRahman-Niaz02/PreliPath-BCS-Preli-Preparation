"""High-level transactional email service powered by AgentMail."""

import logging
from urllib.parse import quote

from app.core.config import settings
from app.services.email.agentmail_client import (
    AgentMailClient,
    EmailDeliveryError,
    EmailDeliveryResult,
    agentmail_client,
)
from app.services.email.email_templates import (
    render_password_reset_email,
    render_verification_email,
)

logger = logging.getLogger(__name__)


def send_verification_email(
    *,
    to_email: str,
    full_name: str,
    verification_url: str,
    client: AgentMailClient | None = None,
) -> EmailDeliveryResult:
    """Send a Bangla verification email containing the provided frontend link."""
    active_client = client or agentmail_client
    subject, html_content, text_content = render_verification_email(
        full_name=full_name,
        verification_url=verification_url,
        expire_hours=settings.email_verification_expire_hours,
    )
    try:
        result = active_client.send_transactional_email(
            to_email=to_email,
            to_name=full_name,
            subject=subject,
            html_content=html_content,
            text_content=text_content,
        )
        logger.info(
            "Submitted registration verification email via AgentMail (domain=%s, id=%s)",
            to_email.split("@")[-1],
            result.message_id,
        )
        return result
    except EmailDeliveryError:
        logger.warning(
            "Failed submitting registration verification email (domain=%s)",
            to_email.split("@")[-1],
        )
        raise


def send_password_reset_email(
    *,
    to_email: str,
    full_name: str,
    reset_url: str,
    client: AgentMailClient | None = None,
) -> EmailDeliveryResult:
    """Send a Bangla password-reset email containing the provided frontend link."""
    active_client = client or agentmail_client
    subject, html_content, text_content = render_password_reset_email(
        full_name=full_name,
        reset_url=reset_url,
        expire_minutes=settings.password_reset_expire_minutes,
    )
    try:
        result = active_client.send_transactional_email(
            to_email=to_email,
            to_name=full_name,
            subject=subject,
            html_content=html_content,
            text_content=text_content,
        )
        logger.info(
            "Submitted password reset email via AgentMail (domain=%s, id=%s)",
            to_email.split("@")[-1],
            result.message_id,
        )
        return result
    except EmailDeliveryError:
        logger.warning(
            "Failed submitting password reset email (domain=%s)",
            to_email.split("@")[-1],
        )
        raise


class EmailService:
    """Orchestrates transactional auth emails without exposing tokens or secrets."""

    def __init__(self, client: AgentMailClient | None = None) -> None:
        self._client = client or agentmail_client

    def send_registration_verification_email(
        self,
        *,
        to_email: str,
        full_name: str,
        raw_token: str,
    ) -> EmailDeliveryResult:
        """Build verification link from FRONTEND_URL and send verification email."""
        verification_url = (
            f"{settings.frontend_url}/verify-email?token={quote(raw_token, safe='')}"
        )
        return send_verification_email(
            to_email=to_email,
            full_name=full_name,
            verification_url=verification_url,
            client=self._client,
        )

    def send_password_reset_email(
        self,
        *,
        to_email: str,
        full_name: str,
        raw_token: str,
    ) -> EmailDeliveryResult:
        """Build reset link from FRONTEND_URL and send password-reset email."""
        reset_url = (
            f"{settings.frontend_url}/reset-password?token={quote(raw_token, safe='')}"
        )
        return send_password_reset_email(
            to_email=to_email,
            full_name=full_name,
            reset_url=reset_url,
            client=self._client,
        )


email_service = EmailService()
