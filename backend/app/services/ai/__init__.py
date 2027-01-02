"""AI infrastructure, Question Explainer, Weakness Analyzer, and Study Plan exports."""

from app.services.ai.ai_service import explain_question
from app.services.ai.context_builder import AIDomainError, QuestionExplanationContext
from app.services.ai.study_plan_service import (
    generate_or_get_study_plan,
    get_current_study_plan,
    get_study_plan_by_id,
    list_study_plan_history,
    update_study_plan_task_status,
)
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
    "generate_or_get_study_plan",
    "generate_or_get_weakness_analysis",
    "get_current_study_plan",
    "get_latest_weakness_analysis",
    "get_study_plan_by_id",
    "list_study_plan_history",
    "update_study_plan_task_status",
]
