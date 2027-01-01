"""Stateless Anushilon (question-reading practice) API & DB-safety tests."""

from collections.abc import Generator
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limiter
from app.db.database import get_engine
from app.db.dependencies import get_db
from app.main import app
from app.models.practice import PracticeSession, PracticeSessionQuestion
from app.models.question_bank import Question, Subject, Topic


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


def _insert_extra_questions(
    db_session: Session,
    subject: Subject,
    topic: Topic,
    count: int,
) -> list[Question]:
    current_max = int(
        db_session.scalar(
            select(func.coalesce(func.max(Question.question_number), 0)).where(
                Question.subject_id == subject.id
            )
        )
        or 0
    )
    created: list[Question] = []
    for offset in range(1, count + 1):
        next_num = current_max + offset
        question = Question(
            subject_id=subject.id,
            topic_id=topic.id,
            question_number=next_num,
            question_text=f"অতিরিক্ত অনুশীলন প্রশ্ন #{next_num}",
            option_a="প্রথম বিকল্প",
            option_b="দ্বিতীয় বিকল্প",
            option_c="তৃতীয় বিকল্প",
            option_d="চতুর্থ বিকল্প",
            correct_option="B",
            explanation=f"প্রশ্ন #{next_num} এর ব্যাখ্যা।",
            difficulty="medium",
            language="bn",
            content_hash=uuid.uuid4().hex + uuid.uuid4().hex,
            is_active=True,
        )
        db_session.add(question)
        created.append(question)
    db_session.flush()
    return created


def test_practice_overview_and_subjects_return_real_counts(client: TestClient) -> None:
    overview_res = client.get("/api/v1/practice/overview")
    assert overview_res.status_code == 200
    overview = overview_res.json()
    assert overview["total_questions"] == 50
    assert overview["total_subjects"] == 10
    assert overview["total_topics"] == 31
    assert overview["questions_per_page"] == 10

    subjects_res = client.get("/api/v1/practice/subjects")
    assert subjects_res.status_code == 200
    subjects = subjects_res.json()["subjects"]
    assert len(subjects) == 10
    assert sum(item["question_count"] for item in subjects) == 50
    for item in subjects:
        assert item["question_count"] == 5
        assert item["topic_count"] >= 1
        assert item["slug"]


def test_subject_questions_pagination_search_and_no_answer_leak(
    client: TestClient,
    db_session: Session,
) -> None:
    subject = db_session.scalar(
        select(Subject).where(Subject.slug == "bangla-language-and-literature")
    )
    assert subject is not None
    topic = db_session.scalar(select(Topic).where(Topic.subject_id == subject.id))
    assert topic is not None

    # Insert 10 more questions so this subject has 15 total (2 pages: 10 + 5).
    _insert_extra_questions(db_session, subject, topic, 10)

    page1_res = client.get(
        f"/api/v1/practice/subjects/{subject.slug}/questions?page=1&page_size=10"
    )
    assert page1_res.status_code == 200
    page1_data = page1_res.json()
    assert len(page1_data["questions"]) == 10
    assert page1_data["pagination"] == {
        "page": 1,
        "page_size": 10,
        "total_questions": 15,
        "total_pages": 2,
        "has_prev": False,
        "has_next": True,
        "range_start": 1,
        "range_end": 10,
    }
    assert [q["question_number"] for q in page1_data["questions"]] == list(range(1, 11))
    for q in page1_data["questions"]:
        assert "correct_option" not in q
        assert "explanation" not in q
        assert len(q["options"]) == 4

    # Search by question number 13 -> automatically opens page 2.
    jump_res = client.get(
        f"/api/v1/practice/subjects/{subject.slug}/questions?question_number=13&page_size=10"
    )
    assert jump_res.status_code == 200
    jump_data = jump_res.json()
    assert jump_data["target_question_number"] == 13
    assert jump_data["pagination"]["page"] == 2
    assert jump_data["pagination"]["has_prev"] is True
    assert jump_data["pagination"]["has_next"] is False
    assert jump_data["pagination"]["range_start"] == 11
    assert jump_data["pagination"]["range_end"] == 15
    assert [q["question_number"] for q in jump_data["questions"]] == [11, 12, 13, 14, 15]

    # Invalid / out-of-range lookups fail cleanly.
    assert (
        client.get(
            f"/api/v1/practice/subjects/{subject.slug}/questions?question_number=999"
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/practice/subjects/{subject.slug}/questions?page=9"
        ).status_code
        == 404
    )
    assert (
        client.get("/api/v1/practice/subjects/unknown-subject-slug/questions").status_code
        == 404
    )


