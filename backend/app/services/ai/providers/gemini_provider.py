"""Google Gemini Interactions API provider for PreliPath."""

import json
import logging
from threading import Lock
import time
from typing import Any, TypeVar, cast

from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from google.genai._interactions import (
    APIConnectionError as InteractionsConnectionError,
    APIError as InteractionsAPIError,
    APIStatusError as InteractionsStatusError,
    APITimeoutError as InteractionsTimeoutError,
    AuthenticationError as InteractionsAuthError,
    PermissionDeniedError as InteractionsPermissionError,
    RateLimitError as InteractionsRateLimitError,
)
import httpx
from pydantic import BaseModel, ValidationError

try:
    import httpx2

    _TIMEOUT_EXCEPTIONS: tuple[type[BaseException], ...] = (
        InteractionsTimeoutError,
        httpx.TimeoutException,
        httpx2.TimeoutException,
        TimeoutError,
    )
    _HTTP_EXCEPTIONS: tuple[type[BaseException], ...] = (
        InteractionsConnectionError,
        InteractionsAPIError,
        httpx.HTTPError,
        httpx2.HTTPError,
        OSError,
    )
except ImportError:  # pragma: no cover
    _TIMEOUT_EXCEPTIONS = (
        InteractionsTimeoutError,
        httpx.TimeoutException,
        TimeoutError,
    )
    _HTTP_EXCEPTIONS = (
        InteractionsConnectionError,
        InteractionsAPIError,
        httpx.HTTPError,
        OSError,
    )

from app.core.config import settings
from app.schemas.ai import (
    QuestionExplanationAIOutput,
    StudyStrategyAIOutput,
    WeaknessAnalysisAIOutput,
)
from app.services.ai.providers.base import (
    AIProviderError,
    AIProviderRequest,
    AIProviderResult,
    AIStudyStrategyProviderResult,
    AIWeaknessProviderResult,
)

logger = logging.getLogger(__name__)

ALLOWED_THINKING_LEVELS: frozenset[str] = frozenset({"low", "medium", "high", "xhigh"})
FAILED_INTERACTION_STATUSES: frozenset[str] = frozenset(
    {"failed", "cancelled", "incomplete"}
)

DEFAULT_PROVIDER_UNAVAILABLE_MSG = (
    "এই মুহূর্তে AI ব্যাখ্যা তৈরি করা যাচ্ছে না। অনুগ্রহ করে পরে আবার চেষ্টা করুন।"
)

SchemaT = TypeVar("SchemaT", bound=BaseModel)


def _extract_interaction_text(interaction: Any) -> str:
    """Extract JSON response text from a Gemini Interactions API v2/v3 response."""
    direct_text = getattr(interaction, "output_text", None)
    if isinstance(direct_text, str) and direct_text.strip():
        return direct_text.strip()

    steps = getattr(interaction, "steps", None)
    if isinstance(steps, list) and steps:
        step_parts: list[str] = []
        for step in steps:
            step_type = getattr(step, "type", None)
            if step_type != "model_output":
                continue
            content_blocks = getattr(step, "content", None) or []
            for block in content_blocks:
                block_type = getattr(block, "type", None)
                if block_type == "thought":
                    continue
                block_text = getattr(block, "text", None)
                if (
                    isinstance(block_text, str)
                    and block_text.strip()
                    and block_type in (None, "text")
                ):
                    step_parts.append(block_text)
        if step_parts:
            return "".join(step_parts).strip()

    outputs = getattr(interaction, "outputs", None)
    if isinstance(outputs, list) and outputs:
        text_parts: list[str] = []
        for block in outputs:
            block_type = getattr(block, "type", None)
            if block_type == "thought":
                continue
            block_text = getattr(block, "text", None)
            if isinstance(block_text, str) and block_text.strip():
                if block_type in (None, "text"):
                    text_parts.append(block_text)
        if text_parts:
            return "".join(text_parts).strip()

    return ""


def _to_optional_int(value: Any) -> int | None:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


_STRIPPED_SCHEMA_KEYS: frozenset[str] = frozenset(
    {
        "minLength",
        "maxLength",
        "minItems",
        "maxItems",
        "format",
        "title",
        "description",
        "default",
    }
)


