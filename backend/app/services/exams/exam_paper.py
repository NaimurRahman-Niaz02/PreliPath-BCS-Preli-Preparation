"""Frozen ordered question-paper preparation and resolution service."""

from dataclasses import dataclass
from datetime import date, datetime, timezone
import random
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.examination import Exam, ExamQuestion
from app.models.question_bank import Question, Subject, Topic
from app.services.exams.exam_schedule import (
    ExamDomainError,
    generate_upcoming_daily_occurrences,
    get_daily_schedule_config,
)


@dataclass(frozen=True)
class PaperPreparationResult:
    """Outcome summary of idempotent question-paper preparation."""

    exam_slug: str
    occurrence_date: date | None
    created: bool
    question_count: int
    target_question_count: int


def _load_active_question_ids(db: Session) -> list[Any]:
    return list(
        db.scalars(
            select(Question.id)
            .join(Topic, Topic.id == Question.topic_id)
            .join(Subject, Subject.id == Question.subject_id)
            .where(
                Question.is_active.is_(True),
                Topic.is_active.is_(True),
                Subject.is_active.is_(True),
            )
            .order_by(Question.created_at.asc(), Question.id.asc())
        ).all()
    )


def get_prepared_paper_rows(
    db: Session,
    exam: Exam,
    *,
    occurrence_date: date | None = None,
) -> list[ExamQuestion]:
    """Load frozen ordered ExamQuestion rows (with Question, Subject, Topic) or empty list."""
    base_stmt = (
        select(ExamQuestion)
        .options(
            joinedload(ExamQuestion.question).joinedload(Question.subject),
            joinedload(ExamQuestion.question).joinedload(Question.topic),
        )
        .where(ExamQuestion.exam_id == exam.id)
        .order_by(ExamQuestion.position.asc())
    )

    if occurrence_date is not None:
        dated_rows = list(
            db.scalars(
                base_stmt.where(ExamQuestion.occurrence_date == occurrence_date)
            ).all()
        )
        if dated_rows:
            return dated_rows

    return list(
        db.scalars(base_stmt.where(ExamQuestion.occurrence_date.is_(None))).all()
    )


def has_dated_frozen_paper(
    db: Session,
    exam_id: Any,
    occurrence_date: date,
) -> bool:
    """Return True only when an explicit dated ExamQuestion paper exists for `occurrence_date`."""
    count = int(
        db.scalar(
            select(func.count(ExamQuestion.id)).where(
                ExamQuestion.exam_id == exam_id,
                ExamQuestion.occurrence_date == occurrence_date,
            )
        )
        or 0
    )
    return count > 0


def list_dated_frozen_paper_dates(db: Session, exam_id: Any) -> list[date]:
    """Return distinct dated occurrence_dates that have frozen ExamQuestion rows."""
    return list(
        db.scalars(
            select(ExamQuestion.occurrence_date)
            .where(
                ExamQuestion.exam_id == exam_id,
                ExamQuestion.occurrence_date.is_not(None),
            )
            .distinct()
            .order_by(ExamQuestion.occurrence_date.desc())
        ).all()
    )


def count_prepared_paper_questions(
    db: Session,
    exam: Exam,
    *,
    occurrence_date: date | None = None,
) -> int:
    """Return prepared paper question count without loading question text."""
    if occurrence_date is not None:
        dated_count = int(
            db.scalar(
                select(func.count(ExamQuestion.id)).where(
                    ExamQuestion.exam_id == exam.id,
                    ExamQuestion.occurrence_date == occurrence_date,
                )
            )
            or 0
        )
        if dated_count > 0:
            return dated_count

    return int(
        db.scalar(
            select(func.count(ExamQuestion.id)).where(
                ExamQuestion.exam_id == exam.id,
                ExamQuestion.occurrence_date.is_(None),
            )
        )
        or 0
    )