def test_check_and_reveal_answer_are_stateless_with_zero_db_writes(
    client: TestClient,
    db_session: Session,
) -> None:
    session_count_before = int(
        db_session.scalar(select(func.count(PracticeSession.id))) or 0
    )
    answer_row_count_before = int(
        db_session.scalar(select(func.count(PracticeSessionQuestion.id))) or 0
    )

    question = db_session.scalar(
        select(Question)
        .join(Subject, Subject.id == Question.subject_id)
        .where(
            Subject.slug == "bangla-language-and-literature",
            Question.is_active.is_(True),
        )
        .order_by(Question.question_number.asc())
    )
    assert question is not None

    wrong_opt = next(opt for opt in ("A", "B", "C", "D") if opt != question.correct_option)

    wrong_res = client.post(
        f"/api/v1/practice/questions/{question.id}/check",
        json={
            "selected_option": wrong_opt,
            "subject_identifier": "bangla-language-and-literature",
        },
    )
    assert wrong_res.status_code == 200
    wrong_payload = wrong_res.json()
    assert wrong_payload["is_correct"] is False
    assert wrong_payload["selected_option"] == wrong_opt
    assert "correct_option" not in wrong_payload
    assert "explanation" not in wrong_payload

    right_res = client.post(
        f"/api/v1/practice/questions/{question.id}/check",
        json={
            "selected_option": question.correct_option.lower(),
            "subject_identifier": "bangla-language-and-literature",
        },
    )
    assert right_res.status_code == 200
    right_payload = right_res.json()
    assert right_payload["is_correct"] is True
    assert right_payload["selected_option"] == question.correct_option

    reveal_res = client.get(
        f"/api/v1/practice/questions/{question.id}/answer?subject_identifier=bangla-language-and-literature"
    )
    assert reveal_res.status_code == 200
    reveal_payload = reveal_res.json()
    assert reveal_payload["question_id"] == str(question.id)
    assert reveal_payload["correct_option"] == question.correct_option
    assert reveal_payload["correct_option_text"]
    assert reveal_payload["explanation"] == question.explanation

    # Invalid option -> 422; mismatched subject -> 404.
    assert (
        client.post(
            f"/api/v1/practice/questions/{question.id}/check",
            json={"selected_option": "Z"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/practice/questions/{question.id}/check",
            json={
                "selected_option": "A",
                "subject_identifier": "english-language-and-literature",
            },
        ).status_code
        == 404
    )

    session_count_after = int(
        db_session.scalar(select(func.count(PracticeSession.id))) or 0
    )
    answer_row_count_after = int(
        db_session.scalar(select(func.count(PracticeSessionQuestion.id))) or 0
    )
    assert session_count_after == session_count_before
    assert answer_row_count_after == answer_row_count_before


def test_adding_new_questions_preserves_existing_question_numbers(
    db_session: Session,
) -> None:
    subject = db_session.scalar(
        select(Subject).where(Subject.slug == "general-science")
    )
    assert subject is not None
    topic = db_session.scalar(select(Topic).where(Topic.subject_id == subject.id))
    assert topic is not None

    original_pairs = list(
        db_session.execute(
            select(Question.id, Question.question_number)
            .where(Question.subject_id == subject.id)
            .order_by(Question.question_number.asc())
        ).all()
    )
    assert [num for _, num in original_pairs] == [1, 2, 3, 4, 5]

    added = _insert_extra_questions(db_session, subject, topic, 2)
    assert [q.question_number for q in added] == [6, 7]

    updated_pairs = list(
        db_session.execute(
            select(Question.id, Question.question_number)
            .where(Question.subject_id == subject.id)
            .order_by(Question.question_number.asc())
        ).all()
    )
    assert updated_pairs[:5] == original_pairs
    assert [num for _, num in updated_pairs] == [1, 2, 3, 4, 5, 6, 7]
