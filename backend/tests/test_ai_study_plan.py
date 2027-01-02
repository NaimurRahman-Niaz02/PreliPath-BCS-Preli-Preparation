"""Comprehensive tests for Stage 4: AI Study Plan feature."""

from collections.abc import Generator
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import json
from types import SimpleNamespace
import uuid

from fastapi.testclient import TestClient
from google.genai._interactions import APITimeoutError
import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.core.security import create_access_token, hash_password
from app.db.base import dhaka_today
from app.db.dependencies import get_db
from app.main import app
from app.models.administration import PlatformSetting
from app.models.authentication import AuthSession
from app.models.examination import Exam, ExamAttempt, ExamAttemptQuestion, ExamMode
from app.models.learning import (
    AIInteraction,
    MistakeVaultItem,
    StudyPlan,
    StudyPlanTask,
)
from app.models.question_bank import Question, Subject, Topic
from app.models.subscription import (
    PlanEntitlement,
    Subscription,
    SubscriptionPlan,
    UserDailyUsage,
)
from app.models.user import User
from app.schemas.ai import (
    StudyPlanCreateRequest,
    StudyStrategyAIOutput,
    StudyStrategyTaskAIOutput,
)
from app.services.ai import providers as ai_providers_mod
from app.services.ai import study_plan_service as sp_mod
from app.services.ai.context_builder import AIDomainError
from app.services.ai.providers import (
    AIStudyStrategyProviderResult,
    GeminiProvider,
    MockAIProvider,
)
from app.services.ai.study_plan_service import generate_or_get_study_plan


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Isolated PostgreSQL transaction rolled back cleanly after each test."""
    from app.db.database import get_engine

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
    with_pro: bool = True,
) -> tuple[User, dict[str, str]]:
    user = User(
        full_name="Study Plan Student",
        email=email.lower(),
        password_hash=hash_password("StrongPass123!"),
        role="student",
        target_bcs_batch="47th BCS",
        is_active=True,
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
        db_session.add(
            Subscription(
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
        )
        db_session.flush()

    auth_session = AuthSession(
        user_id=user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db_session.add(auth_session)
    db_session.flush()

    token = create_access_token(
        user_id=user.id,
        session_id=auth_session.id,
        role=user.role,
    )
    return user, {"Authorization": f"Bearer {token}"}


def _pick_two_subjects_and_questions(
    db_session: Session,
) -> tuple[Subject, Topic, Question, Subject, Topic, Question]:
    subjects = list(
        db_session.scalars(
            select(Subject)
            .where(Subject.is_active.is_(True))
            .order_by(Subject.display_order.asc())
            .limit(2)
        ).all()
    )
    assert len(subjects) >= 2
    s1, s2 = subjects[0], subjects[1]
    t1 = db_session.scalar(
        select(Topic).where(Topic.subject_id == s1.id, Topic.is_active.is_(True)).limit(1)
    )
    t2 = db_session.scalar(
        select(Topic).where(Topic.subject_id == s2.id, Topic.is_active.is_(True)).limit(1)
    )
    assert t1 is not None and t2 is not None
    q1 = db_session.scalar(
        select(Question).where(Question.subject_id == s1.id, Question.is_active.is_(True)).limit(1)
    )
    q2 = db_session.scalar(
        select(Question).where(Question.subject_id == s2.id, Question.is_active.is_(True)).limit(1)
    )
    assert q1 is not None and q2 is not None
    return s1, t1, q1, s2, t2, q2


def _seed_exam_attempt_and_mistake(
    db_session: Session,
    user: User,
    question: Question,
    subject: Subject,
    topic: Topic,
) -> None:
    mode = db_session.scalar(select(ExamMode).where(ExamMode.code == "quick_commute"))
    assert mode is not None
    now = datetime.now(timezone.utc)
    attempt = ExamAttempt(
        user_id=user.id,
        exam_mode_id=mode.id,
        mode_code_snapshot=mode.code,
        mode_name_snapshot=mode.name,
        status="submitted",
        target_question_count=1,
        actual_question_count=1,
        duration_seconds=mode.duration_seconds,
        started_at=now - timedelta(minutes=20),
        expires_at=now + timedelta(minutes=10),
        submitted_at=now - timedelta(minutes=5),
        submission_type="manual",
        correct_marks_snapshot=Decimal("1.00"),
        incorrect_marks_snapshot=Decimal("-0.50"),
        unanswered_marks_snapshot=Decimal("0.00"),
        max_marks=Decimal("1.00"),
        total_score=Decimal("-0.50"),
        percentage=Decimal("0.00"),
        correct_count=0,
        incorrect_count=1,
        unanswered_count=0,
        passed=False,
    )
    db_session.add(attempt)
    db_session.flush()

    db_session.add(
        ExamAttemptQuestion(
            attempt_id=attempt.id,
            question_id=question.id,
            subject_id=subject.id,
            topic_id=topic.id,
            subject_name_snapshot=subject.name_bn,
            topic_name_snapshot=topic.name_bn or topic.name,
            position=1,
            question_text_snapshot=question.question_text,
            option_a_snapshot=question.option_a,
            option_b_snapshot=question.option_b,
            option_c_snapshot=question.option_c,
            option_d_snapshot=question.option_d,
            correct_answer_snapshot=question.correct_option,
            explanation_snapshot=question.explanation,
            selected_answer="B" if question.correct_option != "B" else "A",
            result_status="incorrect",
            awarded_marks=Decimal("-0.50"),
        )
    )
    db_session.add(
        MistakeVaultItem(
            user_id=user.id,
            question_id=question.id,
            subject_id_snapshot=subject.id,
            subject_name_snapshot=subject.name_bn,
            topic_id_snapshot=topic.id,
            topic_name_snapshot=topic.name_bn,
            question_text_snapshot=question.question_text,
            option_a_snapshot=question.option_a,
            option_b_snapshot=question.option_b,
            option_c_snapshot=question.option_c,
            option_d_snapshot=question.option_d,
            correct_answer_snapshot=question.correct_option,
            explanation_snapshot=question.explanation,
            status="active",
            wrong_count=2,
            skipped_count=0,
            consecutive_correct=0,
            first_added_at=now - timedelta(days=1),
            last_attempted_at=now - timedelta(minutes=5),
        )
    )
    db_session.flush()


def _create_published_full_mock_exam(db_session: Session) -> Exam:
    full_mode = db_session.scalar(select(ExamMode).where(ExamMode.code == "full_mock"))
    assert full_mode is not None
    slug = f"test-full-mock-{uuid.uuid4().hex[:8]}"
    exam = Exam(
        code=f"FM-{uuid.uuid4().hex[:6]}",
        slug=slug,
        title="Full Mock BCS Test",
        title_bn="পূর্ণাঙ্গ বিসিএস মক টেস্ট",
        description="Test full mock",
        exam_mode_id=full_mode.id,
        availability_type="on_demand",
        status="published",
        published_at=datetime.now(timezone.utc) - timedelta(hours=1),
    )
    db_session.add(exam)
    db_session.flush()
    return exam


def test_study_plan_auth_and_entitlement_guards(
    client: TestClient,
    db_session: Session,
) -> None:
    """Unauthenticated gets 401; Free user gets 403 entitlement_disabled."""
    random_plan_id = uuid.uuid4()
    random_task_id = uuid.uuid4()
    assert client.post("/api/v1/ai/study-strategies", json={}).status_code == 401
    assert client.get("/api/v1/ai/study-strategies/current").status_code == 401
    assert client.get("/api/v1/ai/study-strategies/history").status_code == 401
    assert client.get(f"/api/v1/ai/study-strategies/{random_plan_id}").status_code == 401
    assert (
        client.patch(
            f"/api/v1/ai/study-strategies/{random_plan_id}/tasks/{random_task_id}",
            json={"status": "completed"},
        ).status_code
        == 401
    )

    _, free_headers = _create_user(
        db_session, f"free-sp-{uuid.uuid4()}@prelipath.test", with_pro=False
    )
    res = client.post(
        "/api/v1/ai/study-strategies",
        json={"duration_days": 7, "available_minutes_per_day": 60},
        headers=free_headers,
    )
    assert res.status_code == 403
    assert res.json()["code"] == "entitlement_disabled"

    cur_res = client.get("/api/v1/ai/study-strategies/current", headers=free_headers)
    assert cur_res.status_code == 403


def test_study_plan_request_validation_rejects_bad_inputs(
    client: TestClient,
    db_session: Session,
) -> None:
    """Invalid durations, budgets, rest-day sets, past exam dates, and unknown subjects return 422."""
    _, pro_headers = _create_user(db_session, f"val-sp-{uuid.uuid4()}@prelipath.test")

    # Invalid duration
    assert (
        client.post(
            "/api/v1/ai/study-strategies",
            json={"duration_days": 10},
            headers=pro_headers,
        ).status_code
        == 422
    )
    # Daily minutes below min / above max
    assert (
        client.post(
            "/api/v1/ai/study-strategies",
            json={"available_minutes_per_day": 10},
            headers=pro_headers,
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/ai/study-strategies",
            json={"available_minutes_per_day": 900},
            headers=pro_headers,
        ).status_code
        == 422
    )
    # Empty weekdays / out-of-range weekday
    assert (
        client.post(
            "/api/v1/ai/study-strategies",
            json={"study_weekdays": []},
            headers=pro_headers,
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/ai/study-strategies",
            json={"study_weekdays": [7]},
            headers=pro_headers,
        ).status_code
        == 422
    )
    # Past target exam date
    yesterday = (dhaka_today() - timedelta(days=1)).isoformat()
    past_res = client.post(
        "/api/v1/ai/study-strategies",
        json={"target_exam_date": yesterday},
        headers=pro_headers,
    )
    assert past_res.status_code == 422
    assert past_res.json()["code"] == "invalid_target_exam_date"

    # Non-existent focus subject ID
    bad_subj = client.post(
        "/api/v1/ai/study-strategies",
        json={"focus_subject_ids": [str(uuid.uuid4())]},
        headers=pro_headers,
    )
    assert bad_subj.status_code == 422
    assert bad_subj.json()["code"] == "invalid_focus_subject"


def test_starter_plan_for_user_without_history_and_personalized_for_user_with_history(
    client: TestClient,
    db_session: Session,
) -> None:
    """No-exam user gets 'starter' plan; user with exam + Mistake Vault gets 'personalized' plan."""
    # Empty-history Pro user
    user_new, headers_new = _create_user(
        db_session, f"starter-{uuid.uuid4()}@prelipath.test"
    )
    empty_cur = client.get("/api/v1/ai/study-strategies/current", headers=headers_new)
    assert empty_cur.status_code == 200
    assert empty_cur.json()["has_active_plan"] is False
    assert empty_cur.json()["data_status"] == "none"

    starter_res = client.post(
        "/api/v1/ai/study-strategies",
        json={
            "duration_days": 7,
            "available_minutes_per_day": 60,
            "study_weekdays": [0, 2, 4],
            "intensity": "balanced",
        },
        headers=headers_new,
    )
    assert starter_res.status_code == 200, starter_res.text
    starter_body = starter_res.json()
    assert starter_body["data_status"] == "starter"
    assert starter_body["plan"]["plan_type"] == "starter"
    assert starter_body["plan"]["status"] == "active"
    assert len(starter_body["plan"]["tasks"]) >= 1

    # Verify every starter task respects selected weekdays [0, 2, 4] and daily budget <= 60
    minutes_by_day: dict[int, int] = {}
    for task in starter_body["plan"]["tasks"]:
        task_weekday = date.fromisoformat(task["task_date"]).weekday()
        assert task_weekday in {0, 2, 4}
        assert task["activity_type"] != "mistake_vault_review"
        minutes_by_day[task["day_number"]] = (
            minutes_by_day.get(task["day_number"], 0) + task["estimated_minutes"]
        )
    assert all(total <= 60 for total in minutes_by_day.values())

    # Personalized Pro user with exam attempt + mistake vault item + published full mock
    _create_published_full_mock_exam(db_session)
    user_perf, headers_perf = _create_user(
        db_session, f"perf-{uuid.uuid4()}@prelipath.test"
    )
    s1, t1, q1, _, _, _ = _pick_two_subjects_and_questions(db_session)
    _seed_exam_attempt_and_mistake(db_session, user_perf, q1, s1, t1)

    perf_res = client.post(
        "/api/v1/ai/study-strategies",
        json={
            "duration_days": 14,
            "available_minutes_per_day": 120,
            "study_weekdays": [0, 1, 2, 3, 4, 5, 6],
            "intensity": "intensive",
            "focus_subject_ids": [str(s1.id)],
        },
        headers=headers_perf,
    )
    assert perf_res.status_code == 200, perf_res.text
    perf_body = perf_res.json()
    assert perf_body["data_status"] == "personalized"
    assert perf_body["plan"]["plan_type"] == "personalized"
    activities = {t["activity_type"] for t in perf_body["plan"]["tasks"]}
    assert "mistake_vault_review" in activities

    # AIInteraction and daily usage persisted
    interaction = db_session.scalar(
        select(AIInteraction).where(AIInteraction.id == uuid.UUID(perf_body["plan"]["ai_interaction_id"]))
    )
    assert interaction is not None
    assert interaction.interaction_type == "study_strategy"
    assert interaction.status == "completed"

    # Cached response on identical re-request with force_regenerate=False
    cached_res = client.post(
        "/api/v1/ai/study-strategies",
        json={
            "duration_days": 14,
            "available_minutes_per_day": 120,
            "study_weekdays": [0, 1, 2, 3, 4, 5, 6],
            "intensity": "intensive",
            "focus_subject_ids": [str(s1.id)],
            "force_regenerate": False,
        },
        headers=headers_perf,
    )
    assert cached_res.status_code == 200
    assert cached_res.json()["cached"] is True
    assert cached_res.json()["plan"]["id"] == perf_body["plan"]["id"]


def test_task_updates_auto_completion_history_and_ownership(
    client: TestClient,
    db_session: Session,
) -> None:
    """Task completion updates progress, auto-completes/reactivates plan, protects archived & other users."""
    user_a, headers_a = _create_user(db_session, f"task-a-{uuid.uuid4()}@prelipath.test")
    _, headers_b = _create_user(db_session, f"task-b-{uuid.uuid4()}@prelipath.test")

    # Small plan with [0] weekday so only 1 study day inside 7 days -> fast completion check
    create_res = client.post(
        "/api/v1/ai/study-strategies",
        json={
            "duration_days": 7,
            "available_minutes_per_day": 30,
            "study_weekdays": [dhaka_today().weekday()],
            "intensity": "relaxed",
        },
        headers=headers_a,
    )
    assert create_res.status_code == 200
    plan_v1 = create_res.json()["plan"]
    plan_v1_id = plan_v1["id"]
    tasks_v1 = plan_v1["tasks"]
    assert len(tasks_v1) >= 1

    # User B cannot read or mutate User A's plan
    assert client.get(f"/api/v1/ai/study-strategies/{plan_v1_id}", headers=headers_b).status_code == 404
    assert (
        client.patch(
            f"/api/v1/ai/study-strategies/{plan_v1_id}/tasks/{tasks_v1[0]['id']}",
            json={"status": "completed"},
            headers=headers_b,
        ).status_code
        == 404
    )

    # Mark all tasks completed -> plan automatically becomes 'completed'
    last_response = None
    for idx, t in enumerate(tasks_v1):
        res = client.patch(
            f"/api/v1/ai/study-strategies/{plan_v1_id}/tasks/{t['id']}",
            json={"status": "completed"},
            headers=headers_a,
        )
        assert res.status_code == 200
        last_response = res.json()
        assert last_response["plan"]["progress"]["completed_tasks"] == idx + 1

    assert last_response is not None
    assert last_response["plan"]["status"] == "completed"
    assert last_response["plan"]["progress"]["completion_percentage"] == 100.0

    # Reopen first task back to pending -> plan reactivates to 'active'
    reopen_res = client.patch(
        f"/api/v1/ai/study-strategies/{plan_v1_id}/tasks/{tasks_v1[0]['id']}",
        json={"status": "pending"},
        headers=headers_a,
    )
    assert reopen_res.status_code == 200
    assert reopen_res.json()["plan"]["status"] == "active"

    # Generate a second plan -> first plan gets archived
    create_v2_res = client.post(
        "/api/v1/ai/study-strategies",
        json={
            "duration_days": 7,
            "available_minutes_per_day": 60,
            "study_weekdays": [0, 1, 2, 3, 4, 5, 6],
            "intensity": "balanced",
            "force_regenerate": True,
        },
        headers=headers_a,
    )
    assert create_v2_res.status_code == 200
    plan_v2_id = create_v2_res.json()["plan"]["id"]
    assert plan_v2_id != plan_v1_id

    # Cannot mutate archived plan tasks
    archived_patch = client.patch(
        f"/api/v1/ai/study-strategies/{plan_v1_id}/tasks/{tasks_v1[0]['id']}",
        json={"status": "skipped"},
        headers=headers_a,
    )
    assert archived_patch.status_code == 409
    assert archived_patch.json()["code"] == "study_plan_archived"

    # History lists both newest first
    hist_res = client.get("/api/v1/ai/study-strategies/history", headers=headers_a)
    assert hist_res.status_code == 200
    hist = hist_res.json()
    assert hist["total"] == 2
    assert hist["items"][0]["id"] == plan_v2_id
    assert hist["items"][0]["status"] == "active"
    assert hist["items"][1]["id"] == plan_v1_id
    assert hist["items"][1]["status"] == "archived"

    assert user_a.id is not None


class _FixedStrategyProvider:
    provider_name = "mock"
    model_name = "mock-validator-test"

    def __init__(self, output: StudyStrategyAIOutput) -> None:
        self._output = output

    def generate_question_explanation(self, request):  # pragma: no cover
        raise NotImplementedError

    def generate_weakness_analysis(self, request):  # pragma: no cover
        raise NotImplementedError

    def generate_study_strategy(self, request) -> AIStudyStrategyProviderResult:
        return AIStudyStrategyProviderResult(
            output=self._output,
            provider=self.provider_name,
            model=self.model_name,
            duration_ms=1,
        )


def test_strict_schedule_validation_preserves_existing_active_plan_on_failure(
    db_session: Session,
) -> None:
    """Invalid AI outputs (rest day, budget overflow, bad subject/topic/exam, unavailable feature) fail cleanly without archiving existing active plan."""
    user, _ = _create_user(db_session, f"strict-{uuid.uuid4()}@prelipath.test")
    s1, t1, _, s2, t2, _ = _pick_two_subjects_and_questions(db_session)

    # First create a valid active plan with MockAIProvider
    ref_monday = date(2027, 1, 4)  # Monday (weekday 0)
    valid_res = generate_or_get_study_plan(
        db_session,
        user,
        StudyPlanCreateRequest(
            duration_days=7,
            available_minutes_per_day=60,
            study_weekdays=[0, 2],  # Only Day 1 (Mon) & Day 3 (Wed)
            intensity="balanced",
        ),
        provider=MockAIProvider(),
        reference_dhaka_date=ref_monday,
    )
    assert valid_res.plan is not None
    original_plan_id = valid_res.plan.id

    invalid_cases = [
        # 1. Task scheduled on rest day (Day 2 = Tuesday)
        StudyStrategyAIOutput(
            title="Bad Rest Day Plan",
            summary="Summary",
            tasks=[
                StudyStrategyTaskAIOutput(
                    day_number=2,
                    title="Rest day task",
                    description="Should fail",
                    activity_type="topic_revision",
                    priority="high",
                    subject_id=s1.id,
                    topic_id=t1.id,
                    estimated_minutes=30,
                )
            ],
        ),
        # 2. Daily budget overflow (40 + 35 = 75 > 60 on Day 1)
        StudyStrategyAIOutput(
            title="Bad Budget Plan",
            summary="Summary",
            tasks=[
                StudyStrategyTaskAIOutput(
                    day_number=1,
                    title="Task 1",
                    description="Desc",
                    activity_type="topic_revision",
                    priority="high",
                    subject_id=s1.id,
                    estimated_minutes=40,
                ),
                StudyStrategyTaskAIOutput(
                    day_number=1,
                    title="Task 2",
                    description="Desc",
                    activity_type="anushilon_practice",
                    priority="medium",
                    subject_id=s2.id,
                    estimated_minutes=35,
                ),
            ],
        ),
        # 3. Unknown subject_id
        StudyStrategyAIOutput(
            title="Bad Subject Plan",
            summary="Summary",
            tasks=[
                StudyStrategyTaskAIOutput(
                    day_number=1,
                    title="Task",
                    description="Desc",
                    activity_type="topic_revision",
                    priority="high",
                    subject_id=uuid.uuid4(),
                    estimated_minutes=30,
                )
            ],
        ),
        # 4. Mismatched topic_id belonging to s2 paired with s1
        StudyStrategyAIOutput(
            title="Bad Topic Subject Plan",
            summary="Summary",
            tasks=[
                StudyStrategyTaskAIOutput(
                    day_number=1,
                    title="Task",
                    description="Desc",
                    activity_type="topic_revision",
                    priority="high",
                    subject_id=s1.id,
                    topic_id=t2.id,
                    estimated_minutes=30,
                )
            ],
        ),
        # 5. Mistake vault review scheduled when user has 0 active mistakes
        StudyStrategyAIOutput(
            title="Bad Mistake Vault Plan",
            summary="Summary",
            tasks=[
                StudyStrategyTaskAIOutput(
                    day_number=1,
                    title="MV",
                    description="Desc",
                    activity_type="mistake_vault_review",
                    priority="high",
                    estimated_minutes=30,
                )
            ],
        ),
        # 6. Full mock exam scheduled with invalid exam_id / unavailable exam
        StudyStrategyAIOutput(
            title="Bad Exam Plan",
            summary="Summary",
            tasks=[
                StudyStrategyTaskAIOutput(
                    day_number=1,
                    title="Exam",
                    description="Desc",
                    activity_type="full_mock_exam",
                    priority="high",
                    exam_id=uuid.uuid4(),
                    estimated_minutes=60,
                )
            ],
        ),
    ]

    for bad_output in invalid_cases:
        with pytest.raises(AIDomainError) as exc_info:
            generate_or_get_study_plan(
                db_session,
                user,
                StudyPlanCreateRequest(
                    duration_days=7,
                    available_minutes_per_day=60,
                    study_weekdays=[0, 2],
                    intensity="balanced",
                    force_regenerate=True,
                ),
                provider=_FixedStrategyProvider(bad_output),
                reference_dhaka_date=ref_monday,
            )
        assert exc_info.value.code == "ai_invalid_study_plan"

    # Existing active plan was NEVER archived on validation failures
    still_active = db_session.get(StudyPlan, original_plan_id)
    assert still_active is not None
    assert still_active.status == "active"

    # Only 1 completed AIInteraction exists for study_strategy (all failures marked 'failed' and quota refunded)
    usage = db_session.scalar(
        select(UserDailyUsage).where(UserDailyUsage.user_id == user.id)
    )
    assert usage is not None
    assert usage.ai_requests == 1


def test_disabled_daily_schedule_forbids_quick_commute_exam(
    db_session: Session,
) -> None:
    """When daily schedule setting is disabled, quick_commute_exam tasks are rejected."""
    user, _ = _create_user(db_session, f"nosched-{uuid.uuid4()}@prelipath.test")
    setting_row = db_session.scalar(
        select(PlatformSetting).where(
            PlatformSetting.setting_key == "daily_quick_commute_schedule"
        )
    )
    if setting_row is None:
        setting_row = PlatformSetting(
            setting_key="daily_quick_commute_schedule",
            setting_value={"enabled": False, "start_time": "21:00", "timezone": "Asia/Dhaka"},
        )
        db_session.add(setting_row)
    else:
        setting_row.setting_value = {
            **dict(setting_row.setting_value or {}),
            "enabled": False,
        }
    db_session.flush()

    bad_output = StudyStrategyAIOutput(
        title="Quick Commute Unavailable",
        summary="Summary",
        tasks=[
            StudyStrategyTaskAIOutput(
                day_number=1,
                title="Take Quick Commute",
                description="Desc",
                activity_type="quick_commute_exam",
                priority="medium",
                estimated_minutes=30,
            )
        ],
    )
    with pytest.raises(AIDomainError) as exc_info:
        generate_or_get_study_plan(
            db_session,
            user,
            StudyPlanCreateRequest(duration_days=7, available_minutes_per_day=60),
            provider=_FixedStrategyProvider(bad_output),
            reference_dhaka_date=date(2027, 1, 4),
        )
    assert exc_info.value.code == "ai_invalid_study_plan"


def test_gemini_provider_timeout_refunds_quota_and_preserves_plan(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Gemini timeout fails cleanly, refunds daily quota, and leaves prior active plan untouched."""
    user, _ = _create_user(db_session, f"timeout-{uuid.uuid4()}@prelipath.test")
    first = generate_or_get_study_plan(
        db_session,
        user,
        StudyPlanCreateRequest(duration_days=7, available_minutes_per_day=60),
        provider=MockAIProvider(),
    )
    assert first.plan is not None

    monkeypatch.setattr(
        sp_mod,
        "get_ai_provider",
        lambda: GeminiProvider(api_key="test-key", model="gemini-4-hydrogen"),
    )

    class _FakeInteractions:
        def create(self, **kwargs):
            req = httpx.Request("POST", "https://example.test/v1beta/interactions")
            raise APITimeoutError(request=req)

    monkeypatch.setattr(
        GeminiProvider,
        "_get_client",
        lambda self: SimpleNamespace(interactions=_FakeInteractions()),
    )

    with pytest.raises(AIDomainError) as exc_info:
        generate_or_get_study_plan(
            db_session,
            user,
            StudyPlanCreateRequest(
                duration_days=7, available_minutes_per_day=60, force_regenerate=True
            ),
        )
    assert exc_info.value.status_code == 504

    usage = db_session.scalar(
        select(UserDailyUsage).where(UserDailyUsage.user_id == user.id)
    )
    assert usage is not None
    assert usage.ai_requests == 1
    assert db_session.get(StudyPlan, first.plan.id).status == "active"


