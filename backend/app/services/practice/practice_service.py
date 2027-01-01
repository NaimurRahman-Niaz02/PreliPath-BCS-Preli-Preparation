"""Read-only, stateless Anushilon (question-reading & self-practice) service."""

import math
import uuid

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, joinedload

from app.models.question_bank import Question, Subject, Topic

DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 10
VALID_OPTIONS: frozenset[str] = frozenset({"A", "B", "C", "D"})


class PracticeDomainError(Exception):
    """Structured exception for Anushilon lookup and validation errors."""

    def __init__(self, message: str, *, code: str, status_code: int) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


def _option_text_map(question: Question) -> dict[str, str]:
    return {
        "A": question.option_a,
        "B": question.option_b,
        "C": question.option_c,
        "D": question.option_d,
    }


def _subject_counts_subqueries():
    topic_counts_sq = (
        select(
            Topic.subject_id.label("subject_id"),
            func.count(Topic.id).label("topic_count"),
        )
        .where(Topic.is_active.is_(True))
        .group_by(Topic.subject_id)
        .subquery()
    )

    question_counts_sq = (
        select(
            Question.subject_id.label("subject_id"),
            func.count(Question.id).label("question_count"),
        )
        .join(Topic, Topic.id == Question.topic_id)
        .where(
            Question.is_active.is_(True),
            Topic.is_active.is_(True),
        )
        .group_by(Question.subject_id)
        .subquery()
    )
    return topic_counts_sq, question_counts_sq


def _serialize_subject_row(
    subject: Subject,
    *,
    topic_count: int,
    question_count: int,
) -> dict[str, object]:
    return {
        "id": subject.id,
        "name": subject.name,
        "name_bn": subject.name_bn,
        "slug": subject.slug,
        "display_order": int(subject.display_order),
        "topic_count": int(topic_count),
        "question_count": int(question_count),
    }


def _resolve_active_subject_with_counts(
    db: Session,
    subject_identifier: str,
) -> tuple[Subject, dict[str, object]]:
    cleaned = subject_identifier.strip()
    if not cleaned:
        raise PracticeDomainError(
            "নির্বাচিত বিষয়টি পাওয়া যায়নি।",
            code="subject_not_found",
            status_code=404,
        )

    topic_counts_sq, question_counts_sq = _subject_counts_subqueries()
    stmt = (
        select(
            Subject,
            func.coalesce(topic_counts_sq.c.topic_count, 0).label("topic_count"),
            func.coalesce(question_counts_sq.c.question_count, 0).label("question_count"),
        )
        .outerjoin(topic_counts_sq, topic_counts_sq.c.subject_id == Subject.id)
        .outerjoin(question_counts_sq, question_counts_sq.c.subject_id == Subject.id)
        .where(Subject.is_active.is_(True))
    )

    parsed_uuid: uuid.UUID | None = None
    try:
        parsed_uuid = uuid.UUID(cleaned)
    except ValueError:
        parsed_uuid = None

    if parsed_uuid is not None:
        stmt = stmt.where(Subject.id == parsed_uuid)
    else:
        stmt = stmt.where(func.lower(Subject.slug) == cleaned.lower())

    row = db.execute(stmt).first()
    if row is None:
        raise PracticeDomainError(
            "নির্বাচিত বিষয়টি পাওয়া যায়নি।",
            code="subject_not_found",
            status_code=404,
        )

    subject, topic_count, question_count = row
    return subject, _serialize_subject_row(
        subject,
        topic_count=int(topic_count or 0),
        question_count=int(question_count or 0),
    )


