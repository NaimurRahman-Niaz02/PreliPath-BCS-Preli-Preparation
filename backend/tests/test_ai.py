"""Comprehensive tests for Stage 1 AI infrastructure & Stage 2 AI Question Explainer."""

from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime, timedelta, timezone
import json
import random
from types import SimpleNamespace
import uuid

from fastapi.testclient import TestClient
from google.genai._interactions import (
    APIStatusError,
    APITimeoutError,
    AuthenticationError,
    RateLimitError,
)
import httpx
import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.core.security import create_access_token, hash_password
from app.db.base import dhaka_today
from app.db.database import get_engine, get_session_factory
from app.db.dependencies import get_db
from app.main import app
from app.models.authentication import AuthSession
from app.models.learning import AIInteraction, MistakeVaultItem, MistakeVaultReview
from app.models.practice import PracticeSession, PracticeSessionQuestion
from app.models.question_bank import Question
from app.models.subscription import (
    PlanEntitlement,
    Subscription,
    SubscriptionPlan,
    UserDailyUsage,
)
from app.models.user import User
from app.schemas.ai import AIQuestionExplanationRequest, QuestionExplanationAIOutput
from app.services.ai import explain_question
from app.services.ai import providers as ai_providers_mod
from app.services.ai.providers import (
    AIProviderError,
    AIProviderRequest,
    GeminiProvider,
    MockAIProvider,
    get_ai_provider,
)
from app.services.ai.providers import gemini_provider as gemini_provider_mod
from app.services.exams import (
    create_or_update_full_mock_exam,
    prepare_exam_paper,
    start_or_resume_exam_attempt,
    submit_exam_attempt,
)
from app.services.learning import submit_mistake_vault_review


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Isolated PostgreSQL transaction rolled back cleanly after each test."""
    engine = get_engine()
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture
def client(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[TestClient, None, None]:
    """FastAPI TestClient backed by rolled-back PostgreSQL session and MockAIProvider."""
    rate_limiter.reset(db_session)
    monkeypatch.setattr(
        ai_providers_mod,
        "settings",
        replace(settings, ai_provider="mock", app_env="test"),
    )

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        rate_limiter.reset(db_session)


def _create_user(
    db_session: Session,
    email: str,
    *,
    is_active: bool = True,
    with_pro: bool = False,
) -> tuple[User, dict[str, str]]:
    user = User(
        full_name="AI Test Student",
        email=email.lower(),
        password_hash=hash_password("StrongPass123!"),
        role="student",
        target_bcs_batch="47th BCS",
        is_active=is_active,
        email_verified_at=datetime.now(timezone.utc),
    )
    db_session.add(user)
    db_session.flush()

    if with_pro:
        pro_plan = db_session.scalar(
            select(SubscriptionPlan).where(SubscriptionPlan.code == "PRO")
        )
        assert pro_plan is not None
        now = datetime.now(timezone.utc)
        sub = Subscription(
            user_id=user.id,
            plan_id=pro_plan.id,
            status="active",
            plan_code_snapshot="PRO",
            plan_name_snapshot="Pro",
            billing_cycle="monthly",
            amount_paid=199,
            currency="BDT",
            starts_at=now - timedelta(days=1),
            expires_at=now + timedelta(days=29),
        )
        db_session.add(sub)
        db_session.flush()

    session = AuthSession(
        user_id=user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db_session.add(session)
    db_session.flush()

    token = create_access_token(user_id=user.id, session_id=session.id, role=user.role)
    return user, {"Authorization": f"Bearer {token}"}


def _get_any_active_question(db_session: Session) -> Question:
    question = db_session.scalar(
        select(Question).where(Question.is_active.is_(True)).limit(1)
    )
    assert question is not None
    return question


def _get_ai_entitlement(db_session: Session, plan_code: str) -> PlanEntitlement:
    ent = db_session.scalar(
        select(PlanEntitlement)
        .join(SubscriptionPlan, SubscriptionPlan.id == PlanEntitlement.plan_id)
        .where(
            SubscriptionPlan.code == plan_code,
            PlanEntitlement.feature_code == "ai_explanation",
        )
    )
    assert ent is not None
    return ent


def _sample_ai_json(*, override_correct: str | None = None) -> str:
    payload = {
        "concept_summary": "এটি বাংলা সাহিত্যের প্রাচীন নিদর্শন সম্পর্কিত প্রশ্ন।",
        "why_correct": "চর্যাপদ বাংলা ভাষা ও সাহিত্যের আদি নিদর্শন।",
        "selected_answer_feedback": "আপনার নির্বাচিত উত্তরটি যাচাই করা হয়েছে।",
        "option_explanations": [
            {"option_key": "A", "explanation": "প্রাচীন বাংলা ভাষায় রচিত।"},
            {"option_key": "B", "explanation": "সংস্কৃত ভাষায় রচিত নয়।"},
            {"option_key": "C", "explanation": "পালি ভাষায় রচিত নয়।"},
            {"option_key": "D", "explanation": "হিন্দি ভাষায় রচিত নয়।"},
        ],
        "key_concept": "বাংলা সাহিত্যের প্রাচীন যুগ",
        "memory_tip": "চর্যাপদ = প্রাচীন বাংলা ভাষা।",
    }
    if override_correct:
        payload["why_correct"] = f"দাবি করা উত্তর {override_correct}"
    return json.dumps(payload, ensure_ascii=False)


def test_provider_factory_and_mock_provider_deterministic(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        ai_providers_mod,
        "settings",
        replace(settings, ai_provider="gemini", app_env="production"),
    )
    gemini = get_ai_provider()
    assert isinstance(gemini, GeminiProvider)
    assert gemini.provider_name == "gemini"

    monkeypatch.setattr(
        ai_providers_mod,
        "settings",
        replace(settings, ai_provider="mock", app_env="test"),
    )
    mock = get_ai_provider()
    assert isinstance(mock, MockAIProvider)
    assert mock.provider_name == "mock"

    monkeypatch.setattr(
        ai_providers_mod,
        "settings",
        replace(settings, ai_provider="mock", app_env="production"),
    )
    with pytest.raises(AIProviderError) as prod_err:
        get_ai_provider()
    assert prod_err.value.code == "ai_configuration_error"

    req = AIProviderRequest(
        system_instruction="sys",
        prompt="prompt-1",
        language="bn",
        prompt_version="explain_question_v1",
        context_summary={
            "subject_name": "বাংলা",
            "topic_name": "প্রাচীন যুগ",
            "options": {"A": "প্রাচীন বাংলা", "B": "সংস্কৃত", "C": "পালি", "D": "হিন্দি"},
            "correct_answer": "A",
            "selected_answer": "B",
            "is_selected_correct": False,
        },
    )
    res1 = mock.generate_question_explanation(req)
    res2 = mock.generate_question_explanation(req)
    assert res1.output == res2.output
    assert isinstance(res1.output, QuestionExplanationAIOutput)
    assert len(res1.output.option_explanations) == 4


def test_gemini_provider_interactions_request_missing_key_malformed_and_errors(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 1. Inspect exact Interactions API parameters sent to client.interactions.create
    captured_kwargs: dict[str, object] = {}

    class FakeInteractions:
        def create(self, **kwargs):
            captured_kwargs.update(kwargs)
            return SimpleNamespace(
                id="inter-123",
                status="completed",
                model="gemini-4-hydrogen",
                outputs=[SimpleNamespace(type="text", text=_sample_ai_json())],
                usage=SimpleNamespace(
                    total_input_tokens=150,
                    total_output_tokens=210,
                    total_thought_tokens=25,
                    total_tokens=385,
                ),
            )

    fake_client = SimpleNamespace(interactions=FakeInteractions())
    provider = GeminiProvider(
        api_key="test-secret-not-exposed",
        model="gemini-4-hydrogen",
        thinking_level="low",
        max_output_tokens=2048,
        timeout_seconds=30,
        client=fake_client,
    )
    result = provider.generate_question_explanation(
        AIProviderRequest(
            system_instruction="system tutor",
            prompt="user prompt",
            language="bn",
            prompt_version="explain_question_v1",
        )
    )
    assert captured_kwargs["model"] == "gemini-4-hydrogen"
    assert captured_kwargs["input"] == "user prompt"
    assert captured_kwargs["system_instruction"] == "system tutor"
    assert captured_kwargs["store"] is False
    assert captured_kwargs["response_format"] == {
        "type": "text",
        "mime_type": "application/json",
        "schema": QuestionExplanationAIOutput.model_json_schema(),
    }
    assert captured_kwargs["generation_config"] == {
        "thinking_level": "low",
        "max_output_tokens": 2048,
    }
    assert result.provider_request_id == "inter-123"
    assert result.input_tokens == 150
    assert result.output_tokens == 210
    assert result.thought_tokens == 25
    assert result.total_tokens == 385

    # 2. Disallow thinking_level='minimal'
    minimal_provider = GeminiProvider(
        api_key="dummy",
        thinking_level="minimal",
        client=fake_client,
    )
    with pytest.raises(AIProviderError) as minimal_err:
        minimal_provider.generate_question_explanation(
            AIProviderRequest(
                system_instruction="s", prompt="p", language="bn", prompt_version="v1"
            )
        )
    assert minimal_err.value.code == "ai_configuration_error"

    # 3. Missing GEMINI_API_KEY via HTTP endpoint returns 503 + logs failed interaction + refunds slot
    user_pro, headers_pro = _create_user(
        db_session, "pro-missing-key@example.com", with_pro=True
    )
    question = _get_any_active_question(db_session)

    monkeypatch.setattr(
        ai_providers_mod,
        "settings",
        replace(settings, ai_provider="gemini", gemini_api_key="", app_env="production"),
    )
    monkeypatch.setattr(
        gemini_provider_mod,
        "settings",
        replace(settings, ai_provider="gemini", gemini_api_key="", app_env="production"),
    )
    missing_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "A",
            "language": "bn",
        },
        headers=headers_pro,
    )
    assert missing_res.status_code == 503
    assert missing_res.json()["code"] == "provider_unavailable"
    assert "GEMINI_API_KEY" not in missing_res.text

    failed_row = db_session.scalar(
        select(AIInteraction).where(AIInteraction.user_id == user_pro.id)
    )
    assert failed_row is not None
    assert failed_row.status == "failed"
    assert failed_row.provider == "gemini"
    assert failed_row.request_metadata["failure_category"] == "missing_api_key"
    usage = db_session.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == user_pro.id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    assert usage is not None
    assert usage.ai_requests == 0

    # 4. Malformed response rejected
    bad_client = SimpleNamespace(
        interactions=SimpleNamespace(
            create=lambda **_kw: SimpleNamespace(
                id="bad-1",
                status="completed",
                model="gemini-4-hydrogen",
                outputs=[SimpleNamespace(type="text", text="{not-valid-json")],
                usage=None,
            )
        )
    )
    bad_provider = GeminiProvider(api_key="dummy-key", client=bad_client)
    with pytest.raises(AIProviderError) as bad_err:
        bad_provider.generate_question_explanation(
            AIProviderRequest(
                system_instruction="s", prompt="p", language="bn", prompt_version="v1"
            )
        )
    assert bad_err.value.code == "provider_invalid_response"
    assert bad_err.value.status_code == 502

    # 5. Timeout, rate limit, auth errors mapped cleanly without exposing secrets
    req_obj = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/interactions")
    timeout_client = SimpleNamespace(
        interactions=SimpleNamespace(
            create=lambda **_kw: (_ for _ in ()).throw(APITimeoutError(request=req_obj))
        )
    )
    with pytest.raises(AIProviderError) as t_err:
        GeminiProvider(api_key="secret-xyz", client=timeout_client).generate_question_explanation(
            AIProviderRequest(system_instruction="s", prompt="p", language="bn", prompt_version="v1")
        )
    assert t_err.value.status_code == 504
    assert t_err.value.code == "provider_timeout"

    resp_429 = httpx.Response(429, request=req_obj)
    rate_client = SimpleNamespace(
        interactions=SimpleNamespace(
            create=lambda **_kw: (_ for _ in ()).throw(
                RateLimitError("quota exceeded secret-xyz", response=resp_429, body=None)
            )
        )
    )
    with pytest.raises(AIProviderError) as r_err:
        GeminiProvider(api_key="secret-xyz", client=rate_client).generate_question_explanation(
            AIProviderRequest(system_instruction="s", prompt="p", language="bn", prompt_version="v1")
        )
    assert r_err.value.code == "provider_rate_limited"
    assert "secret-xyz" not in r_err.value.message

    resp_401 = httpx.Response(401, request=req_obj)
    auth_client = SimpleNamespace(
        interactions=SimpleNamespace(
            create=lambda **_kw: (_ for _ in ()).throw(
                AuthenticationError("bad key secret-xyz", response=resp_401, body=None)
            )
        )
    )
    with pytest.raises(AIProviderError) as a_err:
        GeminiProvider(api_key="secret-xyz", client=auth_client).generate_question_explanation(
            AIProviderRequest(system_instruction="s", prompt="p", language="bn", prompt_version="v1")
        )
    assert a_err.value.code == "provider_auth_error"
    assert "secret-xyz" not in a_err.value.message

    resp_500 = httpx.Response(500, request=req_obj)
    server_client = SimpleNamespace(
        interactions=SimpleNamespace(
            create=lambda **_kw: (_ for _ in ()).throw(
                APIStatusError("internal error", response=resp_500, body=None)
            )
        )
    )
    with pytest.raises(AIProviderError) as s_err:
        GeminiProvider(api_key="secret-xyz", client=server_client).generate_question_explanation(
            AIProviderRequest(system_instruction="s", prompt="p", language="bn", prompt_version="v1")
        )
    assert s_err.value.code == "provider_unavailable"


def test_ai_auth_and_entitlement_enforcement(
    client: TestClient,
    db_session: Session,
) -> None:
    question = _get_any_active_question(db_session)

    # Anonymous user rejected (401)
    anon_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "A",
        },
    )
    assert anon_res.status_code == 401

    # Inactive user rejected (403)
    _inactive_user, inactive_headers = _create_user(
        db_session, "inactive-ai@example.com", is_active=False, with_pro=True
    )
    inactive_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "A",
        },
        headers=inactive_headers,
    )
    assert inactive_res.status_code == 403
    assert inactive_res.json()["detail"]["code"] == "account_inactive"

    # Free user blocked by default disabled entitlement (403)
    free_user, free_headers = _create_user(db_session, "free-ai@example.com", with_pro=False)
    free_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "A",
        },
        headers=free_headers,
    )
    assert free_res.status_code == 403
    assert free_res.json()["code"] == "entitlement_disabled"

    # Configure Free entitlement to limited (1/day) -> first succeeds, second rejected
    free_ent = _get_ai_entitlement(db_session, "FREE")
    free_ent.access_mode = "limited"
    free_ent.limit_value = 1
    free_ent.limit_period = "day"
    db_session.flush()

    ok_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "A",
        },
        headers=free_headers,
    )
    assert ok_res.status_code == 200

    limit_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "B",
        },
        headers=free_headers,
    )
    assert limit_res.status_code == 403
    assert limit_res.json()["code"] == "entitlement_limit_reached"

    usage = db_session.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == free_user.id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    assert usage is not None
    assert usage.ai_requests == 1

    # Pro user succeeds via PRO enabled entitlement
    _pro_user, pro_headers = _create_user(db_session, "pro-ai@example.com", with_pro=True)
    pro_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": question.correct_option,
        },
        headers=pro_headers,
    )
    assert pro_res.status_code == 200
    assert pro_res.json()["is_selected_correct"] is True

    # Month and lifetime entitlement limits are accounted separately from daily limits
    free_ent.access_mode = "limited"
    free_ent.limit_value = 2
    free_ent.limit_period = "month"
    db_session.flush()
    ok_month = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "A",
        },
        headers=free_headers,
    )
    assert ok_month.status_code == 200
    blocked_month = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "A",
        },
        headers=free_headers,
    )
    assert blocked_month.status_code == 403
    assert blocked_month.json()["code"] == "entitlement_limit_reached"


def test_practice_source_validation_db_authority_logging_and_no_history_writes(
    client: TestClient,
    db_session: Session,
) -> None:
    user, headers = _create_user(db_session, "practice-ai@example.com", with_pro=True)
    question = _get_any_active_question(db_session)
    wrong_option = next(opt for opt in ("A", "B", "C", "D") if opt != question.correct_option)

    before_sessions = db_session.scalar(select(func.count(PracticeSession.id))) or 0
    before_session_qs = (
        db_session.scalar(select(func.count(PracticeSessionQuestion.id))) or 0
    )

    # Client tries to inject fake question text, correct_answer, and explanation
    res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": wrong_option,
            "language": "bn",
            "question_text": "Injected fake question",
            "correct_answer": wrong_option,
            "explanation": "Injected fake explanation",
        },
        headers=headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["question_id"] == str(question.id)
    assert body["source"] == "practice"
    assert body["selected_answer"] == wrong_option
    assert body["correct_answer"] == question.correct_option
    assert body["is_selected_correct"] is False
    assert body["static_explanation"] == question.explanation
    assert body["ai_explanation"]["concept_summary"]

    # Anushilon practice_sessions tables must stay completely untouched
    after_sessions = db_session.scalar(select(func.count(PracticeSession.id))) or 0
    after_session_qs = (
        db_session.scalar(select(func.count(PracticeSessionQuestion.id))) or 0
    )
    assert after_sessions == before_sessions
    assert after_session_qs == before_session_qs

    # AIInteraction logged cleanly with completed status & telemetry
    interaction = db_session.get(AIInteraction, uuid.UUID(body["interaction_id"]))
    assert interaction is not None
    assert interaction.user_id == user.id
    assert interaction.question_id == question.id
    assert interaction.interaction_type == "explain_question"
    assert interaction.provider == "mock"
    assert interaction.model == "mock-bcs-tutor"
    assert interaction.status == "completed"
    assert interaction.request_metadata["source"] == "practice"
    assert interaction.request_metadata["prompt_version"] == "explain_question_v1"
    assert interaction.request_metadata["total_tokens"] == 300
    parsed_logged = QuestionExplanationAIOutput.model_validate_json(
        interaction.response_text or ""
    )
    assert parsed_logged.why_correct == body["ai_explanation"]["why_correct"]

    # Daily usage recorded exactly once
    usage = db_session.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == user.id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    assert usage is not None
    assert usage.ai_requests == 1

    # Invalid selected option rejected (422)
    invalid_opt_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "Z",
        },
        headers=headers,
    )
    assert invalid_opt_res.status_code == 422

    # Nonexistent question rejected (404)
    missing_q_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(uuid.uuid4()),
            "selected_answer": "A",
        },
        headers=headers,
    )
    assert missing_q_res.status_code == 404

    # Inactive question rejected (404)
    question.is_active = False
    db_session.flush()
    inactive_q_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "practice",
            "question_id": str(question.id),
            "selected_answer": "A",
        },
        headers=headers,
    )
    assert inactive_q_res.status_code == 404


def test_mistake_vault_source_ownership_snapshots_and_mastery_immutability(
    client: TestClient,
    db_session: Session,
) -> None:
    user_a, headers_a = _create_user(db_session, "mv-ai-a@example.com", with_pro=True)
    user_b, headers_b = _create_user(db_session, "mv-ai-b@example.com", with_pro=True)

    exam = create_or_update_full_mock_exam(
        db_session,
        code="mv-ai-exam",
        slug="mv-ai-exam",
        title="AI Snapshot Exam",
        title_bn="স্ন্যাপশট পরীক্ষা",
        description="বিবরণ",
        status="published",
    )
    exam.question_count_override = 3
    exam.duration_seconds_override = 300
    db_session.flush()
    prepare_exam_paper(db_session, exam.slug, seed_rng=random.Random(7))
    db_session.flush()

    started = start_or_resume_exam_attempt(db_session, user_a, exam.slug)
    submit_exam_attempt(db_session, user_a, started["attempt"]["attempt_id"])

    items_a = list(
        db_session.scalars(
            select(MistakeVaultItem).where(MistakeVaultItem.user_id == user_a.id)
        ).all()
    )
    assert len(items_a) >= 2
    item1, item2 = items_a[0], items_a[1]

    original_correct = item1.correct_answer_snapshot
    original_explanation = item1.explanation_snapshot
    original_q_text = item1.question_text_snapshot

    wrong_opt = next(opt for opt in ("A", "B", "C", "D") if opt != original_correct)
    retry1 = submit_mistake_vault_review(
        db_session, user_a, item1.id, selected_answer=wrong_opt
    )
    retry2 = submit_mistake_vault_review(
        db_session, user_a, item2.id, selected_answer=item2.correct_answer_snapshot
    )

    # Mutate live question bank record AFTER snapshot capture
    live_q = db_session.get(Question, item1.question_id)
    assert live_q is not None
    live_q.question_text = "MUTATED LIVE QUESTION"
    live_q.correct_option = wrong_opt
    live_q.explanation = "MUTATED LIVE EXPLANATION"
    db_session.flush()

    # Valid Mistake Vault explanation uses preserved snapshot, NOT mutated question bank!
    res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "mistake_vault",
            "vault_item_id": str(item1.id),
            "review_id": str(retry1["review_id"]),
            "language": "bn",
        },
        headers=headers_a,
    )
    assert res.status_code == 200
    payload = res.json()
    assert payload["source"] == "mistake_vault"
    assert payload["vault_item_id"] == str(item1.id)
    assert payload["review_id"] == str(retry1["review_id"])
    assert payload["selected_answer"] == wrong_opt
    assert payload["correct_answer"] == original_correct
    assert payload["is_selected_correct"] is False
    assert payload["static_explanation"] == original_explanation
    assert "MUTATED LIVE" not in payload["ai_explanation"]["why_correct"]

    db_session.refresh(item1)
    assert item1.correct_answer_snapshot == original_correct
    assert item1.question_text_snapshot == original_q_text
    assert item1.status == "active"
    assert item1.consecutive_correct == 0

    # Another user cannot access item1 (404)
    other_user_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "mistake_vault",
            "vault_item_id": str(item1.id),
            "review_id": str(retry1["review_id"]),
        },
        headers=headers_b,
    )
    assert other_user_res.status_code == 404

    # Review belonging to item2 cannot be paired with item1 (404)
    mismatch_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "mistake_vault",
            "vault_item_id": str(item1.id),
            "review_id": str(retry2["review_id"]),
        },
        headers=headers_a,
    )
    assert mismatch_res.status_code == 404
    assert mismatch_res.json()["code"] == "review_not_found"

    # Nonexistent review rejected (404)
    missing_review_res = client.post(
        "/api/v1/ai/explanations",
        json={
            "source": "mistake_vault",
            "vault_item_id": str(item1.id),
            "review_id": str(uuid.uuid4()),
        },
        headers=headers_a,
    )
    assert missing_review_res.status_code == 404


def test_concurrent_ai_requests_cannot_bypass_daily_limit() -> None:
    session_factory = get_session_factory()
    created_user_id: uuid.UUID | None = None
    original_free_ent: tuple[str, int | None, str | None] | None = None

    try:
        with session_factory() as setup_db:
            free_plan = setup_db.scalar(
                select(SubscriptionPlan).where(SubscriptionPlan.code == "FREE")
            )
            assert free_plan is not None
            ent = setup_db.scalar(
                select(PlanEntitlement).where(
                    PlanEntitlement.plan_id == free_plan.id,
                    PlanEntitlement.feature_code == "ai_explanation",
                )
            )
            assert ent is not None
            original_free_ent = (ent.access_mode, ent.limit_value, ent.limit_period)
            ent.access_mode = "limited"
            ent.limit_value = 2
            ent.limit_period = "day"

            user = User(
                full_name="Concurrent AI Tester",
                email=f"conc-ai-{uuid.uuid4().hex[:8]}@example.com",
                password_hash=hash_password("StrongPass123!"),
                role="student",
                target_bcs_batch="47th BCS",
                is_active=True,
                email_verified_at=datetime.now(timezone.utc),
            )
            setup_db.add(user)
            setup_db.flush()
            created_user_id = user.id

            q = setup_db.scalar(
                select(Question).where(Question.is_active.is_(True)).limit(1)
            )
            assert q is not None
            q_id = q.id
            setup_db.commit()

        mock_provider = MockAIProvider()

        def worker(_idx: int) -> str:
            with session_factory() as worker_db:
                u = worker_db.get(User, created_user_id)
                assert u is not None
                try:
                    explain_question(
                        worker_db,
                        u,
                        AIQuestionExplanationRequest(
                            source="practice",
                            question_id=q_id,
                            selected_answer="A",
                            language="bn",
                        ),
                        provider=mock_provider,
                    )
                    return "ok"
                except Exception as exc:  # noqa: BLE001
                    return getattr(exc, "code", type(exc).__name__)

        with ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(worker, range(5)))

        assert results.count("ok") == 2
        assert results.count("entitlement_limit_reached") == 3

        with session_factory() as verify_db:
            usage = verify_db.scalar(
                select(UserDailyUsage).where(
                    UserDailyUsage.user_id == created_user_id,
                    UserDailyUsage.usage_date == dhaka_today(),
                )
            )
            assert usage is not None
            assert usage.ai_requests == 2

            completed_count = verify_db.scalar(
                select(func.count(AIInteraction.id)).where(
                    AIInteraction.user_id == created_user_id,
                    AIInteraction.status == "completed",
                )
            )
            assert completed_count == 2
    finally:
        with session_factory() as cleanup_db:
            if original_free_ent is not None:
                free_plan = cleanup_db.scalar(
                    select(SubscriptionPlan).where(SubscriptionPlan.code == "FREE")
                )
                if free_plan is not None:
                    ent = cleanup_db.scalar(
                        select(PlanEntitlement).where(
                            PlanEntitlement.plan_id == free_plan.id,
                            PlanEntitlement.feature_code == "ai_explanation",
                        )
                    )
                    if ent is not None:
                        ent.access_mode, ent.limit_value, ent.limit_period = original_free_ent
            if created_user_id is not None:
                cleanup_db.execute(
                    delete(AIInteraction).where(AIInteraction.user_id == created_user_id)
                )
                cleanup_db.execute(
                    delete(UserDailyUsage).where(UserDailyUsage.user_id == created_user_id)
                )
                cleanup_db.execute(
                    delete(AuthSession).where(AuthSession.user_id == created_user_id)
                )
                cleanup_db.execute(delete(User).where(User.id == created_user_id))
            cleanup_db.commit()