def _simplify_gemini_schema(node: Any, *, _is_field_map: bool = False) -> Any:
    """Strip grammar-heavy JSON Schema keywords that cause Gemini state explosions.

    Full length, array bounds, and UUID constraints are still strictly enforced
    by Pydantic (`output_schema.model_validate_json`) immediately after generation.
    Preserves field names inside `properties` and `$defs` (e.g. a field named `title`).
    """
    if isinstance(node, dict):
        cleaned: dict[str, Any] = {}
        for key, value in node.items():
            if not _is_field_map and key in _STRIPPED_SCHEMA_KEYS:
                continue
            cleaned[key] = _simplify_gemini_schema(
                value,
                _is_field_map=(key in {"properties", "$defs"}),
            )
        return cleaned
    if isinstance(node, list):
        return [_simplify_gemini_schema(item) for item in node]
    return node


class GeminiProvider:
    """Gemini Interactions API wrapper enforcing structured JSON output and strict constraints."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        base_url: str | None = None,
        api_version: str | None = None,
        timeout_seconds: int | None = None,
        max_output_tokens: int | None = None,
        thinking_level: str | None = None,
        client: Any | None = None,
    ) -> None:
        self._api_key = (
            settings.gemini_api_key if api_key is None else api_key
        ).strip()
        self._model = (
            settings.gemini_model if model is None else model
        ).strip() or "gemini-4-hydrogen"
        self._base_url = (
            settings.gemini_api_base_url if base_url is None else base_url
        ).strip().rstrip("/") or "https://generativelanguage.googleapis.com"
        self._api_version = (
            settings.gemini_api_version if api_version is None else api_version
        ).strip() or "v1beta"
        self._timeout_seconds = (
            settings.ai_request_timeout if timeout_seconds is None else timeout_seconds
        )
        self._max_output_tokens = (
            settings.ai_max_output_tokens
            if max_output_tokens is None
            else max_output_tokens
        )
        self._thinking_level = (
            settings.ai_thinking_level if thinking_level is None else thinking_level
        ).strip().lower() or "low"

        self._lock = Lock()
        self._injected_client = client
        self._cached_client: Any | None = None
        self._cached_client_key: tuple[str, str, str] | None = None

    @property
    def provider_name(self) -> str:
        return "gemini"

    @property
    def model_name(self) -> str:
        return self._model

    def _validate_runtime_configuration(self) -> None:
        if self._thinking_level not in ALLOWED_THINKING_LEVELS:
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="ai_configuration_error",
                status_code=503,
                failure_category="invalid_thinking_level",
            )
        if self._injected_client is None and not self._api_key:
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_unavailable",
                status_code=503,
                failure_category="missing_api_key",
            )

    def _get_client(self) -> Any:
        if self._injected_client is not None:
            return self._injected_client

        cache_key = (self._api_key, self._base_url, self._api_version)
        with self._lock:
            if self._cached_client is None or self._cached_client_key != cache_key:
                self._cached_client = genai.Client(
                    api_key=self._api_key,
                    http_options=genai_types.HttpOptions(
                        base_url=self._base_url,
                        api_version=self._api_version,
                        retry_options=genai_types.HttpRetryOptions(attempts=1),
                    ),
                )
                self._cached_client_key = cache_key
            return self._cached_client

    def _invoke_model_once(
        self,
        request: AIProviderRequest,
        *,
        model_name: str,
        output_schema: type[SchemaT],
        max_output_tokens: int,
        timeout_seconds: int,
        simplify_schema: bool,
    ) -> tuple[SchemaT, str, str | None, int | None, int | None, int | None, int | None, int]:
        client = self._get_client()
        raw_schema = output_schema.model_json_schema()
        effective_schema = (
            _simplify_gemini_schema(raw_schema) if simplify_schema else raw_schema
        )

        generation_config: dict[str, Any] = {
            "thinking_level": self._thinking_level,
            "max_output_tokens": max_output_tokens,
        }
        response_format: dict[str, Any] = {
            "type": "text",
            "mime_type": "application/json",
            "schema": effective_schema,
        }

        started_monotonic = time.monotonic()
        try:
            interaction = client.interactions.create(
                model=model_name,
                input=request.prompt,
                system_instruction=request.system_instruction,
                response_format=cast(Any, response_format),
                generation_config=cast(Any, generation_config),
                store=False,
                timeout=float(timeout_seconds),
            )
        except _TIMEOUT_EXCEPTIONS as exc:
            logger.warning("Gemini Interactions request timed out (%s)", type(exc).__name__)
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_timeout",
                status_code=504,
                failure_category="timeout",
            ) from exc
        except InteractionsRateLimitError as exc:
            logger.warning(
                "Gemini Interactions rate/quota limit exceeded (status=%s)",
                getattr(exc, "status_code", 429),
            )
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_rate_limited",
                status_code=503,
                failure_category="rate_limit",
            ) from exc
        except (InteractionsAuthError, InteractionsPermissionError) as exc:
            logger.warning(
                "Gemini Interactions authentication failed (status=%s)",
                getattr(exc, "status_code", "auth"),
            )
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_auth_error",
                status_code=503,
                failure_category="authentication",
            ) from exc
        except InteractionsStatusError as exc:
            status_code = getattr(exc, "status_code", None)
            category = "rate_limit" if status_code == 429 else "api_status_error"
            logger.warning("Gemini Interactions status error (status=%s)", status_code)
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_rate_limited"
                if status_code == 429
                else "provider_unavailable",
                status_code=503,
                failure_category=category,
            ) from exc
        except genai_errors.APIError as exc:
            status_code = getattr(exc, "code", None)
            logger.warning("Gemini APIError (code=%s)", status_code)
            if status_code == 429:
                raise AIProviderError(
                    DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                    code="provider_rate_limited",
                    status_code=503,
                    failure_category="rate_limit",
                ) from exc
            if status_code in (401, 403):
                raise AIProviderError(
                    DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                    code="provider_auth_error",
                    status_code=503,
                    failure_category="authentication",
                ) from exc
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_unavailable",
                status_code=503,
                failure_category="api_error",
            ) from exc
        except _HTTP_EXCEPTIONS as exc:
            logger.warning(
                "Gemini Interactions transport/API failure (%s)", type(exc).__name__
            )
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_unavailable",
                status_code=503,
                failure_category="connection_error",
            ) from exc
        except Exception as exc:
            logger.warning(
                "Unexpected Gemini Interactions client error (%s)", type(exc).__name__
            )
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_unavailable",
                status_code=503,
                failure_category="unexpected_provider_error",
            ) from exc

        duration_ms = max(0, int((time.monotonic() - started_monotonic) * 1000))
        interaction_status = getattr(interaction, "status", None)
        if interaction_status in FAILED_INTERACTION_STATUSES:
            logger.warning(
                "Gemini interaction ended with non-completed status=%s",
                interaction_status,
            )
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_unavailable",
                status_code=503,
                failure_category=f"interaction_{interaction_status}",
            )

        raw_text = _extract_interaction_text(interaction)
        if not raw_text:
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_invalid_response",
                status_code=502,
                failure_category="empty_response",
            )

        try:
            validated_output = output_schema.model_validate_json(raw_text)
        except (ValidationError, json.JSONDecodeError, ValueError) as exc:
            logger.warning("Gemini response failed structured output validation")
            raise AIProviderError(
                DEFAULT_PROVIDER_UNAVAILABLE_MSG,
                code="provider_invalid_response",
                status_code=502,
                failure_category="malformed_output",
            ) from exc

        usage = getattr(interaction, "usage", None)
        raw_id = getattr(interaction, "id", None)
        return (
            validated_output,
            getattr(interaction, "model", None) or model_name,
            raw_id if isinstance(raw_id, str) and raw_id else None,
            _to_optional_int(getattr(usage, "total_input_tokens", None)),
            _to_optional_int(getattr(usage, "total_output_tokens", None)),
            _to_optional_int(getattr(usage, "total_thought_tokens", None)),
            _to_optional_int(getattr(usage, "total_tokens", None)),
            duration_ms,
        )

    def _execute_structured_interaction(
        self,
        request: AIProviderRequest,
        *,
        output_schema: type[SchemaT],
        max_output_tokens: int,
        timeout_seconds: int | None = None,
        simplify_schema: bool = False,
    ) -> tuple[SchemaT, str, str | None, int | None, int | None, int | None, int | None, int]:
        """Shared Gemini Interactions API call + live model fallback + Pydantic validation."""
        self._validate_runtime_configuration()
        effective_timeout = (
            self._timeout_seconds if timeout_seconds is None else timeout_seconds
        )

        # Preserve single-call behavior for injected unit-test clients; on live traffic,
        # retry recoverable rate/timeout/503 failures on alternative fast Gemini models.
        candidate_models = [self._model]
        if self._injected_client is None:
            for fallback_model in ("gemini-3.1-flash-lite", "gemini-3.5-flash-lite"):
                if fallback_model not in candidate_models:
                    candidate_models.append(fallback_model)

        last_error: AIProviderError | None = None
        for idx, candidate_model in enumerate(candidate_models):
            try:
                return self._invoke_model_once(
                    request,
                    model_name=candidate_model,
                    output_schema=output_schema,
                    max_output_tokens=max_output_tokens,
                    timeout_seconds=effective_timeout,
                    simplify_schema=simplify_schema,
                )
            except AIProviderError as exc:
                last_error = exc
                is_recoverable = exc.failure_category in {
                    "timeout",
                    "rate_limit",
                    "api_status_error",
                    "connection_error",
                    "interaction_incomplete",
                }
                if idx + 1 >= len(candidate_models) or not is_recoverable:
                    raise
                logger.info(
                    "Retrying Gemini interaction with fallback model=%s after failure=%s",
                    candidate_models[idx + 1],
                    exc.failure_category,
                )

        assert last_error is not None  # pragma: no cover
        raise last_error

    def generate_question_explanation(
        self,
        request: AIProviderRequest,
    ) -> AIProviderResult:
        """Call Gemini Interactions API (`v1beta/interactions`) for Question Explainer."""
        (
            output,
            model,
            req_id,
            in_tok,
            out_tok,
            thought_tok,
            total_tok,
            duration_ms,
        ) = self._execute_structured_interaction(
            request,
            output_schema=QuestionExplanationAIOutput,
            max_output_tokens=self._max_output_tokens,
        )
        return AIProviderResult(
            output=output,
            provider=self.provider_name,
            model=model,
            provider_request_id=req_id,
            input_tokens=in_tok,
            output_tokens=out_tok,
            thought_tokens=thought_tok,
            total_tokens=total_tok,
            duration_ms=duration_ms,
        )

    def generate_weakness_analysis(
        self,
        request: AIProviderRequest,
    ) -> AIWeaknessProviderResult:
        """Call Gemini Interactions API (`v1beta/interactions`) for Weakness Analysis."""
        (
            output,
            model,
            req_id,
            in_tok,
            out_tok,
            thought_tok,
            total_tok,
            duration_ms,
        ) = self._execute_structured_interaction(
            request,
            output_schema=WeaknessAnalysisAIOutput,
            max_output_tokens=max(self._max_output_tokens, 6144),
            timeout_seconds=max(self._timeout_seconds, 90),
            simplify_schema=True,
        )
        return AIWeaknessProviderResult(
            output=output,
            provider=self.provider_name,
            model=model,
            provider_request_id=req_id,
            input_tokens=in_tok,
            output_tokens=out_tok,
            thought_tokens=thought_tok,
            total_tokens=total_tok,
            duration_ms=duration_ms,
        )

    def generate_study_strategy(
        self,
        request: AIProviderRequest,
    ) -> AIStudyStrategyProviderResult:
        """Call Gemini Interactions API (`v1beta/interactions`) for Study Strategy."""
        (
            output,
            model,
            req_id,
            in_tok,
            out_tok,
            thought_tok,
            total_tok,
            duration_ms,
        ) = self._execute_structured_interaction(
            request,
            output_schema=StudyStrategyAIOutput,
            max_output_tokens=max(self._max_output_tokens, 6144),
            timeout_seconds=max(self._timeout_seconds, 120),
            simplify_schema=True,
        )
        return AIStudyStrategyProviderResult(
            output=output,
            provider=self.provider_name,
            model=model,
            provider_request_id=req_id,
            input_tokens=in_tok,
            output_tokens=out_tok,
            thought_tokens=thought_tok,
            total_tokens=total_tok,
            duration_ms=duration_ms,
        )