def get_practice_overview(db: Session) -> dict[str, int]:
    """Return real active question, subject, and topic counts plus page size."""
    total_subjects = int(
        db.scalar(select(func.count(Subject.id)).where(Subject.is_active.is_(True))) or 0
    )
    total_topics = int(
        db.scalar(
            select(func.count(Topic.id))
            .join(Subject, Subject.id == Topic.subject_id)
            .where(Topic.is_active.is_(True), Subject.is_active.is_(True))
        )
        or 0
    )
    total_questions = int(
        db.scalar(
            select(func.count(Question.id))
            .join(Topic, Topic.id == Question.topic_id)
            .join(Subject, Subject.id == Question.subject_id)
            .where(
                Question.is_active.is_(True),
                Topic.is_active.is_(True),
                Subject.is_active.is_(True),
            )
        )
        or 0
    )
    return {
        "total_questions": total_questions,
        "total_subjects": total_subjects,
        "total_topics": total_topics,
        "questions_per_page": DEFAULT_PAGE_SIZE,
    }


def list_practice_subjects(db: Session) -> list[dict[str, object]]:
    """Return all active subjects with real topic and question counts in one query."""
    topic_counts_sq, question_counts_sq = _subject_counts_subqueries()
    rows = db.execute(
        select(
            Subject,
            func.coalesce(topic_counts_sq.c.topic_count, 0).label("topic_count"),
            func.coalesce(question_counts_sq.c.question_count, 0).label("question_count"),
        )
        .outerjoin(topic_counts_sq, topic_counts_sq.c.subject_id == Subject.id)
        .outerjoin(question_counts_sq, question_counts_sq.c.subject_id == Subject.id)
        .where(Subject.is_active.is_(True))
        .order_by(Subject.display_order.asc(), Subject.name.asc())
    ).all()

    return [
        _serialize_subject_row(
            subject,
            topic_count=int(topic_count or 0),
            question_count=int(question_count or 0),
        )
        for subject, topic_count, question_count in rows
    ]


