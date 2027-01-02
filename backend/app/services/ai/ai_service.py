"""Central AI orchestration service coordinating policy, context, providers, and logging."""

import time
from typing import Any

from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.ai import AIQuestionExplanationRequest, AIQuestionExplanationResponse
from app.services.ai.ai_policy import (
    finalize_ai_interaction_failure,
    finalize_ai_interaction_success,
    reserve_ai_explanation_quota,
)
from app.services.ai.context_builder import (
    AIDomainError,
    QuestionExplanationContext,
    build_question_explanation_context,
)
from app.services.ai.prompt_templates import (
    EXPLAIN_QUESTION_SYSTEM_INSTRUCTION,
    PROMPT_VERSION,
    build_question_explanation_prompt,
)
from app.services.ai.providers import (
    AIProviderError,
    AIProviderRequest,
    QuestionExplainerProvider,
    get_ai_provider,
)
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


def _build_initial_metadata(
    context: QuestionExplanationContext,
    *,
    model_name: str,
) -> dict[str, Any]:
    meta: dict[str, Any] = {
        "source": context.source,
        "question_id": str(context.question_id),
        "language": context.language,
        "model": model_name,
        "prompt_version": PROMPT_VERSION,
    }
    if context.vault_item_id is not None:
        meta["vault_item_id"] = str(context.vault_item_id)
    if context.review_id is not None:
        meta["review_id"] = str(context.review_id)
    return meta


def explain_question(
    db: Session,
    user: User,
    request_payload: AIQuestionExplanationRequest,
    *,
    provider: QuestionExplainerProvider | None = None,
) -> AIQuestionExplanationResponse:
    """Coordinate context validation, quota reservation, provider invocation, and logging."""
    context = build_question_explanation_context(
        db,
        user,
        source=request_payload.source,
        question_id=request_payload.question_id,
        selected_answer=request_payload.selected_answer,
        vault_item_id=request_payload.vault_item_id,
        review_id=request_payload.review_id,
        language=request_payload.language,
    )

    try:
        active_provider = provider if provider is not None else get_ai_provider()
    except AIProviderError as exc:
        raise AIDomainError(
            exc.message,
            code=exc.code,
            status_code=exc.status_code,
        ) from exc

    reserved = reserve_ai_explanation_quota(
        db,
        user_id=user.id,
        question_id=context.question_id,
        provider_name=active_provider.provider_name,
        model_name=active_provider.model_name,
        request_metadata=_build_initial_metadata(
            context,
            model_name=active_provider.model_name,
        ),
    )

    prompt = build_question_explanation_prompt(context)
    provider_request = AIProviderRequest(
        system_instruction=EXPLAIN_QUESTION_SYSTEM_INSTRUCTION,
        prompt=prompt,
        language=context.language,
        prompt_version=PROMPT_VERSION,
        context_summary={
            "source": context.source,
            "subject_name": context.subject_name,
            "topic_name": context.topic_name,
            "question_text": context.question_text,
            "options": context.options,
            "correct_answer": context.correct_answer,
            "selected_answer": context.selected_answer,
            "is_selected_correct": context.is_selected_correct,
            "static_explanation": context.static_explanation,
        },
    )

    started_monotonic = time.monotonic()
    try:
        result = active_provider.generate_question_explanation(provider_request)
    except AIProviderError as exc:
        duration_ms = max(0, int((time.monotonic() - started_monotonic) * 1000))
        finalize_ai_interaction_failure(
            db,
            user_id=user.id,
            interaction_id=reserved.interaction_id,
            reserved_usage_date=reserved.reserved_usage_date,
            failure_category=exc.failure_category,
            duration_ms=duration_ms,
        )
        raise AIDomainError(
            exc.message,
            code=exc.code,
            status_code=exc.status_code,
        ) from exc
    except Exception as exc:
        duration_ms = max(0, int((time.monotonic() - started_monotonic) * 1000))
        finalize_ai_interaction_failure(
            db,
            user_id=user.id,
            interaction_id=reserved.interaction_id,
            reserved_usage_date=reserved.reserved_usage_date,
            failure_category="unexpected_error",
            duration_ms=duration_ms,
        )
        raise AIDomainError(
            "এই মুহূর্তে AI ব্যাখ্যা তৈরি করা যাচ্ছে না। অনুগ্রহ করে পরে আবার চেষ্টা করুন।",
            code="provider_unavailable",
            status_code=503,
        ) from exc

    telemetry: dict[str, Any] = {
        "model": result.model,
        "processing_duration_ms": result.duration_ms,
    }
    if result.input_tokens is not None:
        telemetry["input_tokens"] = result.input_tokens
    if result.output_tokens is not None:
        telemetry["output_tokens"] = result.output_tokens
    if result.thought_tokens is not None:
        telemetry["thought_tokens"] = result.thought_tokens
    if result.total_tokens is not None:
        telemetry["total_tokens"] = result.total_tokens
    if result.provider_request_id:
        telemetry["provider_request_id"] = result.provider_request_id

    finalize_ai_interaction_success(
        db,
        interaction_id=reserved.interaction_id,
        model_name=result.model,
        response_text=result.output.model_dump_json(),
        telemetry_metadata=telemetry,
    )

    return AIQuestionExplanationResponse(
        interaction_id=reserved.interaction_id,
        question_id=context.question_id,
        source=context.source,
        vault_item_id=context.vault_item_id,
        review_id=context.review_id,
        selected_answer=context.selected_answer,
        correct_answer=context.correct_answer,
        is_selected_correct=context.is_selected_correct,
        static_explanation=context.static_explanation,
        ai_explanation=result.output,
    )
