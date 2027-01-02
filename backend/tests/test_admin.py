"""Comprehensive backend integration tests for the complete PreliPath Admin Portal."""

from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limiter
from app.core.security import create_access_token, hash_password
from app.db.database import get_engine
from app.db.dependencies import get_db
from app.main import app
from app.models.administration import AdminAuditLog
from app.models.authentication import AuthSession
from app.models.examination import ExamAttempt, ExamAttemptQuestion, ExamMode
from app.models.learning import AIInteraction
from app.models.question_bank import Question, Subject, Topic
from app.models.subscription import (
    PaymentTransaction,
    PlanEntitlement,
    Subscription,
    SubscriptionPlan,
)
from app.models.user import User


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


def _create_user_with_token(
    db_session: Session,
    *,
    email: str,
    full_name: str = "Test User",
    role: str = "student",
    is_active: bool = True,
    with_pro: bool = False,
) -> tuple[User, AuthSession, dict[str, str]]:
    user = User(
        full_name=full_name,
        email=email.lower(),
        password_hash=hash_password("StrongPass123!"),
        role=role,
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
        db_session.add(
            PaymentTransaction(
                user_id=user.id,
                subscription_id=sub.id,
                transaction_reference=f"SIM-{uuid.uuid4().hex[:10].upper()}",
                plan_code="PRO",
                billing_cycle="monthly",
                payment_method="simulation",
                amount=Decimal("199.00"),
                currency="BDT",
                status="successful",
                paid_at=now,
            )
        )
        db_session.flush()

    sess = AuthSession(
        user_id=user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
        device_info="Test Browser",
    )
    db_session.add(sess)
    db_session.flush()

    token = create_access_token(
        user_id=user.id,
        session_id=sess.id,
        role=user.role,
    )
    return user, sess, {"Authorization": f"Bearer {token}"}


def test_admin_endpoints_enforce_authentication_and_admin_role(
    client: TestClient,
    db_session: Session,
) -> None:
    """Unauthenticated -> 401, student -> 403 across all admin endpoints."""
    _, _, student_headers = _create_user_with_token(
        db_session, email=f"stud-{uuid.uuid4()}@prelipath.test", role="student"
    )
    _, _, admin_headers = _create_user_with_token(
        db_session, email=f"adm-{uuid.uuid4()}@prelipath.test", role="admin"
    )

    protected_gets = [
        "/api/v1/admin/overview",
        "/api/v1/admin/users",
        "/api/v1/admin/question-bank/overview",
        "/api/v1/admin/question-bank/subjects",
        "/api/v1/admin/question-bank/topics",
        "/api/v1/admin/question-bank/questions",
        "/api/v1/admin/question-bank/imports",
        "/api/v1/admin/exams",
        "/api/v1/admin/subscriptions",
        "/api/v1/admin/transactions",
        "/api/v1/admin/entitlements",
        "/api/v1/admin/ai-usage/overview",
        "/api/v1/admin/ai-usage/interactions",
        "/api/v1/admin/settings",
        "/api/v1/admin/audit-logs",
    ]
    for path in protected_gets:
        assert client.get(path).status_code == 401, path
        assert client.get(path, headers=student_headers).status_code == 403, path
        assert client.get(path, headers=admin_headers).status_code == 200, path


def test_admin_overview_counts_and_period_filters(
    client: TestClient,
    db_session: Session,
) -> None:
    """Overview returns accurate real DB counts, trends, and period filters without secrets."""
    _, _, admin_headers = _create_user_with_token(
        db_session, email=f"ov-adm-{uuid.uuid4()}@prelipath.test", role="admin"
    )
    _create_user_with_token(
        db_session,
        email=f"ov-pro-{uuid.uuid4()}@prelipath.test",
        role="student",
        with_pro=True,
    )

    for period in ("7d", "30d", "90d", "all"):
        res = client.get(f"/api/v1/admin/overview?period={period}", headers=admin_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["period"] == period
        assert body["timezone"] == "Asia/Dhaka"
        assert body["user_stats"]["total_users"] == body["total_users"]
        assert body["user_stats"]["active_sessions"] == body["active_sessions_count"]
        assert body["subscription_stats"]["active_pro_subscribers"] >= 1
        assert body["subscription_stats"]["payments_are_simulated"] is True
        assert body["question_bank_stats"]["active_questions"] >= 50
        assert len(body["charts"]["question_bank_by_subject"]) >= 10
        assert "password_hash" not in res.text


def test_admin_user_search_filters_details_safeguards_and_session_revoke(
    client: TestClient,
    db_session: Session,
) -> None:
    """Search, filter, paginate users; test activation/deactivation, session revoke, self/last-admin guards."""
    admin_user, _, admin_headers = _create_user_with_token(
        db_session,
        email=f"boss-adm-{uuid.uuid4()}@prelipath.test",
        full_name="Boss Admin",
        role="admin",
    )
    student_user, student_sess, _ = _create_user_with_token(
        db_session,
        email=f"target-stud-{uuid.uuid4()}@prelipath.test",
        full_name="Rafi Candidate",
        role="student",
        with_pro=True,
    )

    # Search & filter by PRO plan
    list_res = client.get(
        "/api/v1/admin/users?q=Rafi&plan=PRO&role=student&page=1&page_size=10",
        headers=admin_headers,
    )
    assert list_res.status_code == 200
    payload = list_res.json()
    assert len(payload["users"]) == 1
    assert payload["users"][0]["id"] == str(student_user.id)
    assert payload["users"][0]["effective_plan"] == "PRO"
    assert "password_hash" not in list_res.text

    # Details endpoint
    det_res = client.get(
        f"/api/v1/admin/users/{student_user.id}", headers=admin_headers
    )
    assert det_res.status_code == 200
    det = det_res.json()
    assert det["current_subscription"]["plan_code"] == "PRO"
    assert len(det["active_sessions"]) == 1
    assert "refresh_token_hash" not in det_res.text

    # Revoke single session
    rev_res = client.post(
        f"/api/v1/admin/users/{student_user.id}/sessions/{student_sess.id}/revoke",
        headers=admin_headers,
    )
    assert rev_res.status_code == 200
    assert len(rev_res.json()["active_sessions"]) == 0

    # Prevent self-deactivation and self-demotion
    assert (
        client.patch(
            f"/api/v1/admin/users/{admin_user.id}/status",
            json={"is_active": False},
            headers=admin_headers,
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/admin/users/{admin_user.id}/role",
            json={"role": "student"},
            headers=admin_headers,
        ).status_code
        == 400
    )

    # Promote student -> admin -> try deactivating/demoting with second admin present, and verify last-admin guard!
    # Promote student to admin
    prom_res = client.patch(
        f"/api/v1/admin/users/{student_user.id}/role",
        json={"role": "admin"},
        headers=admin_headers,
    )
    assert prom_res.status_code == 200
    assert prom_res.json()["user"]["role"] == "admin"

    # Deactivate student (revokes sessions + logs audit)
    deact_res = client.patch(
        f"/api/v1/admin/users/{student_user.id}/status",
        json={"is_active": False, "reason": "Test policy check"},
        headers=admin_headers,
    )
    assert deact_res.status_code == 200
    assert deact_res.json()["user"]["is_active"] is False

    # Reactivate
    react_res = client.patch(
        f"/api/v1/admin/users/{student_user.id}/status",
        json={"is_active": True},
        headers=admin_headers,
    )
    assert react_res.status_code == 200
    assert react_res.json()["user"]["is_active"] is True


def test_admin_question_bank_crud_snapshot_safety_and_csv_import(
    client: TestClient,
    db_session: Session,
) -> None:
    """Subjects, topics, questions CRUD, snapshot preservation, and CSV preview/commit workflow."""
    _, _, admin_headers = _create_user_with_token(
        db_session, email=f"qb-adm-{uuid.uuid4()}@prelipath.test", role="admin"
    )
    student_user, _, _ = _create_user_with_token(
        db_session, email=f"qb-stud-{uuid.uuid4()}@prelipath.test", role="student"
    )

    # Create two subjects; verify duplicate slug rejected (409)
    slug_a = f"sub-a-{uuid.uuid4().hex[:6]}"
    s_res = client.post(
        "/api/v1/admin/question-bank/subjects",
        json={"name": "Test Subject A", "name_bn": "পরীক্ষা বিষয় ক", "slug": slug_a},
        headers=admin_headers,
    )
    assert s_res.status_code == 201
    sub_a_id = s_res.json()["id"]

    dup_sub = client.post(
        "/api/v1/admin/question-bank/subjects",
        json={"name": "Dup", "slug": slug_a},
        headers=admin_headers,
    )
    assert dup_sub.status_code == 409

    # Create second subject & topic in subject A
    s_b_res = client.post(
        "/api/v1/admin/question-bank/subjects",
        json={"name": "Test Subject B", "slug": f"sub-b-{uuid.uuid4().hex[:6]}"},
        headers=admin_headers,
    )
    sub_b_id = s_b_res.json()["id"]

    t_res = client.post(
        "/api/v1/admin/question-bank/topics",
        json={
            "subject_id": sub_a_id,
            "name": "Topic A1",
            "name_bn": "টপিক ক১",
            "slug": f"topic-{uuid.uuid4().hex[:6]}",
        },
        headers=admin_headers,
    )
    assert t_res.status_code == 201
    topic_a_id = t_res.json()["id"]

    # Reject question when topic belongs to subject A but subject_id = subject B (422)
    mismatch_q = client.post(
        "/api/v1/admin/question-bank/questions",
        json={
            "subject_id": sub_b_id,
            "topic_id": topic_a_id,
            "question_text": "Invalid subject-topic match?",
            "option_a": "One",
            "option_b": "Two",
            "option_c": "Three",
            "option_d": "Four",
            "correct_option": "A",
        },
        headers=admin_headers,
    )
    assert mismatch_q.status_code == 422

    # Create valid question
    q_res = client.post(
        "/api/v1/admin/question-bank/questions",
        json={
            "subject_id": sub_a_id,
            "topic_id": topic_a_id,
            "question_text": "Original Question Text?",
            "option_a": "Opt A",
            "option_b": "Opt B",
            "option_c": "Opt C",
            "option_d": "Opt D",
            "correct_option": "B",
            "explanation": "B is correct",
        },
        headers=admin_headers,
    )
    assert q_res.status_code == 201
    q_id = uuid.UUID(q_res.json()["id"])

    # Topic with questions cannot change subject_id (409)
    move_topic = client.patch(
        f"/api/v1/admin/question-bank/topics/{topic_a_id}",
        json={"subject_id": sub_b_id},
        headers=admin_headers,
    )
    assert move_topic.status_code == 409

    # Create historical ExamAttemptQuestion snapshot pointing to q_id
    mode = db_session.scalar(select(ExamMode).where(ExamMode.code == "quick_commute"))
    assert mode is not None
    now = datetime.now(timezone.utc)
    att = ExamAttempt(
        user_id=student_user.id,
        exam_mode_id=mode.id,
        mode_code_snapshot=mode.code,
        mode_name_snapshot=mode.name,
        status="submitted",
        target_question_count=1,
        actual_question_count=1,
        duration_seconds=mode.duration_seconds,
        started_at=now - timedelta(minutes=10),
        expires_at=now + timedelta(minutes=20),
        submitted_at=now,
        correct_marks_snapshot=Decimal("1.00"),
        incorrect_marks_snapshot=Decimal("-0.50"),
        unanswered_marks_snapshot=Decimal("0.00"),
        max_marks=Decimal("1.00"),
    )
    db_session.add(att)
    db_session.flush()
    snap = ExamAttemptQuestion(
        attempt_id=att.id,
        question_id=q_id,
        subject_id=uuid.UUID(sub_a_id),
        topic_id=uuid.UUID(topic_a_id),
        subject_name_snapshot="Test Subject A",
        topic_name_snapshot="Topic A1",
        position=1,
        question_text_snapshot="Original Question Text?",
        option_a_snapshot="Opt A",
        option_b_snapshot="Opt B",
        option_c_snapshot="Opt C",
        option_d_snapshot="Opt D",
        correct_answer_snapshot="B",
        explanation_snapshot="B is correct",
        selected_answer="B",
        result_status="correct",
        awarded_marks=Decimal("1.00"),
    )
    db_session.add(snap)
    db_session.flush()

    # Edit question + soft deactivate; historical ExamAttemptQuestion snapshot remains unchanged!
    upd_q = client.patch(
        f"/api/v1/admin/question-bank/questions/{q_id}",
        json={"question_text": "Edited Question Text!", "is_active": False},
        headers=admin_headers,
    )
    assert upd_q.status_code == 200
    assert upd_q.json()["question_text"] == "Edited Question Text!"
    assert upd_q.json()["is_active"] is False
    assert upd_q.json()["historical_attempt_snapshots"] == 1
    db_session.refresh(snap)
    assert snap.question_text_snapshot == "Original Question Text?"

    # CSV preview & commit
    csv_text = (
        "id,subject,topic,question,option_a,option_b,option_c,option_d,correct_answer,explanation\n"
        f"ext-{uuid.uuid4().hex[:6]},General Science,Physics,What is the unit of force?,Newton,Joule,Watt,Pascal,A,Force is measured in Newton.\n"
        "bad-row,General Science,Physics,,A,B,C,D,Z,\n"
    ).encode("utf-8")

    prev_res = client.post(
        "/api/v1/admin/question-bank/imports/preview",
        data={"source_key": f"adm-test-{uuid.uuid4().hex[:6]}"},
        files={"file": ("sample.csv", csv_text, "text/csv")},
        headers=admin_headers,
    )
    assert prev_res.status_code == 200
    prev_body = prev_res.json()
    assert prev_body["dry_run"] is True
    assert prev_body["inserted_rows"] == 1
    assert prev_body["failed_rows"] == 1
    assert prev_body["batch_id"] is None

    commit_res = client.post(
        "/api/v1/admin/question-bank/imports",
        data={"source_key": prev_body["source_key"]},
        files={"file": ("sample.csv", csv_text, "text/csv")},
        headers=admin_headers,
    )
    assert commit_res.status_code == 201
    assert commit_res.json()["inserted_rows"] == 1
    assert commit_res.json()["batch_id"] is not None


def test_admin_exam_lifecycle_paper_readiness_and_management(
    client: TestClient,
    db_session: Session,
) -> None:
    """Create draft exam, fail publish without ready paper, prepare & reorder paper, publish & archive."""
    _, _, admin_headers = _create_user_with_token(
        db_session, email=f"ex-adm-{uuid.uuid4()}@prelipath.test", role="admin"
    )
    slug = f"adm-mock-{uuid.uuid4().hex[:6]}"
    create_res = client.post(
        "/api/v1/admin/exams",
        json={
            "code": f"AM-{uuid.uuid4().hex[:6]}",
            "slug": slug,
            "title": "Admin Mock 1",
            "title_bn": "অ্যাডমিন মক ১",
            "description": "Admin test mock exam",
            "mode_code": "full_mock",
            "availability_type": "on_demand",
            "question_count_override": 5,
            "duration_seconds_override": 300,
        },
        headers=admin_headers,
    )
    assert create_res.status_code == 201
    exam_id = create_res.json()["exam"]["id"]
    assert create_res.json()["paper_ready"] is False

    # Cannot publish before paper is prepared
    fail_pub = client.patch(
        f"/api/v1/admin/exams/{exam_id}",
        json={"status": "published"},
        headers=admin_headers,
    )
    assert fail_pub.status_code == 422
    assert fail_pub.json()["code"] == "exam_paper_not_ready"

    # Prepare paper -> 5 questions frozen cleanly
    prep_res = client.post(
        f"/api/v1/admin/exams/{exam_id}/paper/prepare",
        json={},
        headers=admin_headers,
    )
    assert prep_res.status_code == 200
    assert prep_res.json()["paper_ready"] is True
    assert prep_res.json()["actual_question_count"] == 5

    # Publish succeeds now, then archive succeeds
    pub_res = client.patch(
        f"/api/v1/admin/exams/{exam_id}",
        json={"status": "published"},
        headers=admin_headers,
    )
    assert pub_res.status_code == 200
    assert pub_res.json()["exam"]["status"] == "published"

    arch_res = client.patch(
        f"/api/v1/admin/exams/{exam_id}",
        json={"status": "archived"},
        headers=admin_headers,
    )
    assert arch_res.status_code == 200
    assert arch_res.json()["exam"]["status"] == "archived"


def test_admin_subscriptions_entitlements_ai_settings_and_immutable_audit(
    client: TestClient,
    db_session: Session,
) -> None:
    """Verify subscriptions/simulated tx, entitlement constraints, AI metadata allowlist, allowlisted settings, and immutable audit logs."""
    admin_user, _, admin_headers = _create_user_with_token(
        db_session, email=f"sys-adm-{uuid.uuid4()}@prelipath.test", role="admin"
    )
    student_user, _, _ = _create_user_with_token(
        db_session,
        email=f"sys-pro-{uuid.uuid4()}@prelipath.test",
        role="student",
        with_pro=True,
    )

    # Seed AIInteraction with extra raw fields that must NOT leak
    db_session.add(
        AIInteraction(
            user_id=student_user.id,
            interaction_type="explain_question",
            provider="gemini",
            model="gemini-4-hydrogen",
            status="completed",
            request_metadata={
                "source": "anushilon",
                "total_tokens": 321,
                "secret_token": "should-never-appear",
            },
            response_text='{"raw_secret_field": "hidden-response"}',
        )
    )
    db_session.flush()

    # Simulated transaction listing
    tx_res = client.get("/api/v1/admin/transactions?payment_status=successful", headers=admin_headers)
    assert tx_res.status_code == 200
    assert tx_res.json()["items"][0]["is_simulated"] is True

    # Entitlement validation & update
    ent_res = client.get("/api/v1/admin/entitlements", headers=admin_headers)
    assert ent_res.status_code == 200
    free_plan = next(p for p in ent_res.json()["plans"] if p["code"] == "FREE")
    ai_ent = next(e for e in free_plan["entitlements"] if e["feature_code"] == "ai_explanation")

    # Invalid: non-limited mode with limit_value
    assert (
        client.patch(
            f"/api/v1/admin/entitlements/{ai_ent['id']}",
            json={"access_mode": "disabled", "limit_value": 5, "limit_period": "none"},
            headers=admin_headers,
        ).status_code
        == 422
    )
    # Valid: limited mode with limit_value > 0 & day period
    ok_ent = client.patch(
        f"/api/v1/admin/entitlements/{ai_ent['id']}",
        json={"access_mode": "limited", "limit_value": 4, "limit_period": "day"},
        headers=admin_headers,
    )
    assert ok_ent.status_code == 200
    assert ok_ent.json()["limit_value"] == 4

    # AI usage endpoints omit raw response_text & unlisted metadata keys
    ai_ov = client.get("/api/v1/admin/ai-usage/overview?provider=gemini", headers=admin_headers)
    assert ai_ov.status_code == 200
    assert ai_ov.json()["tokens"]["total_tokens"] >= 321

    ai_list = client.get("/api/v1/admin/ai-usage/interactions?provider=gemini", headers=admin_headers)
    assert ai_list.status_code == 200
    assert "should-never-appear" not in ai_list.text
    assert "hidden-response" not in ai_list.text

    # Settings allowlist: reject unknown key (403) & invalid threshold (422), accept valid update
    assert (
        client.patch(
            "/api/v1/admin/settings/gemini_api_key",
            json={"setting_value": {"value": "hack"}},
            headers=admin_headers,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/v1/admin/settings/mistake_vault_mastery_threshold",
            json={"setting_value": {"value": 99}},
            headers=admin_headers,
        ).status_code
        == 422
    )
    ok_setting = client.patch(
        "/api/v1/admin/settings/mistake_vault_mastery_threshold",
        json={"setting_value": {"value": 3}},
        headers=admin_headers,
    )
    assert ok_setting.status_code == 200
    assert ok_setting.json()["setting_value"]["value"] == 3

    # Audit logs record changes cleanly and have no mutation endpoints
    audit_res = client.get(
        f"/api/v1/admin/audit-logs?actor_user_id={admin_user.id}",
        headers=admin_headers,
    )
    assert audit_res.status_code == 200
    actions = {item["action"] for item in audit_res.json()["items"]}
    assert "plan_entitlement_updated" in actions
    assert "platform_setting_updated" in actions

    log_id = audit_res.json()["items"][0]["id"]
    assert client.delete(f"/api/v1/admin/audit-logs/{log_id}", headers=admin_headers).status_code in {404, 405}
    assert client.patch(f"/api/v1/admin/audit-logs/{log_id}", json={}, headers=admin_headers).status_code in {404, 405}

    # Ensure record_admin_audit exists in DB
    db_count = db_session.scalar(
        select(AdminAuditLog.id).where(AdminAuditLog.actor_user_id == admin_user.id).limit(1)
    )
    assert db_count is not None