def get_subject_questions_page(
    db: Session,
    subject_identifier: str,
    *,
    page: int = 1,
    page_size: int = DEFAULT_PAGE_SIZE,
    question_number: int | None = None,
) -> dict[str, object]:
    """Return up to 10 active questions for one subject ordered by question_number."""
    if page_size < 1 or page_size > MAX_PAGE_SIZE:
        raise PracticeDomainError(
            f"প্রতি পেজে সর্বোচ্চ {MAX_PAGE_SIZE}টি প্রশ্ন দেখানো যাবে।",
            code="invalid_page_size",
            status_code=422,
        )

    subject, subject_payload = _resolve_active_subject_with_counts(db, subject_identifier)
    total_questions = int(subject_payload["question_count"])
    total_pages = max(1, math.ceil(total_questions / page_size)) if total_questions > 0 else 1

    active_subject_filter = and_(
        Question.subject_id == subject.id,
        Question.is_active.is_(True),
        Topic.is_active.is_(True),
    )

    target_question_number: int | None = None
    if question_number is not None:
        if question_number < 1:
            raise PracticeDomainError(
                "অনুগ্রহ করে ১ বা তার বেশি সঠিক প্রশ্ন নম্বর লিখুন।",
                code="invalid_question_number",
                status_code=422,
            )

        target_row = db.scalar(
            select(Question)
            .join(Topic, Topic.id == Question.topic_id)
            .where(active_subject_filter, Question.question_number == question_number)
        )
        if target_row is None:
            raise PracticeDomainError(
                f"এই বিষয়ে {question_number} নম্বর প্রশ্নটি পাওয়া যায়নি।",
                code="question_number_not_found",
                status_code=404,
            )

        position_in_subject = int(
            db.scalar(
                select(func.count(Question.id))
                .join(Topic, Topic.id == Question.topic_id)
                .where(
                    active_subject_filter,
                    Question.question_number <= target_row.question_number,
                )
            )
            or 1
        )
        resolved_page = ((position_in_subject - 1) // page_size) + 1
        target_question_number = question_number
    else:
        if page < 1:
            raise PracticeDomainError(
                "সঠিক পেজ নম্বর নির্বাচন করুন।",
                code="invalid_page",
                status_code=422,
            )
        if total_questions > 0 and page > total_pages:
            raise PracticeDomainError(
                f"এই বিষয়ে মোট {total_pages}টি পেজ রয়েছে।",
                code="page_out_of_range",
                status_code=404,
            )
        resolved_page = 1 if total_questions == 0 else page

    offset = (resolved_page - 1) * page_size
    questions = db.scalars(
        select(Question)
        .options(joinedload(Question.topic))
        .join(Topic, Topic.id == Question.topic_id)
        .where(active_subject_filter)
        .order_by(Question.question_number.asc())
        .offset(offset)
        .limit(page_size)
    ).all()

    range_start = offset + 1 if questions else 0
    range_end = offset + len(questions)

    return {
        "subject": subject_payload,
        "questions": [
            {
                "id": question.id,
                "subject_id": question.subject_id,
                "question_number": int(question.question_number),
                "question_text": question.question_text,
                "topic_id": question.topic_id,
                "topic_name": question.topic.name if question.topic is not None else None,
                "topic_name_bn": (
                    question.topic.name_bn if question.topic is not None else None
                ),
                "difficulty": question.difficulty,
                "exam_name": question.exam_name,
                "exam_year": question.exam_year,
                "options": [
                    {"key": key, "text": text_value}
                    for key, text_value in _option_text_map(question).items()
                    if text_value
                ],
            }
            for question in questions
        ],
        "pagination": {
            "page": resolved_page,
            "page_size": page_size,
            "total_questions": total_questions,
            "total_pages": total_pages,
            "has_prev": resolved_page > 1,
            "has_next": resolved_page < total_pages,
            "range_start": range_start,
            "range_end": range_end,
        },
        "target_question_number": target_question_number,
    }


def _resolve_active_question(
    db: Session,
    question_id: uuid.UUID,
    *,
    subject_identifier: str | None = None,
) -> Question:
    question = db.scalar(
        select(Question)
        .join(Topic, Topic.id == Question.topic_id)
        .join(Subject, Subject.id == Question.subject_id)
        .where(
            Question.id == question_id,
            Question.is_active.is_(True),
            Topic.is_active.is_(True),
            Subject.is_active.is_(True),
        )
    )
    if question is None:
        raise PracticeDomainError(
            "প্রশ্নটি পাওয়া যায়নি।",
            code="question_not_found",
            status_code=404,
        )

    if subject_identifier is not None and subject_identifier.strip():
        subject, _ = _resolve_active_subject_with_counts(db, subject_identifier)
        if question.subject_id != subject.id:
            raise PracticeDomainError(
                "প্রশ্নটি নির্বাচিত বিষয়ের সাথে মিলছে না।",
                code="question_subject_mismatch",
                status_code=404,
            )

    return question


def check_question_answer(
    db: Session,
    question_id: uuid.UUID,
    *,
    selected_option: str,
    subject_identifier: str | None = None,
) -> dict[str, object]:
    """Statelessly check whether the selected option matches correct_option (no DB writes)."""
    normalized_option = selected_option.strip().upper()
    if normalized_option not in VALID_OPTIONS:
        raise PracticeDomainError(
            "অনুগ্রহ করে A, B, C বা D থেকে একটি সঠিক বিকল্প নির্বাচন করুন।",
            code="invalid_option",
            status_code=422,
        )

    question = _resolve_active_question(
        db,
        question_id,
        subject_identifier=subject_identifier,
    )
    return {
        "question_id": question.id,
        "question_number": int(question.question_number),
        "selected_option": normalized_option,
        "is_correct": normalized_option == question.correct_option,
    }


def reveal_question_answer(
    db: Session,
    question_id: uuid.UUID,
    *,
    subject_identifier: str | None = None,
) -> dict[str, object]:
    """Return the verified correct option and optional explanation for one question."""
    question = _resolve_active_question(
        db,
        question_id,
        subject_identifier=subject_identifier,
    )
    option_map = _option_text_map(question)
    correct_key = question.correct_option
    return {
        "question_id": question.id,
        "question_number": int(question.question_number),
        "correct_option": correct_key,
        "correct_option_text": option_map.get(correct_key, ""),
        "explanation": question.explanation,
    }
