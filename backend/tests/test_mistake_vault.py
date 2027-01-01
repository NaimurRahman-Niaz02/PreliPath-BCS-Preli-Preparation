"""Comprehensive tests for Mistake Vault collection, mastery, security, and entitlements."""

from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import random
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limiter
from app.core.security import create_access_token, hash_password
from app.db.base import dhaka_today
from app.db.database import get_engine, get_session_factory
from app.db.dependencies import get_db
from app.main import app
from app.models.administration import PlatformSetting
from app.models.authentication import AuthSession
from app.models.examination import ExamAttempt, ExamAttemptQuestion
from app.models.learning import MistakeVaultItem, MistakeVaultReview
from app.models.question_bank import Question, Subject, Topic
from app.models.subscription import PlanEntitlement, SubscriptionPlan, UserDailyUsage
from app.models.user import User
from app.services.exams import (
    create_or_update_full_mock_exam,
    finalize_expired_attempts,
    prepare_exam_paper,
    start_or_resume_exam_attempt,
    submit_exam_attempt,
)
from app.services.learning.mistake_vault_service import (
    MASTERY_THRESHOLD_SETTING_KEY,
    get_mastery_threshold,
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


def _create_user(db_session: Session, email: str) -> tuple[User, dict[str, str]]:
    user = User(
        full_name="Mistake Student",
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


def _prepare_test_exam(db_session: Session, slug: str, count: int = 5):
    exam = create_or_update_full_mock_exam(
        db_session,
        code=f"code-{slug}",
        slug=slug,
        title=f"Vault Test Exam {slug}",
        title_bn=f"ভুলের খাতা পরীক্ষা {slug}",
        description="বিবরণ",
        status="published",
    )
    exam.question_count_override = count
    exam.duration_seconds_override = 600
    db_session.flush()
    prepare_exam_paper(db_session, slug, seed_rng=random.Random(10))
    db_session.flush()
    return exam


def test_exam_finalization_collects_mistakes_upserts_and_reopens_items(
    db_session: Session,
) -> None:
    user, _ = _create_user(db_session, "collect@example.com")
    exam1 = _prepare_test_exam(db_session, "mv-collect-1", count=5)

    # Cancelled & in-progress attempts must NOT generate vault items
    started_in_prog = start_or_resume_exam_attempt(db_session, user, exam1.slug)
    in_prog_id = started_in_prog["attempt"]["attempt_id"]
    assert (
        db_session.scalar(
            select(func.count(MistakeVaultItem.id)).where(
                MistakeVaultItem.user_id == user.id
            )
        )
        == 0
    )

    rows = list(
        db_session.scalars(
            select(ExamAttemptQuestion)
            .where(ExamAttemptQuestion.attempt_id == in_prog_id)
            .order_by(ExamAttemptQuestion.position.asc())
        ).all()
    )
    # Q1 correct, Q2 incorrect, Q3 unanswered, Q4 incorrect, Q5 correct
    rows[0].selected_answer = rows[0].correct_answer_snapshot
    rows[1].selected_answer = next(
        opt for opt in ("A", "B", "C", "D") if opt != rows[1].correct_answer_snapshot
    )
    rows[2].selected_answer = None
    rows[3].selected_answer = next(
        opt for opt in ("A", "B", "C", "D") if opt != rows[3].correct_answer_snapshot
    )
    rows[4].selected_answer = rows[4].correct_answer_snapshot
    db_session.commit()

    submit_exam_attempt(db_session, user, in_prog_id)
    # Repeated submit must NOT double increment counters
    submit_exam_attempt(db_session, user, in_prog_id)

    items = list(
        db_session.scalars(
            select(MistakeVaultItem).where(MistakeVaultItem.user_id == user.id)
        ).all()
    )
    by_qid = {item.question_id: item for item in items}
    assert len(items) == 3
    assert rows[0].question_id not in by_qid
    assert rows[4].question_id not in by_qid

    q2_item = by_qid[rows[1].question_id]
    q3_item = by_qid[rows[2].question_id]
    q4_item = by_qid[rows[3].question_id]
    assert q2_item.status == "active"
    assert q2_item.wrong_count == 1
    assert q2_item.skipped_count == 0
    assert q3_item.wrong_count == 0
    assert q3_item.skipped_count == 1

    original_first_added = q2_item.first_added_at

    # Mark Q2 mastered and Q4 archived, then fail both again in a 2nd auto-submitted exam
    q2_item.status = "mastered"
    q2_item.consecutive_correct = 2
    q2_item.mastered_at = datetime.now(timezone.utc)
    q4_item.status = "archived"
    db_session.flush()

    t2 = datetime(2027, 1, 2, 10, 0, tzinfo=timezone.utc)
    started2 = start_or_resume_exam_attempt(db_session, user, exam1.slug, now_utc=t2)
    att2_id = started2["attempt"]["attempt_id"]
    rows2 = list(
        db_session.scalars(
            select(ExamAttemptQuestion)
            .where(ExamAttemptQuestion.attempt_id == att2_id)
            .order_by(ExamAttemptQuestion.position.asc())
        ).all()
    )
    for row in rows2:
        if row.question_id == q2_item.question_id:
            row.selected_answer = next(
                o for o in ("A", "B", "C", "D") if o != row.correct_answer_snapshot
            )
        elif row.question_id == q4_item.question_id:
            row.selected_answer = None
        else:
            row.selected_answer = row.correct_answer_snapshot
    db_session.commit()

    # Auto-finalize by expiration
    assert finalize_expired_attempts(
        db_session, attempt_id=att2_id, now_utc=t2 + timedelta(minutes=20)
    ) == 1
    db_session.commit()

    db_session.expire_all()
    q2_refreshed = db_session.scalar(
        select(MistakeVaultItem).where(MistakeVaultItem.id == q2_item.id)
    )
    q4_refreshed = db_session.scalar(
        select(MistakeVaultItem).where(MistakeVaultItem.id == q4_item.id)
    )
    assert q2_refreshed is not None and q4_refreshed is not None
    assert q2_refreshed.status == "active"
    assert q2_refreshed.mastered_at is None
    assert q2_refreshed.consecutive_correct == 0
    assert q2_refreshed.wrong_count == 2
    assert q2_refreshed.first_added_at == original_first_added
    assert q4_refreshed.status == "active"
    assert q4_refreshed.skipped_count == 1
    assert q4_refreshed.wrong_count == 1

    # Collecting from exams must NEVER create MistakeVaultReview records
    assert (
        db_session.scalar(
            select(func.count(MistakeVaultReview.id)).where(
                MistakeVaultReview.vault_item_id == q2_item.id
            )
        )
        == 0
    )


def test_mastery_threshold_retries_archive_restore_and_inactive_question(
    client: TestClient,
    db_session: Session,
) -> None:
    user, headers = _create_user(db_session, "mastery@example.com")
    exam = _prepare_test_exam(db_session, "mv-mastery", count=5)

    started = start_or_resume_exam_attempt(db_session, user, exam.slug)
    attempt_id = started["attempt"]["attempt_id"]
    submit_exam_attempt(db_session, user, attempt_id)  # All 5 skipped -> 5 vault items

    # Configure threshold = 3 via PlatformSetting to verify dynamic setting is respected
    setting = db_session.scalar(
        select(PlatformSetting).where(
            PlatformSetting.setting_key == MASTERY_THRESHOLD_SETTING_KEY
        )
    )
    assert setting is not None
    setting.setting_value = {"value": 3}
    db_session.flush()
    assert get_mastery_threshold(db_session) == 3

    list_res = client.get("/api/v1/mistake-vault/items?status=active", headers=headers)
    assert list_res.status_code == 200
    items = list_res.json()["items"]
    assert len(items) == 5
    item_id = items[0]["id"]
    question_id = items[0]["question_id"]

    # Detail must NOT expose correct_answer prematurely
    detail_res = client.get(f"/api/v1/mistake-vault/items/{item_id}", headers=headers)
    assert detail_res.status_code == 200
    assert "correct_answer" not in detail_res.json()["item"]["question"]

    question_obj = db_session.scalar(select(Question).where(Question.id == question_id))
    assert question_obj is not None
    correct_opt = question_obj.correct_option
    wrong_opt = next(o for o in ("A", "B", "C", "D") if o != correct_opt)

    # 1st correct -> consecutive 1 / 3, stays active
    r1 = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": correct_opt, "idempotency_key": "k1"},
        headers=headers,
    )
    assert r1.status_code == 200
    assert r1.json()["result_status"] == "correct"
    assert r1.json()["consecutive_correct"] == 1
    assert r1.json()["mastery_threshold"] == 3
    assert r1.json()["status"] == "active"

    # Replaying same idempotency_key does NOT advance consecutive_correct or create 2nd review
    r1_dup = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": correct_opt, "idempotency_key": "k1"},
        headers=headers,
    )
    assert r1_dup.status_code == 200
    assert r1_dup.json()["review_id"] == r1.json()["review_id"]
    assert r1_dup.json()["consecutive_correct"] == 1

    # Wrong retry resets consecutive_correct -> 0 and increments wrong_count
    r_wrong = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": wrong_opt, "idempotency_key": "k2"},
        headers=headers,
    )
    assert r_wrong.status_code == 200
    assert r_wrong.json()["result_status"] == "incorrect"
    assert r_wrong.json()["consecutive_correct"] == 0
    assert r_wrong.json()["wrong_count"] == 1
    assert r_wrong.json()["status"] == "active"

    # Skip retry (null) increments skipped_count & resets consecutive_correct
    r_skip = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": None, "idempotency_key": "k3"},
        headers=headers,
    )
    assert r_skip.status_code == 200
    assert r_skip.json()["result_status"] == "unanswered"
    assert r_skip.json()["skipped_count"] == 2
    assert r_skip.json()["consecutive_correct"] == 0

    # 3 consecutive correct retries reach mastery threshold
    for idx in range(1, 4):
        resp = client.post(
            f"/api/v1/mistake-vault/items/{item_id}/reviews",
            json={"selected_answer": correct_opt, "idempotency_key": f"streak-{idx}"},
            headers=headers,
        )
        assert resp.status_code == 200
        if idx < 3:
            assert resp.json()["status"] == "active"
        else:
            assert resp.json()["status"] == "mastered"
            assert resp.json()["mastered_at"] is not None

    # Wrong retry on mastered item returns it cleanly to active
    r_reopen = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": wrong_opt},
        headers=headers,
    )
    assert r_reopen.status_code == 200
    assert r_reopen.json()["status"] == "active"
    assert r_reopen.json()["mastered_at"] is None
    assert r_reopen.json()["consecutive_correct"] == 0

    # Archive preserves review history, restore returns to active
    arch = client.patch(
        f"/api/v1/mistake-vault/items/{item_id}/status",
        json={"status": "archived"},
        headers=headers,
    )
    assert arch.status_code == 200
    assert arch.json()["item"]["status"] == "archived"

    hist = client.get(
        f"/api/v1/mistake-vault/items/{item_id}/reviews", headers=headers
    )
    assert hist.status_code == 200
    assert len(hist.json()["reviews"]) == 7
    # Newest first check
    timestamps = [r["reviewed_at"] for r in hist.json()["reviews"]]
    assert timestamps == sorted(timestamps, reverse=True)

    restored = client.patch(
        f"/api/v1/mistake-vault/items/{item_id}/status",
        json={"status": "active"},
        headers=headers,
    )
    assert restored.status_code == 200
    assert restored.json()["item"]["status"] == "active"

    # Deactivated question blocks retry with 400 while preserving item & history
    question_obj.is_active = False
    db_session.flush()
    inactive_retry = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": correct_opt},
        headers=headers,
    )
    assert inactive_retry.status_code == 400
    assert inactive_retry.json()["code"] == "question_inactive"
    assert (
        client.get(f"/api/v1/mistake-vault/items/{item_id}", headers=headers)
        .json()["item"]["question_is_active"]
        is False
    )


