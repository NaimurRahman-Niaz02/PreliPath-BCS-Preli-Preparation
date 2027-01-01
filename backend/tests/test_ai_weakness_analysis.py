"""Comprehensive tests for Stage 3: AI Weakness Analyzer."""

from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import json
from types import SimpleNamespace
import uuid

from fastapi.testclient import TestClient
import httpx
import pytest
from google.genai._interactions import APITimeoutError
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
from app.models.examination import ExamAttempt, ExamAttemptQuestion, ExamMode
from app.models.learning import AIInteraction, MistakeVaultItem, MistakeVaultReview
from app.models.practice import PracticeSession, PracticeSessionQuestion
from app.models.question_bank import Question, Subject, Topic
from app.models.subscription import (
    PlanEntitlement,
    Subscription,
    SubscriptionPlan,
    UserDailyUsage,
)
from app.models.user import User
from app.schemas.ai import WeaknessAnalysisRequest
from app.services.ai import providers as ai_providers_mod
from app.services.ai import weakness_analysis_service as wa_mod
from app.services.ai.prompt_templates import build_weakness_analysis_prompt
from app.services.ai.providers import AIWeaknessProviderResult, GeminiProvider, MockAIProvider
from app.services.ai.weakness_analysis_service import (
    compute_weakness_statistics,
    generate_or_get_weakness_analysis,
)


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
    with_pro: bool = True,
) -> tuple[User, dict[str, str]]:
    user = User(
        full_name="Weakness Student",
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
            amount_paid=Decimal("199.00"),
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


def _pick_two_subjects_with_questions(
    db_session: Session,
) -> tuple[list[Question], list[Question]]:
    subjects = list(
        db_session.scalars(
            select(Subject)
            .where(Subject.is_active.is_(True))
            .order_by(Subject.display_order.asc())
        ).all()
    )
    picked: list[list[Question]] = []
    for subj in subjects:
        qs = list(
            db_session.scalars(
                select(Question)
                .where(Question.subject_id == subj.id, Question.is_active.is_(True))
                .order_by(Question.question_number.asc())
                .limit(5)
            ).all()
        )
        if len(qs) >= 5:
            picked.append(qs)
        if len(picked) == 2:
            break
    assert len(picked) == 2
    return picked[0], picked[1]


def _insert_synthetic_attempt(
    db_session: Session,
    user: User,
    *,
    status: str = "submitted",
    submitted_at: datetime | None,
    question_outcomes: list[tuple[Question, str]],
    subject_snapshot_override: str | None = None,
    topic_snapshot_override: str | None = None,
) -> ExamAttempt:
    mode = db_session.scalar(select(ExamMode).where(ExamMode.code == "quick_commute"))
    assert mode is not None

    correct_cnt = sum(1 for _, out in question_outcomes if out == "correct")
    incorrect_cnt = sum(1 for _, out in question_outcomes if out == "incorrect")
    unanswered_cnt = sum(1 for _, out in question_outcomes if out == "unanswered")
    total_cnt = len(question_outcomes)

    started_at = (submitted_at or datetime.now(timezone.utc)) - timedelta(minutes=10)
    attempt = ExamAttempt(
        user_id=user.id,
        exam_mode_id=mode.id,
        mode_code_snapshot=mode.code,
        mode_name_snapshot=mode.name,
        status=status,
        target_question_count=max(1, total_cnt),
        actual_question_count=total_cnt,
        duration_seconds=1800,
        started_at=started_at,
        expires_at=started_at + timedelta(minutes=30),
        submitted_at=submitted_at,
        submission_type="manual" if status == "submitted" else None,
        correct_marks_snapshot=Decimal("1.00"),
        incorrect_marks_snapshot=Decimal("-0.50"),
        unanswered_marks_snapshot=Decimal("0.00"),
        max_marks=Decimal(total_cnt),
        correct_count=correct_cnt,
        incorrect_count=incorrect_cnt,
        unanswered_count=unanswered_cnt,
    )
    db_session.add(attempt)
    db_session.flush()

    for idx, (question, outcome) in enumerate(question_outcomes, start=1):
        subj = db_session.get(Subject, question.subject_id)
        topic = db_session.get(Topic, question.topic_id)
        wrong_opt = next(
            o for o in ("A", "B", "C", "D") if o != question.correct_option
        )
        selected = (
            question.correct_option
            if outcome == "correct"
            else (wrong_opt if outcome == "incorrect" else None)
        )
        aq = ExamAttemptQuestion(
            attempt_id=attempt.id,
            question_id=question.id,
            subject_id=question.subject_id,
            topic_id=question.topic_id,
            subject_name_snapshot=subject_snapshot_override
            or (subj.name_bn or subj.name if subj else "Subject"),
            topic_name_snapshot=topic_snapshot_override
            or (topic.name_bn or topic.name if topic else "Topic"),
            position=idx,
            question_text_snapshot=question.question_text,
            option_a_snapshot=question.option_a,
            option_b_snapshot=question.option_b,
            option_c_snapshot=question.option_c,
            option_d_snapshot=question.option_d,
            correct_answer_snapshot=question.correct_option,
            explanation_snapshot=question.explanation,
            selected_answer=selected,
            result_status=outcome,
            awarded_marks=Decimal("1.00") if outcome == "correct" else Decimal("0.00"),
        )
        db_session.add(aq)

    db_session.flush()
    return attempt


def test_statistics_formulas_trends_dhaka_boundaries_and_no_double_counting(
    db_session: Session,
) -> None:
    user, _ = _create_user(db_session, "stats-wa@example.com")
    qs1, qs2 = _pick_two_subjects_with_questions(db_session)

    # Empty history -> zero-safe metrics
    empty_stats, _ = compute_weakness_statistics(
        db_session,
        user.id,
        period="last_30_days",
        reference_dhaka_date=date(2027, 1, 20),
    )
    assert empty_stats.total_exams == 0
    assert empty_stats.total_questions == 0
    assert empty_stats.accuracy is None
    assert empty_stats.coverage is None
    assert empty_stats.unanswered_rate is None

    # Create PracticeSession rows -> must NEVER be counted in weakness analysis
    ps = PracticeSession(
        user_id=user.id,
        session_type="subject",
        status="completed",
        total_questions=5,
        answered_count=5,
        correct_count=5,
        incorrect_count=0,
    )
    db_session.add(ps)
    db_session.flush()
    db_session.add(
        PracticeSessionQuestion(
            session_id=ps.id,
            question_id=qs1[0].id,
            position=1,
            selected_answer=qs1[0].correct_option,
            result_status="correct",
        )
    )

    # Cancelled & in-progress attempts -> must NOT be included
    _insert_synthetic_attempt(
        db_session,
        user,
        status="cancelled",
        submitted_at=None,
        question_outcomes=[(qs1[0], "incorrect"), (qs1[1], "incorrect")],
    )
    _insert_synthetic_attempt(
        db_session,
        user,
        status="in_progress",
        submitted_at=None,
        question_outcomes=[(qs1[2], "correct")],
    )

    # Asia/Dhaka date boundary check for period="last_7_days" with reference_dhaka_date = 2027-01-20:
    # Current window = [2027-01-14 00:00 +06:00, 2027-01-21 00:00 +06:00)
    # 2027-01-13T18:00:00Z IS 2027-01-14T00:00:00+06:00 -> IN current 7-day window!
    # 2027-01-13T17:59:59Z IS 2027-01-13T23:59:59+06:00 -> IN previous 7-day window!
    # Current attempt (subject 1: 4 correct, 1 incorrect -> 80% acc, 100% cov; subject 2: 1 correct, 1 incorrect, 3 unanswered -> 50% acc, 40% cov, <5 answered => insufficient_data)
    _insert_synthetic_attempt(
        db_session,
        user,
        status="submitted",
        submitted_at=datetime(2027, 1, 13, 18, 0, 0, tzinfo=timezone.utc),
        question_outcomes=[
            (qs1[0], "correct"),
            (qs1[1], "correct"),
            (qs1[2], "correct"),
            (qs1[3], "correct"),
            (qs1[4], "incorrect"),
            (qs2[0], "correct"),
            (qs2[1], "incorrect"),
            (qs2[2], "unanswered"),
            (qs2[3], "unanswered"),
            (qs2[4], "unanswered"),
        ],
    )

    # Previous 7-day window attempt for trend comparison on qs1: 2 correct, 3 incorrect -> 40% acc (+40pp delta -> improving!)
    _insert_synthetic_attempt(
        db_session,
        user,
        status="auto_submitted",
        submitted_at=datetime(2027, 1, 13, 17, 59, 59, tzinfo=timezone.utc),
        question_outcomes=[
            (qs1[0], "correct"),
            (qs1[1], "correct"),
            (qs1[2], "incorrect"),
            (qs1[3], "incorrect"),
            (qs1[4], "incorrect"),
        ],
    )

    # Add MistakeVaultItem with cumulative wrong_count=9 & MistakeVaultReview retries -> MUST NOT double-count into exam totals!
    mv_item = MistakeVaultItem(
        user_id=user.id,
        question_id=qs1[4].id,
        status="active",
        wrong_count=9,
        skipped_count=4,
        consecutive_correct=0,
    )
    db_session.add(mv_item)
    db_session.flush()
    db_session.add(
        MistakeVaultReview(
            vault_item_id=mv_item.id,
            selected_answer=qs1[4].correct_option,
            result_status="correct",
            reviewed_at=datetime(2027, 1, 15, 10, 0, 0, tzinfo=timezone.utc),
        )
    )
    db_session.flush()

    stats_7d, _ = compute_weakness_statistics(
        db_session,
        user.id,
        period="last_7_days",
        min_sample_size=5,
        reference_dhaka_date=date(2027, 1, 20),
    )

    # Totals in last_7_days reconcile purely from the 1 current submitted attempt (10 questions, NOT 10 + 9!)
    assert stats_7d.total_exams == 1
    assert stats_7d.total_questions == 10
    assert stats_7d.correct == 5
    assert stats_7d.incorrect == 2
    assert stats_7d.unanswered == 3
    assert stats_7d.answered_questions == 7
    assert stats_7d.accuracy == round((5 / 7) * 100, 2)
    assert stats_7d.coverage == 70.0
    assert stats_7d.unanswered_rate == 30.0
    assert stats_7d.trend_status == "improving"
    assert stats_7d.accuracy_delta_pp == round((5 / 7) * 100 - 40.0, 2)

    # Mistake Vault signals remain strictly separate
    assert stats_7d.mistake_vault_summary.active_items == 1
    assert stats_7d.mistake_vault_summary.cumulative_wrong_count == 9
    assert stats_7d.mistake_vault_summary.cumulative_skipped_count == 4
    assert stats_7d.mistake_vault_summary.reviews_in_period == 1
    assert stats_7d.mistake_vault_summary.correct_retries_in_period == 1

    # Subject 1 is strong (+40pp improving); Subject 2 has only 2 answered (<5) => insufficient_data!
    s1_stats = next(s for s in stats_7d.subjects if s.subject_id == qs1[0].subject_id)
    s2_stats = next(s for s in stats_7d.subjects if s.subject_id == qs2[0].subject_id)
    assert s1_stats.classification == "strong"
    assert s1_stats.sample_sufficient is True
    assert s1_stats.accuracy == 80.0
    assert s1_stats.previous_accuracy == 40.0
    assert s1_stats.accuracy_delta_pp == 40.0
    assert s1_stats.trend_status == "improving"

    assert s2_stats.sample_sufficient is False
    assert s2_stats.classification == "insufficient_data"
    assert s2_stats.accuracy == 50.0
    assert s2_stats.coverage == 40.0

    # all_time includes both submitted and auto_submitted attempts (15 questions total)
    stats_all, _ = compute_weakness_statistics(
        db_session,
        user.id,
        period="all_time",
        min_sample_size=5,
        reference_dhaka_date=date(2027, 1, 20),
    )
    assert stats_all.total_exams == 2
    assert stats_all.total_questions == 15
    assert stats_all.correct == 7
    assert stats_all.incorrect == 5
    assert stats_all.unanswered == 3


def test_historical_snapshots_respected_and_no_pii_in_prompt(
    db_session: Session,
) -> None:
    user, _ = _create_user(db_session, "secret.student.pii@example.com")
    qs1, _ = _pick_two_subjects_with_questions(db_session)

    _insert_synthetic_attempt(
        db_session,
        user,
        submitted_at=datetime.now(timezone.utc) - timedelta(hours=2),
        question_outcomes=[(q, "incorrect") for q in qs1],
        subject_snapshot_override="ঐতিহাসিক বিষয় স্ন্যাপশট",
        topic_snapshot_override="ঐতিহাসিক টপিক স্ন্যাপশট",
    )

    # Mutate live Subject/Topic names AFTER exam attempt
    subj = db_session.get(Subject, qs1[0].subject_id)
    assert subj is not None
    subj.name_bn = "পরিবর্তিত বিষয়"
    db_session.flush()

    stats, _ = compute_weakness_statistics(
        db_session, user.id, period="last_30_days"
    )
    assert stats.subjects[0].subject_name == "ঐতিহাসিক বিষয় স্ন্যাপশট"
    assert stats.topics[0].topic_name == "ঐতিহাসিক টপিক স্ন্যাপশট"

    prompt = build_weakness_analysis_prompt(stats, language="bn")
    assert "secret.student.pii@example.com" not in prompt
    assert "Weakness Student" not in prompt
    assert str(user.id) not in prompt
    assert str(stats.subjects[0].subject_id) in prompt


def test_ai_weakness_analysis_validation_id_guards_and_errors(
    client: TestClient,
    db_session: Session,
) -> None:
    user, headers = _create_user(db_session, "validate-wa@example.com", with_pro=True)
    qs1, qs2 = _pick_two_subjects_with_questions(db_session)

    # Empty history -> 200 honest insufficient-data response, zero AI calls & zero quota
    empty_res = client.post(
        "/api/v1/ai/weakness-analysis",
        json={"period": "last_30_days", "language": "bn"},
        headers=headers,
    )
    assert empty_res.status_code == 200
    empty_body = empty_res.json()
    assert empty_body["has_sufficient_data"] is False
    assert empty_body["data_status"] == "no_completed_exams"
    assert empty_body["analysis"] is None
    assert (
        db_session.scalar(
            select(func.count(AIInteraction.id)).where(AIInteraction.user_id == user.id)
        )
        == 0
    )

    # Insert valid exam attempt
    _insert_synthetic_attempt(
        db_session,
        user,
        submitted_at=datetime.now(timezone.utc) - timedelta(hours=1),
        question_outcomes=[(q, "incorrect") for q in qs1] + [(q, "correct") for q in qs2],
    )

    # Reject hallucinated subject_id from AI provider and log failed interaction + refund
    fake_subj_provider = SimpleNamespace(
        provider_name="gemini",
        model_name="gemini-4-hydrogen",
        generate_weakness_analysis=lambda _req: AIWeaknessProviderResult(
            output=wa_mod.WeaknessAnalysisAIOutput.model_validate(
                {
                    "summary": "সারাংশ",
                    "subject_analyses": [
                        {
                            "subject_id": str(uuid.uuid4()),
                            "classification": "weak",
                            "explanation": "ভুয়া বিষয় আইডি।",
                            "weak_topics": [],
                        }
                    ],
                    "recurring_patterns": [],
                    "recommendations": [],
                }
            ),
            provider="gemini",
            model="gemini-4-hydrogen",
        ),
    )
    with pytest.raises(wa_mod.AIDomainError) as subj_err:
        generate_or_get_weakness_analysis(
            db_session,
            user,
            WeaknessAnalysisRequest(period="last_30_days", language="bn"),
            provider=fake_subj_provider,  # type: ignore[arg-type]
        )
    assert subj_err.value.status_code == 502
    assert subj_err.value.code == "provider_invalid_response"

    failed_subj_row = db_session.scalar(
        select(AIInteraction).where(AIInteraction.user_id == user.id)
    )
    assert failed_subj_row is not None
    assert failed_subj_row.status == "failed"
    assert failed_subj_row.request_metadata["failure_category"] == "invalid_subject_reference"

    # Reject hallucinated topic_id from AI provider
    fake_topic_provider = SimpleNamespace(
        provider_name="gemini",
        model_name="gemini-4-hydrogen",
        generate_weakness_analysis=lambda _req: AIWeaknessProviderResult(
            output=wa_mod.WeaknessAnalysisAIOutput.model_validate(
                {
                    "summary": "সারাংশ",
                    "subject_analyses": [
                        {
                            "subject_id": str(qs1[0].subject_id),
                            "classification": "weak",
                            "explanation": "ব্যাখ্যা",
                            "weak_topics": [
                                {
                                    "topic_id": str(uuid.uuid4()),
                                    "explanation": "ভুয়া টপিক",
                                    "recommendation": "পরামর্শ",
                                }
                            ],
                        }
                    ],
                    "recurring_patterns": [],
                    "recommendations": [],
                }
            ),
            provider="gemini",
            model="gemini-4-hydrogen",
        ),
    )
    with pytest.raises(wa_mod.AIDomainError) as topic_err:
        generate_or_get_weakness_analysis(
            db_session,
            user,
            WeaknessAnalysisRequest(period="last_30_days", language="bn"),
            provider=fake_topic_provider,  # type: ignore[arg-type]
        )
    assert topic_err.value.status_code == 502

    # Timeout via GeminiProvider is handled cleanly & logged as failed with refunded slot
    req_obj = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/interactions")
    timeout_gemini = GeminiProvider(
        api_key="dummy-secret",
        client=SimpleNamespace(
            interactions=SimpleNamespace(
                create=lambda **_kw: (_ for _ in ()).throw(APITimeoutError(request=req_obj))
            )
        ),
    )
    with pytest.raises(wa_mod.AIDomainError) as timeout_err:
        generate_or_get_weakness_analysis(
            db_session,
            user,
            WeaknessAnalysisRequest(period="last_30_days", language="bn"),
            provider=timeout_gemini,
        )
    assert timeout_err.value.status_code == 504
    assert timeout_err.value.code == "provider_timeout"

    # Malformed output via GeminiProvider rejected cleanly (502)
    malformed_gemini = GeminiProvider(
        api_key="dummy-secret",
        client=SimpleNamespace(
            interactions=SimpleNamespace(
                create=lambda **_kw: SimpleNamespace(
                    id="ix-bad",
                    status="completed",
                    model="gemini-4-hydrogen",
                    output_text="{bad-json",
                    usage=None,
                )
            )
        ),
    )
    with pytest.raises(wa_mod.AIDomainError) as mal_err:
        generate_or_get_weakness_analysis(
            db_session,
            user,
            WeaknessAnalysisRequest(period="last_30_days", language="bn"),
            provider=malformed_gemini,
        )
    assert mal_err.value.status_code == 502

    usage = db_session.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == user.id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    assert usage is not None
    assert usage.ai_requests == 0


def test_weakness_analysis_caching_invalidation_entitlements_and_isolation(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_a, headers_a = _create_user(db_session, "cache-a@example.com", with_pro=True)
    user_b, headers_b = _create_user(db_session, "cache-b@example.com", with_pro=True)
    _, free_headers = _create_user(db_session, "free-wa@example.com", with_pro=False)
    _, inactive_headers = _create_user(
        db_session, "inactive-wa@example.com", is_active=False, with_pro=True
    )

    qs1, qs2 = _pick_two_subjects_with_questions(db_session)
    _insert_synthetic_attempt(
        db_session,
        user_a,
        submitted_at=datetime.now(timezone.utc) - timedelta(hours=3),
        question_outcomes=[(q, "incorrect") for q in qs1] + [(q, "correct") for q in qs2],
    )

    # 1. Anonymous (401), Inactive (403), Free disabled (403)
    assert (
        client.post(
            "/api/v1/ai/weakness-analysis", json={"period": "last_30_days"}
        ).status_code
        == 401
    )
    assert (
        client.get("/api/v1/ai/weakness-analysis/latest").status_code == 401
    )
    assert (
        client.post(
            "/api/v1/ai/weakness-analysis",
            json={"period": "last_30_days"},
            headers=inactive_headers,
        ).status_code
        == 403
    )
    free_res = client.post(
        "/api/v1/ai/weakness-analysis",
        json={"period": "last_30_days"},
        headers=free_headers,
    )
    assert free_res.status_code == 403
    assert free_res.json()["code"] == "entitlement_disabled"
    assert (
        client.get(
            "/api/v1/ai/weakness-analysis/latest", headers=free_headers
        ).status_code
        == 403
    )

    # 2. First GET /latest before generation -> has_saved_analysis=False, never invokes Gemini
    latest_before = client.get(
        "/api/v1/ai/weakness-analysis/latest?period=last_30_days", headers=headers_a
    )
    assert latest_before.status_code == 200
    assert latest_before.json()["has_saved_analysis"] is False
    assert latest_before.json()["statistics"]["total_exams"] == 1

    # 3. Generate analysis -> completed AIInteraction + ai_requests == 1
    gen1 = client.post(
        "/api/v1/ai/weakness-analysis",
        json={"period": "last_30_days", "language": "bn"},
        headers=headers_a,
    )
    assert gen1.status_code == 200
    body1 = gen1.json()
    assert body1["cached"] is False
    assert body1["analysis"]["summary"]

    # 4. Repeated call hits cache -> cached=True and ai_requests stays 1!
    gen2 = client.post(
        "/api/v1/ai/weakness-analysis",
        json={"period": "last_30_days", "language": "bn"},
        headers=headers_a,
    )
    assert gen2.status_code == 200
    assert gen2.json()["cached"] is True
    assert gen2.json()["interaction_id"] == body1["interaction_id"]
    usage_a = db_session.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == user_a.id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    assert usage_a is not None
    assert usage_a.ai_requests == 1

    # 5. User B cannot see User A's cached analysis
    latest_b = client.get(
        "/api/v1/ai/weakness-analysis/latest?period=last_30_days", headers=headers_b
    )
    assert latest_b.status_code == 200
    assert latest_b.json()["has_saved_analysis"] is False

    # 6. Different period (last_7_days) does NOT reuse last_30_days cache
    gen_7d = client.post(
        "/api/v1/ai/weakness-analysis",
        json={"period": "last_7_days", "language": "bn"},
        headers=headers_a,
    )
    assert gen_7d.status_code == 200
    assert gen_7d.json()["cached"] is False
    assert gen_7d.json()["interaction_id"] != body1["interaction_id"]

    # 7. New MistakeVault review invalidates last_30_days cache (is_stale=True on GET, fresh generation on POST)
    mv_item = MistakeVaultItem(
        user_id=user_a.id,
        question_id=qs1[0].id,
        status="active",
        wrong_count=1,
        skipped_count=0,
    )
    db_session.add(mv_item)
    db_session.flush()
    db_session.add(
        MistakeVaultReview(
            vault_item_id=mv_item.id,
            selected_answer=qs1[0].correct_option,
            result_status="correct",
            reviewed_at=datetime.now(timezone.utc),
        )
    )
    db_session.flush()

    stale_check = client.get(
        "/api/v1/ai/weakness-analysis/latest?period=last_30_days", headers=headers_a
    )
    assert stale_check.status_code == 200
    assert stale_check.json()["has_saved_analysis"] is True
    assert stale_check.json()["is_stale"] is True

    gen_after_mv = client.post(
        "/api/v1/ai/weakness-analysis",
        json={"period": "last_30_days", "language": "bn"},
        headers=headers_a,
    )
    assert gen_after_mv.status_code == 200
    assert gen_after_mv.json()["cached"] is False

    # 8. New completed exam invalidates cache
    _insert_synthetic_attempt(
        db_session,
        user_a,
        submitted_at=datetime.now(timezone.utc) - timedelta(minutes=10),
        question_outcomes=[(q, "correct") for q in qs1],
    )
    gen_after_exam = client.post(
        "/api/v1/ai/weakness-analysis",
        json={"period": "last_30_days", "language": "bn"},
        headers=headers_a,
    )
    assert gen_after_exam.status_code == 200
    assert gen_after_exam.json()["cached"] is False

    # 9. Prompt-version change invalidates cache
    monkeypatch.setattr(wa_mod, "WEAKNESS_PROMPT_VERSION", "weakness_analysis_v2")
    gen_after_prompt = client.post(
        "/api/v1/ai/weakness-analysis",
        json={"period": "last_30_days", "language": "bn"},
        headers=headers_a,
    )
    assert gen_after_prompt.status_code == 200
    assert gen_after_prompt.json()["cached"] is False


def test_concurrent_weakness_analysis_requests_cannot_bypass_daily_quota() -> None:
    session_factory = get_session_factory()
    created_user_id: uuid.UUID | None = None
    created_attempt_ids: list[uuid.UUID] = []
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
                    PlanEntitlement.feature_code == "weakness_analysis",
                )
            )
            assert ent is not None
            original_free_ent = (ent.access_mode, ent.limit_value, ent.limit_period)
            ent.access_mode = "limited"
            ent.limit_value = 2
            ent.limit_period = "day"

            user = User(
                full_name="Concurrent WA Tester",
                email=f"conc-wa-{uuid.uuid4().hex[:8]}@example.com",
                password_hash=hash_password("StrongPass123!"),
                role="student",
                target_bcs_batch="47th BCS",
                is_active=True,
                email_verified_at=datetime.now(timezone.utc),
            )
            setup_db.add(user)
            setup_db.flush()
            created_user_id = user.id

            qs1, _ = _pick_two_subjects_with_questions(setup_db)
            attempt = _insert_synthetic_attempt(
                setup_db,
                user,
                submitted_at=datetime.now(timezone.utc) - timedelta(hours=1),
                question_outcomes=[(q, "incorrect") for q in qs1],
            )
            created_attempt_ids.append(attempt.id)
            setup_db.commit()

        mock_provider = MockAIProvider()

        def worker(_idx: int) -> str:
            with session_factory() as worker_db:
                u = worker_db.get(User, created_user_id)
                assert u is not None
                try:
                    # force_refresh=True forces provider execution instead of cache hit
                    generate_or_get_weakness_analysis(
                        worker_db,
                        u,
                        WeaknessAnalysisRequest(
                            period="last_30_days",
                            language="bn",
                            force_refresh=True,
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
                            PlanEntitlement.feature_code == "weakness_analysis",
                        )
                    )
                    if ent is not None:
                        ent.access_mode, ent.limit_value, ent.limit_period = original_free_ent
            if created_attempt_ids:
                cleanup_db.execute(
                    delete(ExamAttemptQuestion).where(
                        ExamAttemptQuestion.attempt_id.in_(created_attempt_ids)
                    )
                )
                cleanup_db.execute(
                    delete(ExamAttempt).where(ExamAttempt.id.in_(created_attempt_ids))
                )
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
