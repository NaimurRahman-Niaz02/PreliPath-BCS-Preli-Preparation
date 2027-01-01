"""Transactional email service exports powered by AgentMail."""

from app.services.email.agentmail_client import (
    AgentMailClient,
    EmailDeliveryError,
    EmailDeliveryResult,
    InboxVerificationResult,
    agentmail_client,
)
from app.services.email.email_service import (
    EmailService,
    email_service,
    send_password_reset_email,
    send_verification_email,
)

__all__ = [
    "AgentMailClient",
    "EmailDeliveryError",
    "EmailDeliveryResult",
    "EmailService",
    "InboxVerificationResult",
    "agentmail_client",
    "email_service",
    "send_password_reset_email",
    "send_verification_email",
]