def test_gemini_provider_generate_study_strategy_contract(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """GeminiProvider calls Interactions API with simplified schema and parses structured StudyPlan JSON."""
    captured: dict = {}
    sample_sid = str(uuid.uuid4())
    fake_output = {
        "title": "৭ দিনের এআই প্ল্যান",
        "summary": "পরিকল্পিত প্রস্তুতি।",
        "tasks": [
            {
                "day_number": 1,
                "title": "বাংলা সাহিত্য অনুশীলন",
                "description": "চর্যাপদ ও মধ্যযুগ অনুশীলন করুন।",
                "activity_type": "topic_revision",
                "priority": "high",
                "subject_id": sample_sid,
                "topic_id": None,
                "exam_id": None,
                "estimated_minutes": 45,
            }
        ],
    }

    class _FakeInteractions:
        def create(self, **kwargs):
            captured.update(kwargs)
            return SimpleNamespace(
                id="int-sp-1",
                status="completed",
                model="gemini-4-hydrogen",
                output_text=json.dumps(fake_output, ensure_ascii=False),
                usage=SimpleNamespace(
                    total_input_tokens=150,
                    total_output_tokens=200,
                    total_thought_tokens=20,
                    total_tokens=370,
                ),
            )

    provider = GeminiProvider(api_key="test-key", model="gemini-4-hydrogen")
    monkeypatch.setattr(
        provider, "_get_client", lambda: SimpleNamespace(interactions=_FakeInteractions())
    )

    from app.services.ai.providers.base import AIProviderRequest

    result = provider.generate_study_strategy(
        AIProviderRequest(
            system_instruction="sys",
            prompt="prompt",
            language="bn",
            prompt_version="study_strategy_v1",
        )
    )
    assert captured["model"] == "gemini-4-hydrogen"
    assert "maxItems" not in json.dumps(captured["response_format"])
    assert "format" not in json.dumps(captured["response_format"])
    assert result.output.title == "৭ দিনের এআই প্ল্যান"
    assert result.output.tasks[0].estimated_minutes == 45
    assert result.total_tokens == 370