def test_mistake_vault_security_filters_search_and_entitlements(
    client: TestClient,
    db_session: Session,
) -> None:
    user_a, headers_a = _create_user(db_session, "vault-a@example.com")
    _, headers_b = _create_user(db_session, "vault-b@example.com")
    exam = _prepare_test_exam(db_session, "mv-sec", count=5)

    started = start_or_resume_exam_attempt(db_session, user_a, exam.slug)
    submit_exam_attempt(db_session, user_a, started["attempt"]["attempt_id"])

    # Unauthenticated blocked (401)
    assert client.get("/api/v1/mistake-vault/overview").status_code == 401
    assert client.get("/api/v1/mistake-vault/items").status_code == 401

    items_a = client.get("/api/v1/mistake-vault/items", headers=headers_a).json()["items"]
    target_item = items_a[0]
    item_id = target_item["id"]
    subj_id = target_item["question"]["subject_id"]
    topic_id = target_item["question"]["topic_id"]
    snippet = target_item["question"]["question_text"][:10]

    # User B cannot access User A's item, retry, status, or history
    assert (
        client.get(f"/api/v1/mistake-vault/items/{item_id}", headers=headers_b).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/mistake-vault/items/{item_id}/reviews",
            json={"selected_answer": "A"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/mistake-vault/items/{item_id}/status",
            json={"status": "archived"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/mistake-vault/items/{item_id}/reviews", headers=headers_b
        ).status_code
        == 404
    )

    # Search, subject/topic filtering, sorting, and pagination
    filtered = client.get(
        f"/api/v1/mistake-vault/items?subject_id={subj_id}&topic_id={topic_id}&sort=most_wrong&page=1&page_size=2",
        headers=headers_a,
    )
    assert filtered.status_code == 200
    assert len(filtered.json()["items"]) >= 1

    searched = client.get(
        f"/api/v1/mistake-vault/items?q={snippet}",
        headers=headers_a,
    )
    assert searched.status_code == 200
    assert any(it["id"] == item_id for it in searched.json()["items"])

    # Entitlement enforcement on mistake_vault_retry: disabled & limited
    free_plan = db_session.scalar(
        select(SubscriptionPlan).where(SubscriptionPlan.code == "FREE")
    )
    assert free_plan is not None
    ent = db_session.scalar(
        select(PlanEntitlement).where(
            PlanEntitlement.plan_id == free_plan.id,
            PlanEntitlement.feature_code == "mistake_vault_retry",
        )
    )
    assert ent is not None
    ent.access_mode = "disabled"
    db_session.flush()

    disabled_res = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": "A"},
        headers=headers_a,
    )
    assert disabled_res.status_code == 403
    assert disabled_res.json()["code"] == "entitlement_disabled"

    # Limited = 1/day + idempotency key does NOT increment twice
    ent.access_mode = "limited"
    ent.limit_value = 1
    ent.limit_period = "day"
    db_session.flush()

    ok_try = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": "A", "idempotency_key": "limit-check-1"},
        headers=headers_a,
    )
    assert ok_try.status_code == 200

    # Same idempotency key replay succeeds without hitting limit
    ok_replay = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": "A", "idempotency_key": "limit-check-1"},
        headers=headers_a,
    )
    assert ok_replay.status_code == 200

    usage = db_session.scalar(
        select(UserDailyUsage).where(
            UserDailyUsage.user_id == user_a.id,
            UserDailyUsage.usage_date == dhaka_today(),
        )
    )
    assert usage is not None
    assert usage.mistake_vault_retries == 1

    # Fresh retry exceeds daily limit = 1 -> 403
    blocked_try = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": "B", "idempotency_key": "limit-check-2"},
        headers=headers_a,
    )
    assert blocked_try.status_code == 403
    assert blocked_try.json()["code"] == "entitlement_limit_reached"