def prepare_exam_paper(
    db: Session,
    exam_slug: str,
    *,
    occurrence_date: date | None = None,
    seed_rng: random.Random | None = None,
) -> PaperPreparationResult:
    """Prepare and freeze a duplicate-free question paper from active questions."""
    exam = db.scalar(
        select(Exam)
        .options(joinedload(Exam.exam_mode))
        .where(func.lower(Exam.slug) == exam_slug.strip().lower())
    )
    if exam is None or exam.exam_mode is None:
        raise ExamDomainError(
            "নির্বাচিত পরীক্ষা বা পরীক্ষার মোড পাওয়া যায়নি।",
            code="exam_not_found",
            status_code=404,
        )

    if occurrence_date is not None and exam.availability_type != "daily_scheduled":
        raise ExamDomainError(
            "অন-ডিমান্ড পরীক্ষার প্রশ্নপত্রে নির্দিষ্ট তারিখ প্রযোজ্য নয়।",
            code="invalid_paper_occurrence_date",
            status_code=422,
        )

    existing_count = int(
        db.scalar(
            select(func.count(ExamQuestion.id)).where(
                ExamQuestion.exam_id == exam.id,
                ExamQuestion.occurrence_date == occurrence_date
                if occurrence_date is not None
                else ExamQuestion.occurrence_date.is_(None),
            )
        )
        or 0
    )
    target_count = int(
        exam.question_count_override or exam.exam_mode.target_question_count
    )
    if existing_count > 0:
        return PaperPreparationResult(
            exam_slug=exam.slug,
            occurrence_date=occurrence_date,
            created=False,
            question_count=existing_count,
            target_question_count=target_count,
        )

    available_ids = _load_active_question_ids(db)
    if not available_ids:
        raise ExamDomainError(
            "প্রশ্নব্যাংকে কোনো সক্রিয় প্রশ্ন পাওয়া যায়নি।",
            code="no_active_questions",
            status_code=400,
        )

    actual_count = min(target_count, len(available_ids))
    rng = seed_rng or random.Random()
    selected_ids = rng.sample(available_ids, actual_count)

    for position, question_id in enumerate(selected_ids, start=1):
        db.add(
            ExamQuestion(
                exam_id=exam.id,
                question_id=question_id,
                occurrence_date=occurrence_date,
                position=position,
            )
        )
    db.flush()

    return PaperPreparationResult(
        exam_slug=exam.slug,
        occurrence_date=occurrence_date,
        created=True,
        question_count=actual_count,
        target_question_count=target_count,
    )


def prepare_upcoming_daily_exam_papers(
    db: Session,
    *,
    now_utc: datetime | None = None,
) -> list[PaperPreparationResult]:
    """Idempotently prepare frozen papers for all active upcoming daily occurrences."""
    config = get_daily_schedule_config(db)
    exam = db.scalar(
        select(Exam)
        .options(joinedload(Exam.exam_mode))
        .where(
            func.lower(Exam.slug) == config.exam_slug.lower(),
            Exam.availability_type == "daily_scheduled",
        )
    )
    if exam is None or exam.exam_mode is None or exam.status != "published":
        return []

    serialized_mode = {
        "id": exam.exam_mode.id,
        "code": exam.exam_mode.code,
        "name": exam.exam_mode.name,
        "name_bn": exam.exam_mode.name_bn,
        "target_question_count": int(exam.exam_mode.target_question_count),
        "duration_seconds": int(exam.exam_mode.duration_seconds),
        "duration_minutes": max(1, int(exam.exam_mode.duration_seconds) // 60),
        "correct_marks": float(exam.exam_mode.correct_marks),
        "incorrect_marks": float(exam.exam_mode.incorrect_marks),
        "unanswered_marks": float(exam.exam_mode.unanswered_marks),
        "pass_percentage": (
            float(exam.exam_mode.pass_percentage)
            if exam.exam_mode.pass_percentage is not None
            else None
        ),
    }
    occurrences = generate_upcoming_daily_occurrences(
        exam,
        config,
        serialized_mode=serialized_mode,
        now_utc=now_utc or datetime.now(timezone.utc),
    )

    results: list[PaperPreparationResult] = []
    for item in occurrences:
        occ_date = date.fromisoformat(str(item["occurrence_date"]))
        results.append(
            prepare_exam_paper(
                db,
                exam.slug,
                occurrence_date=occ_date,
            )
        )
    return results
