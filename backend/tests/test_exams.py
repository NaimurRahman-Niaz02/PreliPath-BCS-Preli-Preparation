"""Comprehensive tests for exam scheduling, catalogue, search, and details."""

from collections.abc import Generator
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limiter
from app.db.database import get_engine
from app.db.dependencies import get_db
from app.main import app
from app.models.administration import PlatformSetting
from app.models.examination import Exam, ExamAttempt, ExamMode
from app.services.exams import (
    create_or_update_full_mock_exam,
    generate_upcoming_daily_occurrences,
    get_daily_schedule_config,
    get_exam_details,
    get_exam_overview,
    list_past_exams,
    list_upcoming_exams,
    search_exams,
    serialize_exam_mode,
)
from app.services.exams.exam_schedule import DAILY_SCHEDULE_SETTING_KEY, ExamDomainError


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


def test_daily_schedule_generation_across_before_during_and_after_start_time(
    db_session: Session,
) -> None:
    daily_exam = db_session.scalar(
        select(Exam).where(Exam.slug == "daily-quick-commute")
    )
    assert daily_exam is not None
    assert daily_exam.exam_mode is not None
    assert daily_exam.exam_mode.code == "quick_commute"

    config = get_daily_schedule_config(db_session)
    serialized_mode = serialize_exam_mode(daily_exam.exam_mode)

    # 1. Before 21:00 Asia/Dhaka (2027-01-01 18:00+06:00 == 12:00 UTC)
    before_utc = datetime(2027, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
    occ_before = generate_upcoming_daily_occurrences(
        daily_exam, config, serialized_mode=serialized_mode, now_utc=before_utc
    )
    assert len(occ_before) == config.horizon_days
    assert occ_before[0]["occurrence_date"] == "2027-01-01"
    assert occ_before[0]["occurrence_status"] == "today"
    assert occ_before[0]["occurrence_status_bn"] == "আজকের পরীক্ষা"
    assert occ_before[0]["seconds_until_start"] == 3 * 3600
    assert occ_before[0]["is_within_window"] is False
    # Check strictly chronological and unique dates
    dates_before = [item["occurrence_date"] for item in occ_before]
    assert len(dates_before) == len(set(dates_before))
    assert dates_before == sorted(dates_before)

    # 2. During active 30-min window (2027-01-01 21:10+06:00 == 15:10 UTC)
    during_utc = datetime(2027, 1, 1, 15, 10, 0, tzinfo=timezone.utc)
    occ_during = generate_upcoming_daily_occurrences(
        daily_exam, config, serialized_mode=serialized_mode, now_utc=during_utc
    )
    assert occ_during[0]["occurrence_date"] == "2027-01-01"
    assert occ_during[0]["occurrence_status"] == "started"
    assert occ_during[0]["occurrence_status_bn"] == "শুরু হয়েছে"
    assert occ_during[0]["is_within_window"] is True
    assert occ_during[0]["seconds_until_start"] == 0
    assert occ_during[0]["seconds_until_end"] == 20 * 60

    # 3. After window closes (2027-01-01 21:35+06:00 == 15:35 UTC) -> rolls cleanly to 2027-01-02
    after_utc = datetime(2027, 1, 1, 15, 35, 0, tzinfo=timezone.utc)
    occ_after = generate_upcoming_daily_occurrences(
        daily_exam, config, serialized_mode=serialized_mode, now_utc=after_utc
    )
    assert occ_after[0]["occurrence_date"] == "2027-01-02"
    assert occ_after[0]["occurrence_status"] == "upcoming"
    assert occ_after[0]["occurrence_status_bn"] == "আসন্ন"

    # 4. Cancelled dates are skipped automatically
    setting = db_session.scalar(
        select(PlatformSetting).where(
            PlatformSetting.setting_key == DAILY_SCHEDULE_SETTING_KEY
        )
    )
    assert setting is not None
    setting.setting_value = {
        **setting.setting_value,
        "cancelled_dates": ["2027-01-02"],
    }
    db_session.flush()
    updated_config = get_daily_schedule_config(db_session)
    occ_cancelled = generate_upcoming_daily_occurrences(
        daily_exam, updated_config, serialized_mode=serialized_mode, now_utc=after_utc
    )
    assert occ_cancelled[0]["occurrence_date"] == "2027-01-03"


def test_catalogue_visibility_search_pagination_and_empty_states(
    client: TestClient,
    db_session: Session,
) -> None:
    # Check baseline overview and past counts before adding test fixtures.
    overview_res = client.get("/api/v1/exams/overview")
    assert overview_res.status_code == 200
    overview = overview_res.json()
    assert overview["daily_schedule_enabled"] is True
    assert overview["upcoming_count"] >= 1
    assert overview["next_occurrence"]["exam_mode"]["target_question_count"] in {20, 50}

    baseline_past_res = client.get("/api/v1/exams/past")
    assert baseline_past_res.status_code == 200
    baseline_past_total = baseline_past_res.json()["pagination"]["total_items"]

    # Create 1 published Full Mock, 1 older published Full Mock, 1 draft, and 1 cancelled exam.
    older_pub = create_or_update_full_mock_exam(
        db_session,
        code="test-full-mock-1",
        slug="bcs-full-mock-test-1",
        title="BCS Full Mock Test 1",
        title_bn="বিসিএস পূর্ণাঙ্গ মডেল টেস্ট ১",
        description="১০০ নম্বরের পূর্ণাঙ্গ সিলেবাস ভিত্তিক পরীক্ষা।",
        status="published",
    )
    older_pub.published_at = datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc)

    newer_pub = create_or_update_full_mock_exam(
        db_session,
        code="test-full-mock-2",
        slug="bcs-full-mock-test-2",
        title="Special Bangladesh Affairs Full Mock",
        title_bn="বিশেষ বাংলাদেশ বিষয়াবলি ফুল মক",
        description="সাম্প্রতিক ও ঐতিহাসিক তথ্যের সমন্বয়ে ১০০ প্রশ্নের মক।",
        status="published",
    )
    newer_pub.published_at = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)

    # Also test a future scheduled Full Mock -> must appear in /upcoming, NOT /past yet
    future_full_mock = create_or_update_full_mock_exam(
        db_session,
        code="full-mock-scheduled-future",
        slug="bcs-full-mock-future",
        title="Scheduled Future Full Mock",
        title_bn="আসন্ন নির্ধারিত ফুল মক",
        description="ভবিষ্যৎ পূর্ণাঙ্গ পরীক্ষা।",
        status="published",
    )
    future_full_mock.scheduled_start_at = datetime.now(timezone.utc) + timedelta(days=2)

    create_or_update_full_mock_exam(
        db_session,
        code="full-mock-draft",
        slug="bcs-full-mock-draft",
        title="Hidden Draft Exam",
        title_bn="খসড়া গোপন পরীক্ষা",
        description="প্রকাশিত হয়নি।",
        status="draft",
    )
    create_or_update_full_mock_exam(
        db_session,
        code="full-mock-cancelled",
        slug="bcs-full-mock-cancelled",
        title="Cancelled Exam",
        title_bn="বাতিল হওয়া পরীক্ষা",
        description="বাতিল।",
        status="cancelled",
    )
    db_session.flush()

    # /past returns ended/published practice exams (+2 older/newer full mocks, NOT future scheduled one)
    past_res = client.get("/api/v1/exams/past?page=1&page_size=10")
    assert past_res.status_code == 200
    past_data = past_res.json()
    assert past_data["pagination"]["total_items"] == baseline_past_total + 2
    past_slugs = [row["slug"] for row in past_data["exams"]]
    assert "bcs-full-mock-test-2" in past_slugs
    assert "bcs-full-mock-test-1" in past_slugs
    assert "bcs-full-mock-future" not in past_slugs
    assert past_slugs.index("bcs-full-mock-test-2") < past_slugs.index("bcs-full-mock-test-1")

    # Future scheduled Full Mock appears in /upcoming
    up_future = client.get("/api/v1/exams/upcoming?q=Scheduled%20Future%20Full%20Mock")
    assert up_future.status_code == 200
    assert up_future.json()["pagination"]["total_items"] == 1
    assert up_future.json()["occurrences"][0]["slug"] == "bcs-full-mock-future"

    # Search works across Bengali and English across both categories.
    search_bn = client.get("/api/v1/exams/search?q=বাংলাদেশ")
    assert search_bn.status_code == 200
    assert search_bn.json()["past_total"] == 1
    assert search_bn.json()["past"][0]["slug"] == "bcs-full-mock-test-2"

    search_en = client.get("/api/v1/exams/search?q=Quick%20Commute")
    assert search_en.status_code == 200
    assert search_en.json()["upcoming_total"] >= 1

    # Draft and cancelled exams must NEVER be exposed.
    search_hidden = client.get("/api/v1/exams/search?q=Hidden")
    assert search_hidden.status_code == 200
    assert search_hidden.json()["past_total"] == 0
    assert client.get("/api/v1/exams/bcs-full-mock-draft").status_code == 404
    assert client.get("/api/v1/exams/bcs-full-mock-cancelled").status_code == 404

    # /upcoming pagination works cleanly
    up_res = client.get("/api/v1/exams/upcoming?page=1&page_size=5")
    assert up_res.status_code == 200
    up_data = up_res.json()
    assert len(up_data["occurrences"]) == 5
    assert up_data["pagination"]["has_next"] is True