def test_retry_queue_and_review_history_full_pagination_beyond_20_items(
    client: TestClient,
    db_session: Session,
) -> None:
    user, headers = _create_user(db_session, "queue-105@example.com")
    subject = db_session.scalar(select(Subject).where(Subject.is_active.is_(True)))
    assert subject is not None
    topic = db_session.scalar(
        select(Topic).where(Topic.subject_id == subject.id, Topic.is_active.is_(True))
    )
    assert topic is not None

    max_qnum = int(
        db_session.scalar(
            select(func.coalesce(func.max(Question.question_number), 0)).where(
                Question.subject_id == subject.id
            )
        )
        or 0
    )

    # Create 105 distinct active questions + MistakeVaultItem records (beyond first page of 20)
    base_time = datetime(2027, 1, 1, 8, 0, tzinfo=timezone.utc)
    created_qids: list[uuid.UUID] = []
    for idx in range(1, 106):
        q = Question(
            subject_id=subject.id,
            topic_id=topic.id,
            question_number=max_qnum + idx,
            question_text=f"সারি পরীক্ষা প্রশ্ন #{idx}",
            option_a="ক",
            option_b="খ",
            option_c="গ",
            option_d="ঘ",
            correct_option="A",
            explanation=f"ব্যাখ্যা #{idx}",
            language="bn",
            content_hash=uuid.uuid4().hex + uuid.uuid4().hex,
            is_active=True,
        )
        db_session.add(q)
        created_qids.append(q.id)
    db_session.flush()

    created_q_objs = list(
        db_session.scalars(
            select(Question)
            .where(Question.subject_id == subject.id, Question.question_number > max_qnum)
            .order_by(Question.question_number.asc())
        ).all()
    )
    assert len(created_q_objs) == 105

    for idx, q in enumerate(created_q_objs):
        db_session.add(
            MistakeVaultItem(
                user_id=user.id,
                question_id=q.id,
                status="active",
                wrong_count=1,
                skipped_count=0,
                consecutive_correct=0,
                first_added_at=base_time + timedelta(seconds=idx),
                last_attempted_at=base_time + timedelta(seconds=idx),
                question_number_snapshot=q.question_number,
                question_text_snapshot=q.question_text,
                option_a_snapshot=q.option_a,
                option_b_snapshot=q.option_b,
                option_c_snapshot=q.option_c,
                option_d_snapshot=q.option_d,
                correct_answer_snapshot=q.correct_option,
                explanation_snapshot=q.explanation,
            )
        )
    db_session.flush()

    # 1. Paginate through all 6 pages (page_size=20) with ZERO duplicates
    seen_ids: list[str] = []
    for page in range(1, 7):
        res = client.get(
            f"/api/v1/mistake-vault/items?status=active&page={page}&page_size=20",
            headers=headers,
        )
        assert res.status_code == 200
        seen_ids.extend(entry["id"] for entry in res.json()["items"])
    assert len(seen_ids) == 105
    assert len(set(seen_ids)) == 105

    # 2. Traverse server-side queue neighbors seamlessly across the item #20 -> #21 -> #105 boundary
    item_20_detail = client.get(
        f"/api/v1/mistake-vault/items/{seen_ids[19]}?include_queue=true",
        headers=headers,
    )
    assert item_20_detail.status_code == 200
    q20 = item_20_detail.json()["queue"]
    assert q20["position"] == 20
    assert q20["total_active"] == 105
    assert q20["prev_item_id"] == seen_ids[18]
    assert q20["next_item_id"] == seen_ids[20]

    item_last_detail = client.get(
        f"/api/v1/mistake-vault/items/{seen_ids[-1]}?include_queue=true",
        headers=headers,
    )
    assert item_last_detail.status_code == 200
    q_last = item_last_detail.json()["queue"]
    assert q_last["position"] == 105
    assert q_last["next_item_id"] is None

    # 3. Review history pagination beyond 20 items (25 reviews on first item)
    first_item_id = uuid.UUID(seen_ids[0])
    for r_idx in range(25):
        db_session.add(
            MistakeVaultReview(
                vault_item_id=first_item_id,
                selected_answer="A" if r_idx % 2 == 0 else "B",
                result_status="correct" if r_idx % 2 == 0 else "incorrect",
                reviewed_at=base_time + timedelta(minutes=r_idx),
            )
        )
    db_session.flush()

    rev_seen: list[str] = []
    for p in (1, 2, 3):
        rev_res = client.get(
            f"/api/v1/mistake-vault/items/{first_item_id}/reviews?page={p}&page_size=10",
            headers=headers,
        )
        assert rev_res.status_code == 200
        rev_seen.extend(r["id"] for r in rev_res.json()["reviews"])
    assert len(rev_seen) == 25
    assert len(set(rev_seen)) == 25


