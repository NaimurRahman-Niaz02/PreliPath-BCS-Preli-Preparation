"""AI infrastructure, Question Explainer, and Weakness Analyzer exports."""

from app.services.ai.ai_service import explain_question
from app.services.ai.context_builder import AIDomainError, QuestionExplanationContext
from app.services.ai.weakness_analysis_service import (
    compute_weakness_statistics,
    generate_or_get_weakness_analysis,
    get_latest_weakness_analysis,
)

__all__ = [
    "AIDomainError",
    "QuestionExplanationContext",
    "compute_weakness_statistics",
    "explain_question",
    "generate_or_get_weakness_analysis",
    "get_latest_weakness_analysis",
]