def test_exam_details_validation_and_zero_attempt_creation(
    client: TestClient,
    db_session: Session,
) -> None:
    attempts_before = int(db_session.scalar(select(func.count(ExamAttempt.id))) or 0)

    # Create a published Full Mock
    create_or_update_full_mock_exam(
        db_session,
        code="full-mock-pub",
        slug="published-full-mock",
        title="Published Full Mock",
        title_bn="প্রকাশিত ফুল মক",
        description="বিবরণ",
        status="published",
    )
    db_session.flush()

    # Check deterministic daily detail lookup with exact recurring date
    daily_listing = client.get("/api/v1/exams/upcoming?q=Daily%20Quick%20Commute").json()
    next_date = daily_listing["occurrences"][0]["occurrence_date"]

    daily_detail_res = client.get(
        f"/api/v1/exams/daily-quick-commute?date={next_date}"
    )
    assert daily_detail_res.status_code == 200
    daily_detail = daily_detail_res.json()
    assert daily_detail["exam"]["exam_mode"]["target_question_count"] == 50
    assert daily_detail["exam"]["exam_mode"]["duration_minutes"] == 30
    assert daily_detail["occurrence"]["occurrence_date"] == next_date
    assert daily_detail["occurrence"]["timezone"] == "Asia/Dhaka"

    schedule_res = client.get(
        f"/api/v1/exams/daily-quick-commute/schedule?date={next_date}"
    )
    assert schedule_res.status_code == 200
    assert schedule_res.json()["occurrence"]["occurrence_date"] == next_date

    # Invalid date formats and expired past dates must be rejected
    assert (
        client.get("/api/v1/exams/daily-quick-commute?date=invalid-date").status_code
        == 422
    )
    assert (
        client.get("/api/v1/exams/daily-quick-commute?date=2020-01-01").status_code
        == 404
    )
    assert (
        client.get("/api/v1/exams/daily-quick-commute?date=2035-01-01").status_code
        == 404
    )

    # Full Mock detail has no scheduled occurrence / start time
    full_detail_res = client.get("/api/v1/exams/published-full-mock")
    assert full_detail_res.status_code == 200
    full_detail = full_detail_res.json()
    assert full_detail["exam"]["availability_type"] == "on_demand"
    assert full_detail["exam"]["exam_mode"]["target_question_count"] == 100
    assert full_detail["exam"]["exam_mode"]["duration_minutes"] == 60
    assert full_detail["occurrence"] is None
    assert client.get("/api/v1/exams/published-full-mock/schedule").status_code == 404

    # Unknown slug -> 404
    assert client.get("/api/v1/exams/no-such-exam").status_code == 404

    # Viewing exam details NEVER creates ExamAttempt rows
    attempts_after = int(db_session.scalar(select(func.count(ExamAttempt.id))) or 0)
    assert attempts_after == attempts_before


def test_disabled_daily_schedule_hides_daily_exam_cleanly(
    db_session: Session,
) -> None:
    setting = db_session.scalar(
        select(PlatformSetting).where(
            PlatformSetting.setting_key == DAILY_SCHEDULE_SETTING_KEY
        )
    )
    assert setting is not None
    setting.setting_value = {**setting.setting_value, "enabled": False}
    db_session.flush()

    overview = get_exam_overview(db_session)
    assert overview["daily_schedule_enabled"] is False
    if overview["next_occurrence"] is not None:
        assert overview["next_occurrence"]["slug"] != "daily-quick-commute"

    listing = list_upcoming_exams(db_session)
    assert all(
        item["slug"] != "daily-quick-commute" for item in listing["occurrences"]
    )

    with pytest.raises(ExamDomainError) as exc_info:
        get_exam_details(db_session, "daily-quick-commute")
    assert exc_info.value.status_code == 404