def test_archived_items_cannot_be_retried_and_idempotency_rejects_mismatched_answer(
    client: TestClient,
    db_session: Session,
) -> None:
    user, headers = _create_user(db_session, "archived-conflict@example.com")
    exam = _prepare_test_exam(db_session, "mv-arch-conf", count=5)
    started = start_or_resume_exam_attempt(db_session, user, exam.slug)
    submit_exam_attempt(db_session, user, started["attempt"]["attempt_id"])

    items = client.get("/api/v1/mistake-vault/items", headers=headers).json()["items"]
    item_id = items[0]["id"]

    # Archive item -> direct API retry MUST fail with 409 vault_item_archived
    assert (
        client.patch(
            f"/api/v1/mistake-vault/items/{item_id}/status",
            json={"status": "archived"},
            headers=headers,
        ).status_code
        == 200
    )
    archived_retry = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": "A", "idempotency_key": "arch-try-1"},
        headers=headers,
    )
    assert archived_retry.status_code == 409
    assert archived_retry.json()["code"] == "vault_item_archived"

    # Restore item -> retry succeeds
    assert (
        client.patch(
            f"/api/v1/mistake-vault/items/{item_id}/status",
            json={"status": "active"},
            headers=headers,
        ).status_code
        == 200
    )
    first_try = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": "A", "idempotency_key": "shared-key-1"},
        headers=headers,
    )
    assert first_try.status_code == 200

    # Reusing same idempotency_key with a DIFFERENT answer -> 409 idempotency_key_conflict
    mismatched_try = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": "B", "idempotency_key": "shared-key-1"},
        headers=headers,
    )
    assert mismatched_try.status_code == 409
    assert mismatched_try.json()["code"] == "idempotency_key_conflict"

    # Reusing same key with NULL (skip) after "A" -> also 409 conflict
    mismatched_skip = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": None, "idempotency_key": "shared-key-1"},
        headers=headers,
    )
    assert mismatched_skip.status_code == 409
    assert mismatched_skip.json()["code"] == "idempotency_key_conflict"


