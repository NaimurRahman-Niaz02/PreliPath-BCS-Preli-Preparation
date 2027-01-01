"""AgentMail Python SDK transactional email client."""

from dataclasses import dataclass
import logging
from threading import Lock

from agentmail import AgentMail
from agentmail.core.api_error import ApiError
import anyio
import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class EmailDeliveryError(Exception):
    """Raised when transactional email delivery fails, times out, or is misconfigured."""


@dataclass(frozen=True)
class EmailDeliveryResult:
    """Structured result returned after a successful email provider submission."""

    provider: str
    message_id: str
    thread_id: str | None = None
    inbox_id: str | None = None


@dataclass(frozen=True)
class InboxVerificationResult:
    """Resolved AgentMail sender inbox metadata."""

    inbox_id: str
    email: str | None
    display_name: str | None
    status: str | None


class AgentMailClient:
    """Thread-safe wrapper around the official AgentMail Python SDK."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._cached_key: tuple[str, float] | None = None
        self._cached_client: AgentMail | None = None
        self._resolved_inbox_map: dict[str, str] = {}

    def _get_client(self) -> AgentMail:
        if settings.email_provider != "agentmail":
            raise EmailDeliveryError("Unsupported email provider configured.")

        if not settings.agentmail_api_key:
            raise EmailDeliveryError("AgentMail API key is not configured.")

        if not settings.agentmail_inbox_id:
            raise EmailDeliveryError("AgentMail sender inbox ID is not configured.")

        cache_key = (settings.agentmail_api_key, settings.email_timeout_seconds)
        with self._lock:
            if self._cached_client is None or self._cached_key != cache_key:
                self._cached_client = AgentMail(
                    api_key=settings.agentmail_api_key,
                    timeout=settings.email_timeout_seconds,
                )
                self._cached_key = cache_key
                self._resolved_inbox_map.clear()
            return self._cached_client

    def verify_inbox(self, inbox_id: str | None = None) -> InboxVerificationResult:
        """Verify that the configured AgentMail inbox is accessible and return its actual ID."""
        client = self._get_client()
        target = (inbox_id or settings.agentmail_inbox_id).strip()
        if not target:
            raise EmailDeliveryError("AgentMail sender inbox ID is not configured.")

        try:
            inbox = client.inboxes.get(target)
        except ApiError as exc:
            if exc.status_code == 404:
                try:
                    listed = client.inboxes.list()
                    inboxes = getattr(listed, "inboxes", None) or []
                    matched = next(
                        (
                            item
                            for item in inboxes
                            if (getattr(item, "email", "") or "").strip().lower()
                            == target.lower()
                            or (getattr(item, "inbox_id", "") or "").strip().lower()
                            == target.lower()
                        ),
                        None,
                    )
                    if matched is None:
                        raise EmailDeliveryError(
                            "Configured AgentMail inbox was not found."
                        ) from exc
                    inbox = matched
                except ApiError as list_exc:
                    logger.warning(
                        "AgentMail inbox lookup failed (status=%s)",
                        list_exc.status_code,
                    )
                    raise EmailDeliveryError(
                        "Failed to verify AgentMail sender inbox."
                    ) from list_exc
            else:
                logger.warning(
                    "AgentMail inbox verification rejected (status=%s)",
                    exc.status_code,
                )
                raise EmailDeliveryError(
                    "Failed to verify AgentMail sender inbox."
                ) from exc
        except (httpx.HTTPError, TimeoutError, OSError) as exc:
            logger.warning("AgentMail network error during inbox verification: %s", type(exc).__name__)
            raise EmailDeliveryError(
                "Unable to connect to AgentMail while verifying sender inbox."
            ) from exc

        actual_id = getattr(inbox, "inbox_id", None) or target
        with self._lock:
            self._resolved_inbox_map[target] = actual_id

        return InboxVerificationResult(
            inbox_id=actual_id,
            email=getattr(inbox, "email", None),
            display_name=getattr(inbox, "display_name", None),
            status=getattr(inbox, "status", None),
        )

    def _resolve_inbox_id(self) -> str:
        configured = settings.agentmail_inbox_id.strip()
        with self._lock:
            cached = self._resolved_inbox_map.get(configured)
        if cached:
            return cached
        return configured

    def send_transactional_email(
        self,
        *,
        to_email: str,
        to_name: str | None = None,
        subject: str,
        html_content: str,
        text_content: str,
    ) -> EmailDeliveryResult:
        """Send an email via AgentMail synchronously and verify the returned message ID."""
        client = self._get_client()

        recipient = (to_email or "").strip()
        if not recipient or "@" not in recipient or "." not in recipient.split("@", 1)[-1]:
            raise EmailDeliveryError("Invalid recipient email address.")

        inbox_id = self._resolve_inbox_id()

        try:
            response = client.inboxes.messages.send(
                inbox_id,
                to=recipient,
                subject=subject,
                text=text_content,
                html=html_content,
            )
        except ApiError as exc:
            if exc.status_code == 404:
                resolved = self.verify_inbox(settings.agentmail_inbox_id)
                if resolved.inbox_id != inbox_id:
                    try:
                        response = client.inboxes.messages.send(
                            resolved.inbox_id,
                            to=recipient,
                            subject=subject,
                            text=text_content,
                            html=html_content,
                        )
                        inbox_id = resolved.inbox_id
                    except (ApiError, httpx.HTTPError, TimeoutError, OSError) as retry_exc:
                        logger.warning(
                            "AgentMail delivery rejected after inbox resolution (%s)",
                            type(retry_exc).__name__,
                        )
                        raise EmailDeliveryError(
                            "Failed to deliver transactional email."
                        ) from retry_exc
                else:
                    logger.warning("AgentMail inbox not found (status=404)")
                    raise EmailDeliveryError(
                        "Configured AgentMail inbox was not found."
                    ) from exc
            else:
                logger.warning(
                    "AgentMail delivery rejected (status=%s)",
                    exc.status_code,
                )
                raise EmailDeliveryError(
                    "Failed to deliver transactional email."
                ) from exc
        except (httpx.HTTPError, TimeoutError, OSError, RuntimeError) as exc:
            logger.warning("AgentMail delivery error (%s)", type(exc).__name__)
            raise EmailDeliveryError("Failed to deliver transactional email.") from exc

        message_id = getattr(response, "message_id", None)
        if not message_id or not isinstance(message_id, str):
            raise EmailDeliveryError(
                "Email provider accepted request without returning a message ID."
            )

        return EmailDeliveryResult(
            provider="agentmail",
            message_id=message_id,
            thread_id=getattr(response, "thread_id", None),
            inbox_id=inbox_id,
        )

    async def send_transactional_email_async(
        self,
        *,
        to_email: str,
        to_name: str | None = None,
        subject: str,
        html_content: str,
        text_content: str,
    ) -> EmailDeliveryResult:
        """Execute synchronous AgentMail SDK call in a worker thread without blocking FastAPI."""
        return await anyio.to_thread.run_sync(
            lambda: self.send_transactional_email(
                to_email=to_email,
                to_name=to_name,
                subject=subject,
                html_content=html_content,
                text_content=text_content,
            )
        )


agentmail_client = AgentMailClient()
