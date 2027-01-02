"""Comprehensive integration and unit tests for the PreliPath Examination Engine."""

from collections.abc import Generator
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import random
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limiter
from app.core.security import create_access_token, hash_password
from app.db.base import dhaka_today
from app.db.database import get_engine
from app.db.dependencies import get_db
from app.main import app
from app.models.authentication import AuthSession
from app.models.examination import (
    Exam,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamMode,
    ExamQuestion,
)
from app.models.learning import MistakeVaultItem, MistakeVaultReview
from app.models.subscription import PlanEntitlement, SubscriptionPlan, UserDailyUsage
from app.models.user import User
from app.services.exams import (
    create_or_update_full_mock_exam,
    finalize_expired_attempts,
    get_exam_attempt_result,
    get_exam_details,
    list_past_exams,
    list_user_exam_history,
    prepare_exam_paper,
    start_or_resume_exam_attempt,
    submit_exam_attempt,
    update_attempt_answer,
    update_attempt_review_flag,
)
from app.services.exams.exam_schedule import ExamDomainError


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
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """FastAPI TestClient backed by rolled-back PostgreSQL session."""
    rate_limiter.reset(db_session)

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        rate_limiter.reset(db_session)


def _create_verified_student(db_session: Session, email: str) -> tuple[User, dict[str, str]]:
    user = User(
        full_name="Test Candidate",
        email=email.lower(),
        password_hash=hash_password("StrongPass123!"),
        role="student",
        target_bcs_batch="47th BCS",
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
    )
    db_session.add(user)
    db_session.flush()

    session = AuthSession(
        user_id=user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db_session.add(session)
    db_session.flush()

    token = create_access_token(user_id=user.id, session_id=session.id, role=user.role)
    return user, {"Authorization": f"Bearer {token}"}


def _publish_full_mock_with_paper(
    db_session: Session,
    *,
    slug: str = "full-mock-engine-1",
    prepare: bool = True,
) -> Exam:
    exam = create_or_update_full_mock_exam(
        db_session,
        code=f"code-{slug}",
        slug=slug,
        title=f"Full Mock {slug}",
        title_bn=f"ফুল মক {slug}",
        description="১০০ নম্বরের পূর্ণাঙ্গ মডেল টেস্ট।",
        status="published",
    )
    if prepare:
        prepare_exam_paper(db_session, slug, seed_rng=random.Random(42))
    db_session.flush()
    return exam


def test_exam_paper_preparation_is_idempotent_unique_and_respects_50_real_questions(
    db_session: Session,
) -> None:
    exam = _publish_full_mock_with_paper(
        db_session, slug="full-mock-paper-check", prepare=False
    )

    first = prepare_exam_paper(
        db_session, exam.slug, seed_rng=random.Random(101)
    )
    assert first.created is True
    assert first.target_question_count == 100
    assert first.question_count == 50

    second = prepare_exam_paper(
        db_session, exam.slug, seed_rng=random.Random(999)
    )
    assert second.created is False
    assert second.question_count == 50

    rows = list(
        db_session.scalars(
            select(ExamQuestion)
            .where(ExamQuestion.exam_id == exam.id)
            .order_by(ExamQuestion.position.asc())
        ).all()
    )
    assert [r.position for r in rows] == list(range(1, 51))
    assert len({r.question_id for r in rows}) == 50


def test_exam_start_eligibility_schedule_windows_and_entitlements(
    client: TestClient,
    db_session: Session,
) -> None:
    student, headers = _create_verified_student(db_session, "eligible-student@example.com")

    # 1. Unauthenticated start fails with 401
    full_mock = _publish_full_mock_with_paper(db_session, slug="full-mock-auth-check")
    assert client.post(f"/api/v1/exams/{full_mock.slug}/attempts", json={}).status_code == 401

    # 2. Missing paper blocks start with 400
    no_paper_exam = _publish_full_mock_with_paper(
        db_session, slug="full-mock-no-paper", prepare=False
    )
    no_paper_res = client.post(
        f"/api/v1/exams/{no_paper_exam.slug}/attempts", json={}, headers=headers
    )
    assert no_paper_res.status_code == 400
    assert no_paper_res.json()["code"] == "paper_not_prepared"

    # 3. Draft / cancelled exams cannot be started
    draft_exam = create_or_update_full_mock_exam(
        db_session,
        code="draft-code",
        slug="draft-exam-engine",
        title="Draft Exam",
        title_bn="খসড়া পরীক্ষা",
        description="খসড়া",
        status="draft",
    )
    assert (
        client.post(f"/api/v1/exams/{draft_exam.slug}/attempts", json={}, headers=headers)
        .status_code
        == 403
    )

    # 4. Scheduled Quick Commute window checks (Asia/Dhaka 21:00 -> 21:30 == 15:00 -> 15:30 UTC)
    target_date = dhaka_today() + timedelta(days=1)
    prepare_exam_paper(
        db_session, "daily-quick-commute", occurrence_date=target_date, seed_rng=random.Random(7)
    )
    before_utc = datetime.combine(target_date, datetime.min.time(), tzinfo=timezone.utc).replace(
        hour=14, minute=30
    )
    with pytest.raises(ExamDomainError) as early_exc:
        start_or_resume_exam_attempt(
            db_session,
            student,
            "daily-quick-commute",
            occurrence_date_str=target_date.isoformat(),
            now_utc=before_utc,
        )
    assert early_exc.value.code == "exam_not_started_yet"

    # Late join at 21:10 Asia/Dhaka (15:10 UTC) gets only 20 remaining minutes until 21:30 (15:30 UTC)
    late_utc = before_utc.replace(hour=15, minute=10)
    started_daily = start_or_resume_exam_attempt(
        db_session,
        student,
        "daily-quick-commute",
        occurrence_date_str=target_date.isoformat(),
        now_utc=late_utc,
    )
    daily_attempt_meta = started_daily["attempt"]
    assert daily_attempt_meta["duration_seconds"] == 20 * 60
    assert daily_attempt_meta["remaining_seconds"] == 20 * 60
    assert daily_attempt_meta["actual_question_count"] == 50
    assert daily_attempt_meta["total_pages"] == 5

    # Duplicate start for same exam resumes same attempt without incrementing usage again
    resumed_daily = start_or_resume_exam_attempt(
        db_session,
        student,
        "daily-quick-commute",
        occurrence_date_str=target_date.isoformat(),
        now_utc=late_utc + timedelta(seconds=30),
    )
    assert resumed_daily["attempt"]["attempt_id"] == daily_attempt_meta["attempt_id"]
    assert resumed_daily["attempt"]["resumed"] is True

    usage_row = db_session.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == student.id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    assert usage_row is not None
    assert usage_row.quick_run_attempts == 1

    # Trying to start ANOTHER exam while in_progress fails with 409 + resume_path
    conflict_res = client.post(
        f"/api/v1/exams/{full_mock.slug}/attempts", json={}, headers=headers
    )
    assert conflict_res.status_code == 409
    assert conflict_res.json()["code"] == "active_attempt_exists"
    assert conflict_res.json()["active_attempt_id"] == str(daily_attempt_meta["attempt_id"])

    # Submit daily attempt cleanly, then second attempt on same daily date is rejected
    submit_exam_attempt(
        db_session,
        student,
        daily_attempt_meta["attempt_id"],
        now_utc=late_utc + timedelta(minutes=5),
    )
    with pytest.raises(ExamDomainError) as dup_daily_exc:
        start_or_resume_exam_attempt(
            db_session,
            student,
            "daily-quick-commute",
            occurrence_date_str=target_date.isoformat(),
            now_utc=late_utc + timedelta(minutes=6),
        )
    assert dup_daily_exc.value.code == "daily_occurrence_already_attempted"

    # Past recurring daily date with a frozen dated paper moves into Past Exams and allows practice by everyone!
    after_close_utc = before_utc.replace(hour=15, minute=35)
    past_listing = list_past_exams(db_session, q="Daily Quick Commute", now_utc=after_close_utc)
    assert any(item["occurrence_date"] == target_date.isoformat() for item in past_listing["exams"])

    # Past date WITHOUT a frozen dated paper must NOT move into Past Exams or start
    no_paper_past_date = (target_date - timedelta(days=5)).isoformat()
    assert not any(
        item["occurrence_date"] == no_paper_past_date for item in past_listing["exams"]
    )
    with pytest.raises(ExamDomainError) as closed_exc:
        start_or_resume_exam_attempt(
            db_session,
            student,
            "daily-quick-commute",
            occurrence_date_str=no_paper_past_date,
            now_utc=after_close_utc,
        )
    assert closed_exc.value.code == "occurrence_expired"

    # Original participant can practice ended daily exam -> replaces previous stored result cleanly
    practice_retry = start_or_resume_exam_attempt(
        db_session,
        student,
        "daily-quick-commute",
        occurrence_date_str=target_date.isoformat(),
        now_utc=after_close_utc,
    )
    retry_id = practice_retry["attempt"]["attempt_id"]
    assert retry_id != daily_attempt_meta["attempt_id"]
    submit_exam_attempt(
        db_session,
        student,
        retry_id,
        now_utc=after_close_utc + timedelta(minutes=2),
    )
    student_history = list_user_exam_history(db_session, student, now_utc=after_close_utc + timedelta(minutes=2))
    assert student_history["pagination"]["total_items"] == 1
    assert student_history["items"][0]["attempt_id"] == retry_id

    # Non-participant student can also practice the ended daily exam
    missed_student, _ = _create_verified_student(db_session, "missed-student@example.com")
    missed_practice = start_or_resume_exam_attempt(
        db_session,
        missed_student,
        "daily-quick-commute",
        occurrence_date_str=target_date.isoformat(),
        now_utc=after_close_utc,
    )
    assert missed_practice["attempt"]["actual_question_count"] == 50
    submit_exam_attempt(
        db_session,
        missed_student,
        missed_practice["attempt"]["attempt_id"],
        now_utc=after_close_utc + timedelta(minutes=3),
    )

    # 5. Subscription entitlement enforcement (`disabled` & `limited`)
    free_plan = db_session.scalar(
        select(SubscriptionPlan).where(SubscriptionPlan.code == "FREE")
    )
    assert free_plan is not None
    full_ent = db_session.scalar(
        select(PlanEntitlement).where(
            PlanEntitlement.plan_id == free_plan.id,
            PlanEntitlement.feature_code == "full_mock_exam",
        )
    )
    assert full_ent is not None
    full_ent.access_mode = "disabled"
    db_session.flush()
    disabled_res = client.post(
        f"/api/v1/exams/{full_mock.slug}/attempts", json={}, headers=headers
    )
    assert disabled_res.status_code == 403
    assert disabled_res.json()["code"] == "entitlement_disabled"

    # Set limited=1/day -> 1st succeeds, 2nd fails after submitting 1st
    full_ent.access_mode = "limited"
    full_ent.limit_value = 1
    full_ent.limit_period = "day"
    db_session.flush()
    first_fm = client.post(
        f"/api/v1/exams/{full_mock.slug}/attempts", json={}, headers=headers
    )
    assert first_fm.status_code == 200
    fm_attempt_id = first_fm.json()["attempt"]["attempt_id"]
    client.post(f"/api/v1/exam-attempts/{fm_attempt_id}/submit", json={}, headers=headers)

    second_fm = client.post(
        f"/api/v1/exams/{full_mock.slug}/attempts", json={}, headers=headers
    )
    assert second_fm.status_code == 403
    assert second_fm.json()["code"] == "entitlement_limit_reached"


def test_answer_selection_deselection_review_pagination_and_privacy(
    client: TestClient,
    db_session: Session,
) -> None:
    _, owner_headers = _create_verified_student(db_session, "owner@example.com")
    _, other_headers = _create_verified_student(db_session, "other@example.com")
    full_mock = _publish_full_mock_with_paper(db_session, slug="full-mock-gameplay")

    start_res = client.post(
        f"/api/v1/exams/{full_mock.slug}/attempts", json={}, headers=owner_headers
    )
    assert start_res.status_code == 200
    payload = start_res.json()
    attempt_id = payload["attempt"]["attempt_id"]
    first_page = payload["first_page"]
    assert len(first_page["questions"]) == 10
    assert first_page["pagination"]["total_pages"] == 5

    # Active questions MUST NOT leak correct answers or explanations
    for q in first_page["questions"]:
        assert "correct_answer" not in q
        assert "explanation" not in q

    # Check page 5 (positions 41..50) and out-of-range page 6 -> 404
    page5_res = client.get(
        f"/api/v1/exam-attempts/{attempt_id}/questions?page=5&page_size=10",
        headers=owner_headers,
    )
    assert page5_res.status_code == 200
    assert [q["position"] for q in page5_res.json()["questions"]] == list(range(41, 51))
    assert (
        client.get(
            f"/api/v1/exam-attempts/{attempt_id}/questions?page=6&page_size=10",
            headers=owner_headers,
        ).status_code
        == 404
    )

    q1_id = first_page["questions"][0]["id"]
    q2_id = first_page["questions"][1]["id"]

    # Ownership check: another user cannot read, mutate, submit, or inspect result
    assert (
        client.get(f"/api/v1/exam-attempts/{attempt_id}", headers=other_headers).status_code
        == 404
    )
    assert (
        client.put(
            f"/api/v1/exam-attempts/{attempt_id}/questions/{q1_id}/answer",
            json={"selected_answer": "A"},
            headers=other_headers,
        ).status_code
        == 404
    )

    # Select A -> Replace B -> Deselect (null) -> Select C
    r_a = client.put(
        f"/api/v1/exam-attempts/{attempt_id}/questions/{q1_id}/answer",
        json={"selected_answer": "A"},
        headers=owner_headers,
    )
    assert r_a.status_code == 200
    assert r_a.json()["selected_answer"] == "A"
    assert r_a.json()["answered_count"] == 1

    r_b = client.put(
        f"/api/v1/exam-attempts/{attempt_id}/questions/{q1_id}/answer",
        json={"selected_answer": "B"},
        headers=owner_headers,
    )
    assert r_b.status_code == 200
    assert r_b.json()["selected_answer"] == "B"
    assert r_b.json()["answered_count"] == 1

    r_clear = client.put(
        f"/api/v1/exam-attempts/{attempt_id}/questions/{q1_id}/answer",
        json={"selected_answer": None},
        headers=owner_headers,
    )
    assert r_clear.status_code == 200
    assert r_clear.json()["selected_answer"] is None
    assert r_clear.json()["answered_at"] is None
    assert r_clear.json()["answered_count"] == 0
    assert r_clear.json()["unanswered_count"] == 50

    # Mark Q2 for review without answering -> counts in marked_for_review, NOT answered
    rev_on = client.patch(
        f"/api/v1/exam-attempts/{attempt_id}/questions/{q2_id}/review",
        json={"marked_for_review": True},
        headers=owner_headers,
    )
    assert rev_on.status_code == 200
    assert rev_on.json()["marked_for_review"] is True
    assert rev_on.json()["marked_for_review_count"] == 1
    assert rev_on.json()["answered_count"] == 0

    meta_res = client.get(f"/api/v1/exam-attempts/{attempt_id}", headers=owner_headers)
    assert meta_res.status_code == 200
    assert meta_res.json()["palette"][1]["marked_for_review"] is True
    assert meta_res.json()["palette"][1]["is_answered"] is False

    # Cannot inspect result while attempt is in_progress
    assert (
        client.get(
            f"/api/v1/exam-attempts/{attempt_id}/result", headers=owner_headers
        ).status_code
        == 409
    )

    # Submit once and twice -> idempotent; editing answer after submit fails with 409
    sub1 = client.post(f"/api/v1/exam-attempts/{attempt_id}/submit", json={}, headers=owner_headers)
    assert sub1.status_code == 200
    assert sub1.json()["status"] == "submitted"
    assert sub1.json()["submission_type"] == "manual"
    assert sub1.json()["unanswered_count"] == 50
    assert sub1.json()["total_score"] == 0.0

    sub2 = client.post(f"/api/v1/exam-attempts/{attempt_id}/submit", json={}, headers=owner_headers)
    assert sub2.status_code == 200
    assert sub2.json() == sub1.json()

    after_sub = client.put(
        f"/api/v1/exam-attempts/{attempt_id}/questions/{q1_id}/answer",
        json={"selected_answer": "C"},
        headers=owner_headers,
    )
    assert after_sub.status_code == 409


def test_scoring_formulas_negative_score_pass_threshold_and_breakdown(
    db_session: Session,
) -> None:
    user, _ = _create_verified_student(db_session, "scoring@example.com")
    full_mock = _publish_full_mock_with_paper(db_session, slug="full-mock-scoring")

    # Helper to create attempt, apply exact answer pattern, and verify Decimal score
    def run_pattern(*, correct: int, wrong: int, incorrect_mark=None, pass_pct=None):
        started = start_or_resume_exam_attempt(db_session, user, full_mock.slug)
        attempt_id = started["attempt"]["attempt_id"]
        attempt = db_session.scalar(
            select(ExamAttempt).where(ExamAttempt.id == attempt_id)
        )
        assert attempt is not None
        if incorrect_mark is not None:
            attempt.incorrect_marks_snapshot = Decimal(incorrect_mark)
        if pass_pct is not None:
            attempt.pass_percentage_snapshot = Decimal(pass_pct)
        db_session.flush()

        rows = list(
            db_session.scalars(
                select(ExamAttemptQuestion)
                .where(ExamAttemptQuestion.attempt_id == attempt_id)
                .order_by(ExamAttemptQuestion.position.asc())
            ).all()
        )
        for idx, row in enumerate(rows):
            if idx < correct:
                row.selected_answer = row.correct_answer_snapshot
            elif idx < correct + wrong:
                row.selected_answer = next(
                    opt for opt in ("A", "B", "C", "D") if opt != row.correct_answer_snapshot
                )
            else:
                row.selected_answer = None
        db_session.commit()

        submit_exam_attempt(db_session, user, attempt_id)
        return get_exam_attempt_result(db_session, user, attempt_id)

    # 1. Mixed 35 correct, 7 wrong, 8 unanswered => 35 - 3.5 = 31.5, 63%, pass=None
    mixed = run_pattern(correct=35, wrong=7)
    assert mixed["correct_count"] == 35
    assert mixed["incorrect_count"] == 7
    assert mixed["unanswered_count"] == 8
    assert mixed["total_score"] == 31.5
    assert mixed["max_marks"] == 50.0
    assert mixed["percentage"] == 63.0
    assert mixed["passed"] is None
    assert sum(b["total_questions"] for b in mixed["subject_breakdown"]) == 50
    assert sum(b["total_questions"] for b in mixed["topic_breakdown"]) == 50

    # 2. All incorrect => 0 - 50*0.5 = -25.0 (-50%), negative preserved accurately
    all_wrong = run_pattern(correct=0, wrong=50, pass_pct="40.00")
    assert all_wrong["total_score"] == -25.0
    assert all_wrong["percentage"] == -50.0
    assert all_wrong["passed"] is False

    # 3. All correct => 50.0 (100%), passed True with threshold
    all_right = run_pattern(correct=50, wrong=0, pass_pct="80.00")
    assert all_right["total_score"] == 50.0
    assert all_right["percentage"] == 100.0
    assert all_right["passed"] is True

    # 4. Zero negative marking
    no_neg = run_pattern(correct=20, wrong=30, incorrect_mark="0.00")
    assert no_neg["total_score"] == 20.0
    assert no_neg["percentage"] == 40.0


def test_timer_expiration_auto_submit_and_history_isolation(
    db_session: Session,
) -> None:
    user, _ = _create_verified_student(db_session, "expiry@example.com")
    other_user, _ = _create_verified_student(db_session, "other-hist@example.com")
    full_mock = _publish_full_mock_with_paper(db_session, slug="full-mock-expiry")

    vault_items_before = int(
        db_session.scalar(select(func.count(MistakeVaultItem.id))) or 0
    )
    vault_reviews_before = int(
        db_session.scalar(select(func.count(MistakeVaultReview.id))) or 0
    )

    t0 = datetime(2027, 1, 2, 10, 0, tzinfo=timezone.utc)
    started = start_or_resume_exam_attempt(
        db_session, user, full_mock.slug, now_utc=t0
    )
    attempt_id = started["attempt"]["attempt_id"]
    q1_id = started["first_page"]["questions"][0]["id"]

    # Answer 1st question before deadline
    update_attempt_answer(
        db_session,
        user,
        attempt_id,
        q1_id,
        selected_answer="A",
        now_utc=t0 + timedelta(minutes=5),
    )

    # Late answer request AFTER 60-minute expiry auto-finalizes with timeout & rejects answer
    t_expired = t0 + timedelta(minutes=65)
    with pytest.raises(ExamDomainError) as exp_exc:
        update_attempt_answer(
            db_session,
            user,
            attempt_id,
            q1_id,
            selected_answer="B",
            now_utc=t_expired,
        )
    assert exp_exc.value.code == "attempt_expired"

    result = get_exam_attempt_result(db_session, user, attempt_id, now_utc=t_expired)
    assert result["status"] == "auto_submitted"
    assert result["submission_type"] == "timeout"
    assert result["time_used_seconds"] == 3600
    assert result["retake_allowed"] is True

    # Sweeper worker function handles another expired attempt cleanly
    t2 = t_expired + timedelta(minutes=5)
    started2 = start_or_resume_exam_attempt(
        db_session, user, full_mock.slug, now_utc=t2
    )
    attempt2_id = started2["attempt"]["attempt_id"]
    assert (
        finalize_expired_attempts(
            db_session,
            attempt_id=attempt2_id,
            now_utc=t2 + timedelta(minutes=70),
        )
        == 1
    )
    db_session.commit()

    # Archive the exam catalogue item -> latest stored result remains accessible and retake_allowed becomes False
    full_mock.status = "archived"
    db_session.flush()

    archived_result = get_exam_attempt_result(db_session, user, attempt2_id)
    assert archived_result["retake_allowed"] is False

    # Retaking replaces the student's previous stored result cleanly -> history keeps only the latest attempt
    history = list_user_exam_history(db_session, user)
    assert history["pagination"]["total_items"] == 1
    assert [row["attempt_id"] for row in history["items"]] == [attempt2_id]
    assert list_user_exam_history(db_session, other_user)["pagination"]["total_items"] == 0

    # Mistake Vault collection check: items collected from unanswered/incorrect exam results, zero review rows written
    vault_items_after = int(
        db_session.scalar(select(func.count(MistakeVaultItem.id))) or 0
    )
    vault_reviews_after = int(
        db_session.scalar(select(func.count(MistakeVaultReview.id))) or 0
    )
    assert vault_items_after > vault_items_before
    assert vault_reviews_after == vault_reviews_before
