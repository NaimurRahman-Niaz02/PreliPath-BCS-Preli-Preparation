"""Integration tests for schema, relationships, constraints, seeds, and CSV import."""

from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.db.database import get_engine
from app.models.administration import AdminAuditLog, PlatformSetting
from app.models.authentication import (
    AuthAccount,
    AuthRateLimitEvent,
    AuthSession,
    PasswordResetToken,
)
from app.models.examination import ExamAttempt, ExamAttemptQuestion, ExamMode
from app.models.learning import AIInteraction, MistakeVaultItem, MistakeVaultReview
from app.models.practice import PracticeSession, PracticeSessionQuestion
from app.models.question_bank import Question, QuestionImportBatch, Subject, Topic
from app.models.subscription import (
    PaymentTransaction,
    PlanEntitlement,
    Subscription,
    SubscriptionPlan,
    UserDailyUsage,
)
from app.models.user import User
from app.seed.import_questions import DEFAULT_CSV_PATH, SOURCE_KEY, import_questions_from_csv

EXPECTED_TABLES: frozenset[str] = frozenset(
    {
        "users",
        "auth_accounts",
        "auth_rate_limit_events",
        "auth_sessions",
        "password_reset_tokens",
        "subjects",
        "topics",
        "questions",
        "question_import_batches",
        "exam_modes",
        "exams",
        "exam_questions",
        "exam_attempts",
        "exam_attempt_questions",
        "practice_sessions",
        "practice_session_questions",
        "subscription_plans",
        "plan_entitlements",
        "subscriptions",
        "payment_transactions",
        "user_daily_usage",
        "mistake_vault_items",
        "mistake_vault_reviews",
        "study_plans",
        "study_plan_tasks",
        "ai_interactions",
        "platform_settings",
        "admin_audit_logs",
    }
)


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Provide an isolated transactional PostgreSQL session that rolls back after each test."""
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


@pytest.mark.integration
def test_schema_tables_constraints_and_indexes_exist() -> None:
    """Phase 10A: Verify all 23 application tables, alembic_version, FKs, and indexes exist."""
    inspector = inspect(get_engine())
    tables = set(inspector.get_table_names())

    assert "alembic_version" in tables
    assert EXPECTED_TABLES.issubset(tables)

    user_indexes = {idx["name"] for idx in inspector.get_indexes("users")}
    assert "ix_users_email" in user_indexes
    assert "uq_users_email_lower" in user_indexes

    question_fks = {
        tuple(fk["constrained_columns"]) for fk in inspector.get_foreign_keys("questions")
    }
    assert ("topic_id",) in question_fks
    assert ("import_batch_id",) in question_fks

    question_checks = {
        ck["name"] for ck in inspector.get_check_constraints("questions")
    }
    assert "ck_questions_correct_option" in question_checks

    question_indexes = {idx["name"] for idx in inspector.get_indexes("questions")}
    assert "ix_questions_content_hash" in question_indexes
    assert "ix_questions_exam_name_exam_year" in question_indexes
    assert "ix_questions_is_active_difficulty" in question_indexes
    assert "ix_questions_subject_id_active_number" in question_indexes

    question_uqs = {
        tuple(uq["column_names"])
        for uq in inspector.get_unique_constraints("questions")
    }
    assert ("subject_id", "question_number") in question_uqs

    attempt_uqs = {
        tuple(uq["column_names"])
        for uq in inspector.get_unique_constraints("exam_attempt_questions")
    }
    assert ("attempt_id", "position") in attempt_uqs
    assert ("attempt_id", "question_id") in attempt_uqs


@pytest.mark.integration
def test_model_relationships_end_to_end(db_session: Session) -> None:
    """Phase 10B: Verify ORM relationships across all core domains inside a rolled-back txn."""
    now = datetime.now(timezone.utc)

    user = User(
        full_name="Test Candidate",
        email="Candidate@Example.COM",
        role="student",
    )
    db_session.add(user)
    db_session.flush()
    assert user.email == "candidate@example.com"

    auth_account = AuthAccount(
        user_id=user.id,
        provider="google",
        provider_user_id="google-uid-test-1",
        provider_email="candidate@example.com",
    )
    auth_session = AuthSession(
        user_id=user.id,
        refresh_token_hash="hashed-refresh-token",
        expires_at=now + timedelta(days=7),
    )
    reset_token = PasswordResetToken(
        user_id=user.id,
        token_hash="hashed-reset-token",
        expires_at=now + timedelta(hours=1),
    )
    db_session.add_all([auth_account, auth_session, reset_token])

    subject = db_session.scalar(select(Subject).limit(1))
    topic = db_session.scalar(select(Topic).where(Topic.subject_id == subject.id).limit(1))
    question = db_session.scalar(select(Question).where(Question.topic_id == topic.id).limit(1))
    exam_mode = db_session.scalar(select(ExamMode).where(ExamMode.code == "quick_commute"))
    pro_plan = db_session.scalar(select(SubscriptionPlan).where(SubscriptionPlan.code == "PRO"))

    assert subject is not None and topic is not None and question is not None
    assert exam_mode is not None and pro_plan is not None
    assert len(subject.topics) >= 1
    assert len(topic.questions) >= 1
    assert len(pro_plan.entitlements) == 9

    attempt = ExamAttempt(
        user_id=user.id,
        exam_mode_id=exam_mode.id,
        mode_code_snapshot=exam_mode.code,
        mode_name_snapshot=exam_mode.name,
        status="in_progress",
        target_question_count=50,
        actual_question_count=1,
        duration_seconds=exam_mode.duration_seconds,
        started_at=now,
        expires_at=now + timedelta(seconds=exam_mode.duration_seconds),
        correct_marks_snapshot=Decimal("1.00"),
        incorrect_marks_snapshot=Decimal("-0.50"),
        unanswered_marks_snapshot=Decimal("0.00"),
        max_marks=Decimal("1.00"),
    )
    db_session.add(attempt)
    db_session.flush()

    attempt_q = ExamAttemptQuestion(
        attempt_id=attempt.id,
        question_id=question.id,
        subject_id=subject.id,
        topic_id=topic.id,
        subject_name_snapshot=subject.name,
        topic_name_snapshot=topic.name,
        position=1,
        question_text_snapshot=question.question_text,
        option_a_snapshot=question.option_a,
        option_b_snapshot=question.option_b,
        option_c_snapshot=question.option_c,
        option_d_snapshot=question.option_d,
        correct_answer_snapshot=question.correct_option,
        explanation_snapshot=question.explanation,
    )
    db_session.add(attempt_q)

    vault_item = MistakeVaultItem(
        user_id=user.id,
        question_id=question.id,
        wrong_count=1,
    )
    db_session.add(vault_item)
    db_session.flush()

    review = MistakeVaultReview(
        vault_item_id=vault_item.id,
        selected_answer=question.correct_option,
        result_status="correct",
    )
    db_session.add(review)
    db_session.flush()

    assert len(user.auth_sessions) == 1
    assert len(user.exam_attempts) == 1
    assert len(attempt.questions) == 1
    assert len(vault_item.reviews) == 1


@pytest.mark.integration
def test_database_constraints_enforced(db_session: Session) -> None:
    """Phase 10C: Verify PostgreSQL unique, check, and partial unique constraints."""
    now = datetime.now(timezone.utc)

    user1 = User(full_name="User One", email="duplicate@example.com")
    db_session.add(user1)
    db_session.flush()

    # 1. Duplicate case-insensitive email rejected via raw SQL bypass of @validates
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.execute(
                text(
                    "INSERT INTO users (full_name, email) VALUES ('Dup', 'DUPLICATE@Example.com')"
                )
            )

    # 2. Duplicate source question ID rejected
    topic = db_session.scalar(select(Topic).limit(1))
    assert topic is not None
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                Question(
                    subject_id=topic.subject_id,
                    topic_id=topic.id,
                    question_number=998,
                    source_key=SOURCE_KEY,
                    source_external_id="1",
                    question_text="Duplicate question",
                    option_a="A",
                    option_b="B",
                    option_c="C",
                    option_d="D",
                    correct_option="A",
                )
            )
            db_session.flush()

    # 3. Invalid correct option rejected
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                Question(
                    subject_id=topic.subject_id,
                    topic_id=topic.id,
                    question_number=999,
                    question_text="Invalid option question",
                    option_a="A",
                    option_b="B",
                    option_c="C",
                    option_d="D",
                    correct_option="E",
                )
            )
            db_session.flush()

    # 4. Duplicate question position within an exam attempt rejected
    exam_mode = db_session.scalar(select(ExamMode).limit(1))
    questions = db_session.scalars(select(Question).limit(2)).all()
    assert exam_mode is not None and len(questions) == 2

    attempt = ExamAttempt(
        user_id=user1.id,
        exam_mode_id=exam_mode.id,
        mode_code_snapshot=exam_mode.code,
        mode_name_snapshot=exam_mode.name,
        status="in_progress",
        target_question_count=50,
        actual_question_count=2,
        duration_seconds=1800,
        started_at=now,
        expires_at=now + timedelta(minutes=30),
        correct_marks_snapshot=Decimal("1.00"),
        incorrect_marks_snapshot=Decimal("-0.50"),
        unanswered_marks_snapshot=Decimal("0.00"),
        max_marks=Decimal("2.00"),
    )
    db_session.add(attempt)
    db_session.flush()

    db_session.add(
        ExamAttemptQuestion(
            attempt_id=attempt.id,
            question_id=questions[0].id,
            subject_name_snapshot="S",
            topic_name_snapshot="T",
            position=1,
            question_text_snapshot="Q1",
            option_a_snapshot="A",
            option_b_snapshot="B",
            option_c_snapshot="C",
            option_d_snapshot="D",
            correct_answer_snapshot="A",
        )
    )
    db_session.flush()

    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                ExamAttemptQuestion(
                    attempt_id=attempt.id,
                    question_id=questions[1].id,
                    subject_name_snapshot="S",
                    topic_name_snapshot="T",
                    position=1,
                    question_text_snapshot="Q2",
                    option_a_snapshot="A",
                    option_b_snapshot="B",
                    option_c_snapshot="C",
                    option_d_snapshot="D",
                    correct_answer_snapshot="B",
                )
            )
            db_session.flush()

    # 5. Duplicate Mistake Vault item for same user/question rejected
    db_session.add(MistakeVaultItem(user_id=user1.id, question_id=questions[0].id))
    db_session.flush()

    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                MistakeVaultItem(user_id=user1.id, question_id=questions[0].id)
            )
            db_session.flush()

    # 6. Negative daily usage counter rejected
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                UserDailyUsage(
                    user_id=user1.id,
                    practice_questions_used=-1,
                )
            )
            db_session.flush()

    # 7. Second active exam attempt for same user rejected
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                ExamAttempt(
                    user_id=user1.id,
                    exam_mode_id=exam_mode.id,
                    mode_code_snapshot=exam_mode.code,
                    mode_name_snapshot=exam_mode.name,
                    status="in_progress",
                    target_question_count=50,
                    actual_question_count=1,
                    duration_seconds=1800,
                    started_at=now,
                    expires_at=now + timedelta(minutes=30),
                    correct_marks_snapshot=Decimal("1.00"),
                    incorrect_marks_snapshot=Decimal("-0.50"),
                    unanswered_marks_snapshot=Decimal("0.00"),
                    max_marks=Decimal("1.00"),
                )
            )
            db_session.flush()

    # 8. Invalid subscription billing cycle and payment_transactions state rejected
    pro_plan = db_session.scalar(
        select(SubscriptionPlan).where(SubscriptionPlan.code == "PRO")
    )
    assert pro_plan is not None
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                Subscription(
                    user_id=user1.id,
                    plan_id=pro_plan.id,
                    status="active",
                    plan_code_snapshot="PRO",
                    plan_name_snapshot="Pro",
                    billing_cycle="weekly",
                    amount_paid=Decimal("199.00"),
                    currency="BDT",
                    starts_at=now,
                    expires_at=now + timedelta(days=30),
                )
            )
            db_session.flush()

    # Pending checkout transaction without subscription_id is valid; invalid status is rejected
    pending_tx = PaymentTransaction(
        user_id=user1.id,
        subscription_id=None,
        transaction_reference="TEST-SCHEMA-SIM-1",
        plan_code="PRO",
        billing_cycle="monthly",
        payment_method="simulation",
        amount=Decimal("199.00"),
        currency="BDT",
        status="expired",
        checkout_expires_at=now + timedelta(minutes=30),
    )
    db_session.add(pending_tx)
    db_session.flush()

    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                PaymentTransaction(
                    user_id=user1.id,
                    subscription_id=None,
                    transaction_reference="TEST-SCHEMA-SIM-BAD",
                    plan_code="PRO",
                    billing_cycle="quarterly",
                    payment_method="simulation",
                    amount=Decimal("199.00"),
                    currency="BDT",
                    status="pending",
                )
            )
            db_session.flush()


@pytest.mark.integration
def test_seed_and_csv_import_verified_and_idempotent(db_session: Session) -> None:
    """Phase 10D: Verify seeded data, 50 CSV questions, 10 subjects, 31 topics, and idempotency."""
    subjects = db_session.scalars(select(Subject)).all()
    topics = db_session.scalars(select(Topic)).all()
    questions = db_session.scalars(
        select(Question).where(Question.source_key == SOURCE_KEY)
    ).all()
    exam_modes = db_session.scalars(select(ExamMode)).all()
    plans = db_session.scalars(select(SubscriptionPlan)).all()
    settings_rows = db_session.scalars(select(PlatformSetting)).all()

    assert len(subjects) == 10
    assert len(topics) == 31
    assert len(questions) == 50
    assert {mode.code for mode in exam_modes} == {"quick_commute", "full_mock"}
    assert {plan.code for plan in plans} == {"FREE", "PRO"}
    assert len(settings_rows) >= 3

    external_ids = {q.source_external_id for q in questions}
    assert external_ids == {str(i) for i in range(1, 51)}

    for q in questions:
        assert q.question_text
        assert q.option_a and q.option_b and q.option_c and q.option_d
        assert q.correct_option in {"A", "B", "C", "D"}

    # Verify Bangla text preservation from question id=1
    q1 = db_session.scalar(
        select(Question).where(
            Question.source_key == SOURCE_KEY, Question.source_external_id == "1"
        )
    )
    assert q1 is not None
    assert "গীতাঞ্জলি" in q1.question_text
    assert "রবীন্দ্রনাথ ঠাকুর" in q1.option_c

    # Verify idempotent re-import inside rolled-back transaction
    reimport_summary = import_questions_from_csv(db_session, csv_path=DEFAULT_CSV_PATH)
    assert reimport_summary.total_rows == 50
    assert reimport_summary.inserted_rows == 0
    assert reimport_summary.skipped_rows == 50
    assert reimport_summary.failed_rows == 0

    questions_after = db_session.scalars(
        select(Question).where(Question.source_key == SOURCE_KEY)
    ).all()
    assert len(questions_after) == 50
