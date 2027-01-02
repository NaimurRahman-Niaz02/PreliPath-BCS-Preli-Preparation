"""Abstract provider interface, request/response contracts, and provider errors."""

from dataclasses import dataclass, field
from typing import Any, Protocol

from app.schemas.ai import (
    QuestionExplanationAIOutput,
    StudyStrategyAIOutput,
    WeaknessAnalysisAIOutput,
)


class AIProviderError(Exception):
    """Sanitized provider exception safe to map into API responses and logs."""

    def __init__(
        self,
        message: str,
        *,
        code: str = "provider_unavailable",
        status_code: int = 503,
        failure_category: str = "provider_error",
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.failure_category = failure_category


@dataclass(frozen=True)
class AIProviderRequest:
    """Provider-agnostic AI generation request."""

    system_instruction: str
    prompt: str
    language: str
    prompt_version: str
    context_summary: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class AIProviderResult:
    """Validated question-explanation output paired with non-sensitive telemetry."""

    output: QuestionExplanationAIOutput
    provider: str
    model: str
    provider_request_id: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    thought_tokens: int | None = None
    total_tokens: int | None = None
    duration_ms: int = 0


@dataclass(frozen=True)
class AIWeaknessProviderResult:
    """Validated weakness-analysis output paired with non-sensitive telemetry."""

    output: WeaknessAnalysisAIOutput
    provider: str
    model: str
    provider_request_id: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    thought_tokens: int | None = None
    total_tokens: int | None = None
    duration_ms: int = 0


@dataclass(frozen=True)
class AIStudyStrategyProviderResult:
    """Validated study-strategy output paired with non-sensitive telemetry."""

    output: StudyStrategyAIOutput
    provider: str
    model: str
    provider_request_id: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    thought_tokens: int | None = None
    total_tokens: int | None = None
    duration_ms: int = 0


class QuestionExplainerProvider(Protocol):
    """Interface implemented by all PreliPath AI providers."""

    @property
    def provider_name(self) -> str:
        """Identifier stored in AIInteraction.provider ('gemini' or 'mock')."""

    @property
    def model_name(self) -> str:
        """Configured model identifier stored in AIInteraction.model."""

    def generate_question_explanation(
        self,
        request: AIProviderRequest,
    ) -> AIProviderResult:
        """Generate and return a schema-validated question explanation."""

    def generate_weakness_analysis(
        self,
        request: AIProviderRequest,
    ) -> AIWeaknessProviderResult:
        """Generate and return a schema-validated weakness analysis."""

    def generate_study_strategy(
        self,
        request: AIProviderRequest,
    ) -> AIStudyStrategyProviderResult:
        """Generate and return a schema-validated structured study plan."""