def test_historical_snapshots_remain_immutable_after_question_bank_edits(
    client: TestClient,
    db_session: Session,
) -> None:
    user, headers = _create_user(db_session, "snapshots@example.com")
    exam = _prepare_test_exam(db_session, "mv-snap", count=5)
    started = start_or_resume_exam_attempt(db_session, user, exam.slug)
    submit_exam_attempt(db_session, user, started["attempt"]["attempt_id"])

    items = client.get("/api/v1/mistake-vault/items", headers=headers).json()["items"]
    item = items[0]
    item_id = item["id"]
    orig_text = item["question"]["question_text"]
    orig_options = {o["key"]: o["text"] for o in item["question"]["options"]}

    live_q = db_session.scalar(select(Question).where(Question.id == item["question_id"]))
    assert live_q is not None
    orig_correct = live_q.correct_option
    orig_explanation = live_q.explanation

    # Mutate live Question bank record thoroughly
    live_q.question_text = "EDITED QUESTION TEXT IN BANK"
    live_q.option_a = "Edited A"
    live_q.option_b = "Edited B"
    live_q.option_c = "Edited C"
    live_q.option_d = "Edited D"
    live_q.correct_option = next(o for o in ("A", "B", "C", "D") if o != orig_correct)
    live_q.explanation = "Completely altered explanation"
    db_session.flush()

    # Detail view still returns original exam question & options
    detail = client.get(f"/api/v1/mistake-vault/items/{item_id}", headers=headers).json()
    assert detail["item"]["question"]["question_text"] == orig_text
    assert {o["key"]: o["text"] for o in detail["item"]["question"]["options"]} == orig_options

    # Submitting the ORIGINAL correct answer grades as CORRECT & returns ORIGINAL explanation
    review_res = client.post(
        f"/api/v1/mistake-vault/items/{item_id}/reviews",
        json={"selected_answer": orig_correct},
        headers=headers,
    )
    assert review_res.status_code == 200
    assert review_res.json()["result_status"] == "correct"
    assert review_res.json()["correct_answer"] == orig_correct
    assert review_res.json()["explanation"] == orig_explanation


