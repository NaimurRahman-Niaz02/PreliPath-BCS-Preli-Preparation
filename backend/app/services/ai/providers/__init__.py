"""AI provider factory and exports."""

from app.core.config import settings
from app.services.ai.providers.base import (
    AIProviderError,
    AIProviderRequest,
    AIProviderResult,
    AIStudyStrategyProviderResult,
    AIWeaknessProviderResult,
    QuestionExplainerProvider,
)
from app.services.ai.providers.gemini_provider import GeminiProvider
from app.services.ai.providers.mock_provider import MockAIProvider


def get_ai_provider() -> QuestionExplainerProvider:
    """Resolve the configured AI provider without ever falling back silently to mock."""
    provider_name = (settings.ai_provider or "gemini").strip().lower()

    if provider_name == "gemini":
        return GeminiProvider()

    if provider_name == "mock":
        if settings.app_env.strip().lower() == "production":
            raise AIProviderError(
                "প্রোডাকশন পরিবেশে মক AI প্রোভাইডার অনুমোদিত নয়।",
                code="ai_configuration_error",
                status_code=503,
                failure_category="mock_in_production",
            )
        return MockAIProvider()

    raise AIProviderError(
        "অসমর্থিত AI প্রোভাইডার কনফিগার করা হয়েছে।",
        code="ai_configuration_error",
        status_code=503,
        failure_category="unsupported_provider",
    )


__all__ = [
    "AIProviderError",
    "AIProviderRequest",
    "AIProviderResult",
    "AIStudyStrategyProviderResult",
    "AIWeaknessProviderResult",
    "GeminiProvider",
    "MockAIProvider",
    "QuestionExplainerProvider",
    "get_ai_provider",
]