def test_concurrent_same_key_and_concurrent_daily_limit_across_different_items() -> None:
    """Verify real multi-threaded PostgreSQL serialization across workers/requests."""
    from app.services.learning.mistake_vault_policy import MistakeVaultDomainError
    from app.services.learning.mistake_vault_service import submit_mistake_vault_review

    session_factory = get_session_factory()
    created_user_id: uuid.UUID | None = None
    created_q_ids: list[uuid.UUID] = []
    original_ent_state: tuple[str, int | None, str] | None = None

    try:
        with session_factory() as setup_db:
            free_plan = setup_db.scalar(
                select(SubscriptionPlan).where(SubscriptionPlan.code == "FREE")
            )
            assert free_plan is not None
            ent = setup_db.scalar(
                select(PlanEntitlement).where(
                    PlanEntitlement.plan_id == free_plan.id,
                    PlanEntitlement.feature_code == "mistake_vault_retry",
                )
            )
            assert ent is not None
            original_ent_state = (ent.access_mode, ent.limit_value, ent.limit_period)
            ent.access_mode = "limited"
            ent.limit_value = 2
            ent.limit_period = "day"

            user = User(
                full_name="Concurrent Tester",
                email=f"concurrent-{uuid.uuid4().hex[:8]}@example.com",
                password_hash=hash_password("StrongPass123!"),
                role="student",
                target_bcs_batch="47th BCS",
                is_active=True,
                email_verified_at=datetime.now(timezone.utc),
            )
            setup_db.add(user)
            setup_db.flush()
            created_user_id = user.id

            qs = list(
                setup_db.scalars(
                    select(Question).where(Question.is_active.is_(True)).limit(3)
                ).all()
            )
            assert len(qs) == 3
            item_ids: list[uuid.UUID] = []
            for q in qs:
                created_q_ids.append(q.id)
                mv = MistakeVaultItem(
                    user_id=user.id,
                    question_id=q.id,
                    status="active",
                    wrong_count=1,
                    skipped_count=0,
                    consecutive_correct=0,
                    question_text_snapshot=q.question_text,
                    option_a_snapshot=q.option_a,
                    option_b_snapshot=q.option_b,
                    option_c_snapshot=q.option_c,
                    option_d_snapshot=q.option_d,
                    correct_answer_snapshot=q.correct_option,
                    explanation_snapshot=q.explanation,
                )
                setup_db.add(mv)
                setup_db.flush()
                item_ids.append(mv.id)
            setup_db.commit()

        # 1. 4 concurrent threads submitting identical idempotency_key -> strictly 1 review & 1 usage
        def worker_same_key(_: int):
            with session_factory() as db:
                u = db.scalar(select(User).where(User.id == created_user_id))
                assert u is not None
                return submit_mistake_vault_review(
                    db,
                    u,
                    item_ids[0],
                    selected_answer="A",
                    idempotency_key="concurrent-same-key",
                )["review_id"]

        with ThreadPoolExecutor(max_workers=4) as pool:
            rev_ids = list(pool.map(worker_same_key, range(4)))
        assert len(set(rev_ids)) == 1

        # 2. 3 concurrent threads submitting DIFFERENT items against limit=2 (1 already used => strictly 1 succeeds, 2 rejected)
        def worker_diff_item(target_item_id: uuid.UUID):
            with session_factory() as db:
                u = db.scalar(select(User).where(User.id == created_user_id))
                assert u is not None
                try:
                    submit_mistake_vault_review(
                        db,
                        u,
                        target_item_id,
                        selected_answer="B",
                        idempotency_key=f"diff-{target_item_id}",
                    )
                    return "ok"
                except MistakeVaultDomainError as exc:
                    return exc.code

        with ThreadPoolExecutor(max_workers=3) as pool:
            outcomes = list(pool.map(worker_diff_item, [item_ids[1], item_ids[2], item_ids[0]]))
        assert outcomes.count("ok") == 1
        assert outcomes.count("entitlement_limit_reached") == 2

        with session_factory() as check_db:
            usage = check_db.scalar(
                select(UserDailyUsage).where(
                    UserDailyUsage.user_id == created_user_id,
                    UserDailyUsage.usage_date == dhaka_today(),
                )
            )
            assert usage is not None
            assert usage.mistake_vault_retries == 2
    finally:
        with session_factory() as cleanup_db:
            if original_ent_state is not None:
                free_plan = cleanup_db.scalar(
                    select(SubscriptionPlan).where(SubscriptionPlan.code == "FREE")
                )
                if free_plan is not None:
                    ent = cleanup_db.scalar(
                        select(PlanEntitlement).where(
                            PlanEntitlement.plan_id == free_plan.id,
                            PlanEntitlement.feature_code == "mistake_vault_retry",
                        )
                    )
                    if ent is not None:
                        ent.access_mode, ent.limit_value, ent.limit_period = original_ent_state
            if created_user_id is not None:
                cleanup_db.query(UserDailyUsage).filter(
                    UserDailyUsage.user_id == created_user_id
                ).delete()
                cleanup_db.query(MistakeVaultItem).filter(
                    MistakeVaultItem.user_id == created_user_id
                ).delete()
                cleanup_db.query(User).filter(User.id == created_user_id).delete()
            cleanup_db.commit()
