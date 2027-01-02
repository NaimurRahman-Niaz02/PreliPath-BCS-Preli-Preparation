"""Transactional examination attempt, auto-save, scoring, and history service."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import math
from typing import Any
import uuid

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, joinedload

from app.core.rate_limit import PostgreSQLRateLimiter
from app.models.examination import (
    Exam,
    ExamAttempt,
    ExamAttemptQuestion,
)
from app.models.user import User
from app.services.exams.exam_catalogue import build_fixed_scheduled_occurrence
from app.services.exams.exam_paper import get_prepared_paper_rows
from app.services.exams.exam_policy import (
    evaluate_exam_access,
    record_exam_attempt_usage,
)
from app.services.exams.exam_schedule import (
    ExamDomainError,
    get_daily_schedule_config,
    resolve_daily_occurrence_for_date,
)

VALID_OPTIONS: frozenset[str] = frozenset({"A", "B", "C", "D"})
FINAL_STATUSES: frozenset[str] = frozenset({"submitted", "auto_submitted"})
TWO_DP = Decimal("0.01")
DEFAULT_EXAM_PAGE_SIZE = 10
MAX_EXAM_PAGE_SIZE = 10


def _quantize_2dp(value: Decimal) -> Decimal:
    return value.quantize(TWO_DP, rounding=ROUND_HALF_UP)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _acquire_lock(db: Session, scope: str, identifier: uuid.UUID) -> None:
    lock_key = PostgreSQLRateLimiter.advisory_lock_key(scope, str(identifier))
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})


def _serialize_exam_mode_summary(attempt: ExamAttempt) -> dict[str, Any]:
    duration_seconds = int(attempt.duration_seconds)
    return {
        "code": attempt.mode_code_snapshot,
        "name": attempt.mode_name_snapshot,
        "target_question_count": int(attempt.target_question_count),
        "actual_question_count": int(attempt.actual_question_count),
        "duration_seconds": duration_seconds,
        "duration_minutes": max(1, duration_seconds // 60),
        "correct_marks": float(attempt.correct_marks_snapshot),
        "incorrect_marks": float(attempt.incorrect_marks_snapshot),
        "unanswered_marks": float(attempt.unanswered_marks_snapshot),
        "pass_percentage": (
            float(attempt.pass_percentage_snapshot)
            if attempt.pass_percentage_snapshot is not None
            else None
        ),
    }


def _finalize_attempt_locked(
    db: Session,
    attempt: ExamAttempt,
    *,
    submission_type: str,
    submitted_at: datetime,
) -> ExamAttempt:
    """Atomically finalize an in-progress attempt using Decimal scoring."""
    _acquire_lock(db, "exam_attempt_finalize", attempt.id)
    db.refresh(attempt)

    if attempt.status != "in_progress":
        return attempt

    questions = list(
        db.scalars(
            select(ExamAttemptQuestion)
            .where(ExamAttemptQuestion.attempt_id == attempt.id)
            .order_by(ExamAttemptQuestion.position.asc())
        ).all()
    )

    correct_mark = Decimal(attempt.correct_marks_snapshot)
    incorrect_mark = Decimal(attempt.incorrect_marks_snapshot)
    unanswered_mark = Decimal(attempt.unanswered_marks_snapshot)

    correct_count = 0
    incorrect_count = 0
    unanswered_count = 0

    for item in questions:
        if item.selected_answer is None:
            item.result_status = "unanswered"
            item.awarded_marks = _quantize_2dp(unanswered_mark)
            unanswered_count += 1
        elif item.selected_answer == item.correct_answer_snapshot:
            item.result_status = "correct"
            item.awarded_marks = _quantize_2dp(correct_mark)
            correct_count += 1
        else:
            item.result_status = "incorrect"
            item.awarded_marks = _quantize_2dp(incorrect_mark)
            incorrect_count += 1

    raw_score = (
        Decimal(correct_count) * correct_mark
        + Decimal(incorrect_count) * incorrect_mark
        + Decimal(unanswered_count) * unanswered_mark
    )
    max_marks = Decimal(attempt.actual_question_count) * correct_mark
    total_score = _quantize_2dp(raw_score)
    percentage = (
        _quantize_2dp((raw_score / max_marks) * Decimal("100"))
        if max_marks > Decimal("0")
        else Decimal("0.00")
    )

    passed: bool | None = None
    if attempt.pass_percentage_snapshot is not None:
        passed = percentage >= Decimal(attempt.pass_percentage_snapshot)

    attempt.correct_count = correct_count
    attempt.incorrect_count = incorrect_count
    attempt.unanswered_count = unanswered_count
    attempt.max_marks = _quantize_2dp(max_marks)
    attempt.total_score = total_score
    attempt.percentage = percentage
    attempt.passed = passed
    attempt.submission_type = submission_type
    attempt.submitted_at = _ensure_utc(submitted_at)

    # Practicing an exam replaces the student's previous stored result for that exam/date.
    if attempt.exam_id is not None:
        prev_stmt = select(ExamAttempt).where(
            ExamAttempt.user_id == attempt.user_id,
            ExamAttempt.exam_id == attempt.exam_id,
            ExamAttempt.id != attempt.id,
            ExamAttempt.status.in_(FINAL_STATUSES),
        )
        if attempt.occurrence_date is not None:
            prev_stmt = prev_stmt.where(
                ExamAttempt.occurrence_date == attempt.occurrence_date
            )
        else:
            prev_stmt = prev_stmt.where(ExamAttempt.occurrence_date.is_(None))
        for prev_attempt in db.scalars(prev_stmt).all():
            prev_attempt.status = "cancelled"
        db.flush()

    attempt.status = "submitted" if submission_type == "manual" else "auto_submitted"

    from app.services.learning.mistake_vault_service import (
        collect_mistakes_from_finalized_attempt,
    )

    collect_mistakes_from_finalized_attempt(
        db,
        attempt.user_id,
        questions,
        finalized_at=attempt.submitted_at,
    )
    db.flush()
    return attempt


def finalize_expired_attempts(
    db: Session,
    *,
    user_id: uuid.UUID | None = None,
    attempt_id: uuid.UUID | None = None,
    now_utc: datetime | None = None,
) -> int:
    """Idempotently auto-submit all in-progress attempts past their deadline."""
    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    stmt = select(ExamAttempt).where(
        ExamAttempt.status == "in_progress",
        ExamAttempt.expires_at <= current_utc,
    )
    if user_id is not None:
        stmt = stmt.where(ExamAttempt.user_id == user_id)
    if attempt_id is not None:
        stmt = stmt.where(ExamAttempt.id == attempt_id)

    expired = list(db.scalars(stmt).all())
    finalized = 0
    for attempt in expired:
        before_status = attempt.status
        deadline_utc = _ensure_utc(attempt.expires_at)
        _finalize_attempt_locked(
            db,
            attempt,
            submission_type="timeout",
            submitted_at=deadline_utc,
        )
        if before_status == "in_progress" and attempt.status == "auto_submitted":
            finalized += 1
    return finalized


def _resolve_exam_by_identifier(db: Session, exam_identifier: str) -> Exam:
    cleaned = exam_identifier.strip()
    if not cleaned:
        raise ExamDomainError(
            "নির্বাচিত পরীক্ষাটি পাওয়া যায়নি।",
            code="exam_not_found",
            status_code=404,
        )

    stmt = select(Exam).options(joinedload(Exam.exam_mode))
    parsed_uuid: uuid.UUID | None = None
    try:
        parsed_uuid = uuid.UUID(cleaned)
    except ValueError:
        parsed_uuid = None

    if parsed_uuid is not None:
        stmt = stmt.where(Exam.id == parsed_uuid)
    else:
        stmt = stmt.where(func.lower(Exam.slug) == cleaned.lower())

    exam = db.scalar(stmt)
    if exam is None or exam.exam_mode is None or not exam.exam_mode.is_active:
        raise ExamDomainError(
            "নির্বাচিত পরীক্ষাটি পাওয়া যায়নি।",
            code="exam_not_found",
            status_code=404,
        )
    if exam.status != "published":
        raise ExamDomainError(
            "এই পরীক্ষাটি বর্তমানে অংশগ্রহণের জন্য প্রকাশিত নয়।",
            code="exam_not_published",
            status_code=403,
        )
    return exam


def _serialize_palette_and_counts(
    db: Session,
    attempt_id: uuid.UUID,
) -> tuple[list[dict[str, Any]], int, int, int]:
    rows = db.execute(
        select(
            ExamAttemptQuestion.id,
            ExamAttemptQuestion.position,
            ExamAttemptQuestion.selected_answer,
            ExamAttemptQuestion.marked_for_review,
        )
        .where(ExamAttemptQuestion.attempt_id == attempt_id)
        .order_by(ExamAttemptQuestion.position.asc())
    ).all()

    palette: list[dict[str, Any]] = []
    answered_count = 0
    marked_count = 0
    for q_id, pos, selected_answer, marked_for_review in rows:
        is_answered = selected_answer is not None
        is_marked = bool(marked_for_review)
        if is_answered:
            answered_count += 1
        if is_marked:
            marked_count += 1
        palette.append(
            {
                "id": q_id,
                "position": int(pos),
                "is_answered": is_answered,
                "marked_for_review": is_marked,
            }
        )
    unanswered_count = max(0, len(palette) - answered_count)
    return palette, answered_count, unanswered_count, marked_count


def _build_attempt_state_payload(
    db: Session,
    attempt: ExamAttempt,
    *,
    now_utc: datetime,
    resumed: bool = False,
) -> dict[str, Any]:
    palette, answered_count, unanswered_count, marked_count = (
        _serialize_palette_and_counts(db, attempt.id)
    )
    expires_utc = _ensure_utc(attempt.expires_at)
    started_utc = _ensure_utc(attempt.started_at)
    remaining_seconds = (
        max(0, int((expires_utc - now_utc).total_seconds()))
        if attempt.status == "in_progress"
        else 0
    )

    total_pages = (
        max(1, math.ceil(attempt.actual_question_count / DEFAULT_EXAM_PAGE_SIZE))
        if attempt.actual_question_count > 0
        else 1
    )

    return {
        "attempt_id": attempt.id,
        "exam_id": attempt.exam_id,
        "exam_slug": attempt.exam.slug if attempt.exam is not None else None,
        "exam_title": attempt.exam_title_snapshot or attempt.mode_name_snapshot,
        "exam_title_bn": attempt.exam_title_bn_snapshot or attempt.exam_title_snapshot or attempt.mode_name_snapshot,
        "availability_type": (
            attempt.exam.availability_type
            if attempt.exam is not None
            else ("daily_scheduled" if attempt.occurrence_date is not None else "on_demand")
        ),
        "occurrence_date": (
            attempt.occurrence_date.isoformat()
            if attempt.occurrence_date is not None
            else None
        ),
        "status": attempt.status,
        "submission_type": attempt.submission_type,
        "started_at": started_utc,
        "expires_at": expires_utc,
        "submitted_at": _ensure_utc(attempt.submitted_at) if attempt.submitted_at else None,
        "server_now": now_utc,
        "remaining_seconds": remaining_seconds,
        "duration_seconds": int(attempt.duration_seconds),
        "target_question_count": int(attempt.target_question_count),
        "actual_question_count": int(attempt.actual_question_count),
        "total_pages": total_pages,
        "page_size": DEFAULT_EXAM_PAGE_SIZE,
        "answered_count": answered_count,
        "unanswered_count": unanswered_count,
        "marked_for_review_count": marked_count,
        "resumed": resumed,
        "exam_mode": _serialize_exam_mode_summary(attempt),
        "palette": palette,
    }


def _build_questions_page_slice(
    db: Session,
    attempt: ExamAttempt,
    *,
    page: int = 1,
    page_size: int = DEFAULT_EXAM_PAGE_SIZE,
) -> dict[str, Any]:
    if page < 1:
        raise ExamDomainError(
            "সঠিক পেজ নম্বর নির্বাচন করুন।",
            code="invalid_page",
            status_code=422,
        )
    if page_size < 1 or page_size > MAX_EXAM_PAGE_SIZE:
        raise ExamDomainError(
            f"প্রতি পেজে সর্বোচ্চ {MAX_EXAM_PAGE_SIZE}টি প্রশ্ন দেখানো যাবে।",
            code="invalid_page_size",
            status_code=422,
        )

    total_items = int(attempt.actual_question_count)
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    if total_items > 0 and page > total_pages:
        raise ExamDomainError(
            f"মোট {total_pages}টি পেজ রয়েছে।",
            code="page_out_of_range",
            status_code=404,
        )

    offset = (page - 1) * page_size
    rows = list(
        db.scalars(
            select(ExamAttemptQuestion)
            .where(ExamAttemptQuestion.attempt_id == attempt.id)
            .order_by(ExamAttemptQuestion.position.asc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )

    questions = [
        {
            "id": item.id,
            "position": int(item.position),
            "subject_name": item.subject_name_snapshot,
            "topic_name": item.topic_name_snapshot,
            "question_text": item.question_text_snapshot,
            "options": [
                {"key": "A", "text": item.option_a_snapshot},
                {"key": "B", "text": item.option_b_snapshot},
                {"key": "C", "text": item.option_c_snapshot},
                {"key": "D", "text": item.option_d_snapshot},
            ],
            "selected_answer": item.selected_answer,
            "marked_for_review": bool(item.marked_for_review),
            "answered_at": _ensure_utc(item.answered_at) if item.answered_at else None,
        }
        for item in rows
    ]

    return {
        "attempt_id": attempt.id,
        "questions": questions,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
        "range_start": offset + 1 if questions else 0,
        "range_end": offset + len(questions),
    }


def start_or_resume_exam_attempt(
    db: Session,
    user: User,
    exam_identifier: str,
    *,
    occurrence_date_str: str | None = None,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Validate eligibility, schedule window, and paper, then start or resume an ExamAttempt."""
    if not user.is_active:
        raise ExamDomainError(
            "আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে।",
            code="user_inactive",
            status_code=403,
        )

    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    _acquire_lock(db, "user_exam_start", user.id)

    # Finalize any already-expired active attempts belonging to this user first.
    if finalize_expired_attempts(db, user_id=user.id, now_utc=current_utc) > 0:
        db.flush()

    exam = _resolve_exam_by_identifier(db, exam_identifier)
    mode = exam.exam_mode

    target_occ_date: date | None = None
    scheduled_end_utc: datetime | None = None
    is_past_practice = False

    if exam.scheduled_start_at is not None or exam.availability_type == "daily_scheduled":
        if exam.scheduled_start_at is not None:
            occ = build_fixed_scheduled_occurrence(exam, now_utc=current_utc)
            if occurrence_date_str and occurrence_date_str.strip() != occ["occurrence_date"]:
                raise ExamDomainError(
                    "নির্বাচিত তারিখে এই পরীক্ষার সময়সূচি নেই।",
                    code="occurrence_not_available",
                    status_code=404,
                )
        else:
            config = get_daily_schedule_config(db)
            serialized_mode = {
                "id": mode.id,
                "code": mode.code,
                "name": mode.name,
                "name_bn": mode.name_bn,
                "target_question_count": int(
                    exam.question_count_override or mode.target_question_count
                ),
                "duration_seconds": int(
                    exam.duration_seconds_override or mode.duration_seconds
                ),
                "duration_minutes": max(
                    1,
                    int(exam.duration_seconds_override or mode.duration_seconds) // 60,
                ),
                "correct_marks": float(mode.correct_marks),
                "incorrect_marks": float(mode.incorrect_marks),
                "unanswered_marks": float(mode.unanswered_marks),
                "pass_percentage": (
                    float(mode.pass_percentage)
                    if mode.pass_percentage is not None
                    else None
                ),
            }
            occ = resolve_daily_occurrence_for_date(
                exam,
                config,
                occurrence_date_str,
                serialized_mode=serialized_mode,
                now_utc=current_utc,
                allow_past_with_paper=True,
                db=db,
            )
        starts_at_utc = _ensure_utc(occ["starts_at_utc"])
        ends_at_utc = _ensure_utc(occ["ends_at_utc"])
        if current_utc < starts_at_utc:
            raise ExamDomainError(
                "নির্ধারিত পরীক্ষার সময় এখনো শুরু হয়নি। সময় হলে পরীক্ষা শুরু করতে পারবেন।",
                code="exam_not_started_yet",
                status_code=403,
            )
        target_occ_date = date.fromisoformat(str(occ["occurrence_date"]))
        is_past_practice = current_utc >= ends_at_utc
        if not is_past_practice:
            scheduled_end_utc = ends_at_utc

    # Check existing in-progress attempt for this user
    active_attempt = db.scalar(
        select(ExamAttempt)
        .options(joinedload(ExamAttempt.exam))
        .where(
            ExamAttempt.user_id == user.id,
            ExamAttempt.status == "in_progress",
        )
    )
    if active_attempt is not None:
        same_exam = active_attempt.exam_id == exam.id and active_attempt.occurrence_date == target_occ_date
        if same_exam:
            db.commit()
            attempt_meta = _build_attempt_state_payload(
                db, active_attempt, now_utc=current_utc, resumed=True
            )
            first_page = _build_questions_page_slice(db, active_attempt, page=1)
            return {"attempt": attempt_meta, "first_page": first_page}

        raise ExamDomainError(
            "আপনার ইতিমধ্যেই একটি চলমান পরীক্ষা রয়েছে। নতুন পরীক্ষা শুরুর আগে সেটি শেষ করুন বা জমা দিন।",
            code="active_attempt_exists",
            status_code=409,
            extra={
                "active_attempt_id": str(active_attempt.id),
                "resume_path": f"/exam-attempts/{active_attempt.id}",
            },
        )

    # Enforce 1 live attempt during an active scheduled window; past exams are open to practice.
    if not is_past_practice and target_occ_date is not None:
        existing_daily = db.scalar(
            select(ExamAttempt).where(
                ExamAttempt.user_id == user.id,
                ExamAttempt.exam_id == exam.id,
                ExamAttempt.occurrence_date == target_occ_date,
                ExamAttempt.status != "cancelled",
            )
        )
        if existing_daily is not None:
            raise ExamDomainError(
                "আপনি এই দৈনিক পরীক্ষায় ইতিমধ্যেই অংশগ্রহণ করেছেন।",
                code="daily_occurrence_already_attempted",
                status_code=409,
                extra={
                    "existing_attempt_id": str(existing_daily.id),
                    "result_path": (
                        f"/exam-attempts/{existing_daily.id}/result"
                        if existing_daily.status in FINAL_STATUSES
                        else f"/exam-attempts/{existing_daily.id}"
                    ),
                },
            )

    # Verify frozen paper exists BEFORE creating attempt or touching usage
    paper_rows = get_prepared_paper_rows(
        db, exam, occurrence_date=target_occ_date
    )
    if not paper_rows:
        raise ExamDomainError(
            "এই পরীক্ষার প্রশ্নপত্র এখনো প্রস্তুত করা হয়নি।",
            code="paper_not_prepared",
            status_code=400,
        )

    # Check subscription entitlement policy
    evaluate_exam_access(db, user.id, mode)

    actual_count = len(paper_rows)
    effective_target_count = int(
        exam.question_count_override or mode.target_question_count
    )
    duration_seconds = int(exam.duration_seconds_override or mode.duration_seconds)
    nominal_end = current_utc + timedelta(seconds=duration_seconds)
    expires_at = (
        min(nominal_end, scheduled_end_utc)
        if scheduled_end_utc is not None
        else nominal_end
    )
    if expires_at <= current_utc:
        raise ExamDomainError(
            "পরীক্ষার অবশিষ্ট সময় শেষ হয়ে গেছে।",
            code="exam_window_closed",
            status_code=403,
        )

    effective_duration_seconds = max(1, int((expires_at - current_utc).total_seconds()))
    max_marks = _quantize_2dp(Decimal(actual_count) * Decimal(mode.correct_marks))

    attempt = ExamAttempt(
        user_id=user.id,
        exam_mode_id=mode.id,
        exam_id=exam.id,
        exam_title_snapshot=exam.title,
        exam_title_bn_snapshot=exam.title_bn,
        occurrence_date=target_occ_date,
        mode_code_snapshot=mode.code,
        mode_name_snapshot=mode.name,
        status="in_progress",
        target_question_count=effective_target_count,
        actual_question_count=actual_count,
        duration_seconds=effective_duration_seconds,
        started_at=current_utc,
        expires_at=expires_at,
        correct_marks_snapshot=mode.correct_marks,
        incorrect_marks_snapshot=mode.incorrect_marks,
        unanswered_marks_snapshot=mode.unanswered_marks,
        max_marks=max_marks,
        pass_percentage_snapshot=mode.pass_percentage,
    )
    db.add(attempt)
    db.flush()

    for paper_item in paper_rows:
        q = paper_item.question
        subject_name = (
            q.subject.name_bn or q.subject.name
            if q.subject is not None
            else "Unknown Subject"
        )
        topic_name = (
            q.topic.name_bn or q.topic.name
            if q.topic is not None
            else "Unknown Topic"
        )
        db.add(
            ExamAttemptQuestion(
                attempt_id=attempt.id,
                question_id=q.id,
                subject_id=q.subject_id,
                topic_id=q.topic_id,
                subject_name_snapshot=subject_name,
                topic_name_snapshot=topic_name,
                position=int(paper_item.position),
                question_text_snapshot=q.question_text,
                option_a_snapshot=q.option_a,
                option_b_snapshot=q.option_b,
                option_c_snapshot=q.option_c,
                option_d_snapshot=q.option_d,
                correct_answer_snapshot=q.correct_option,
                explanation_snapshot=q.explanation,
            )
        )

    record_exam_attempt_usage(db, user.id, mode)
    db.commit()

    # Reload relationship for clean serialization
    reloaded = db.scalar(
        select(ExamAttempt)
        .options(joinedload(ExamAttempt.exam))
        .where(ExamAttempt.id == attempt.id)
    )
    assert reloaded is not None
    return {
        "attempt": _build_attempt_state_payload(
            db, reloaded, now_utc=current_utc, resumed=False
        ),
        "first_page": _build_questions_page_slice(db, reloaded, page=1),
    }


def _load_owned_attempt(
    db: Session,
    user: User,
    attempt_id: uuid.UUID,
) -> ExamAttempt:
    attempt = db.scalar(
        select(ExamAttempt)
        .options(joinedload(ExamAttempt.exam))
        .where(ExamAttempt.id == attempt_id)
    )
    if attempt is None or attempt.user_id != user.id:
        raise ExamDomainError(
            "নির্বাচিত পরীক্ষার প্রচেষ্টাটি পাওয়া যায়নি।",
            code="attempt_not_found",
            status_code=404,
        )
    return attempt


def get_attempt_metadata(
    db: Session,
    user: User,
    attempt_id: uuid.UUID,
    *,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Return authoritative attempt metadata, auto-finalizing if already past deadline."""
    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    attempt = _load_owned_attempt(db, user, attempt_id)
    if (
        attempt.status == "in_progress"
        and _ensure_utc(attempt.expires_at) <= current_utc
    ):
        _finalize_attempt_locked(
            db,
            attempt,
            submission_type="timeout",
            submitted_at=_ensure_utc(attempt.expires_at),
        )
        db.commit()

    return _build_attempt_state_payload(db, attempt, now_utc=current_utc)


def get_attempt_questions_page(
    db: Session,
    user: User,
    attempt_id: uuid.UUID,
    *,
    page: int = 1,
    page_size: int = DEFAULT_EXAM_PAGE_SIZE,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Return up to 10 attempt snapshot questions without leaking correct answers."""
    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    attempt = _load_owned_attempt(db, user, attempt_id)
    if (
        attempt.status == "in_progress"
        and _ensure_utc(attempt.expires_at) <= current_utc
    ):
        _finalize_attempt_locked(
            db,
            attempt,
            submission_type="timeout",
            submitted_at=_ensure_utc(attempt.expires_at),
        )
        db.commit()

    if attempt.status != "in_progress":
        raise ExamDomainError(
            "পরীক্ষাটি ইতিমধ্যেই সম্পন্ন হয়েছে। ফলাফল দেখুন।",
            code="attempt_already_submitted",
            status_code=409,
        )

    return _build_questions_page_slice(db, attempt, page=page, page_size=page_size)


def update_attempt_answer(
    db: Session,
    user: User,
    attempt_id: uuid.UUID,
    attempt_question_id: uuid.UUID,
    *,
    selected_answer: str | None,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Save, replace, or deselect (null) one answer on an active attempt."""
    normalized: str | None = None
    if selected_answer is not None:
        cleaned = selected_answer.strip().upper()
        if cleaned:
            if cleaned not in VALID_OPTIONS:
                raise ExamDomainError(
                    "অনুগ্রহ করে A, B, C বা D থেকে একটি সঠিক বিকল্প নির্বাচন করুন।",
                    code="invalid_option",
                    status_code=422,
                )
            normalized = cleaned

    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    attempt = _load_owned_attempt(db, user, attempt_id)
    _acquire_lock(db, "exam_attempt_finalize", attempt.id)
    db.refresh(attempt)

    if attempt.status != "in_progress":
        raise ExamDomainError(
            "পরীক্ষা জমা দেওয়ার পর আর উত্তর পরিবর্তন করা যাবে না।",
            code="attempt_already_submitted",
            status_code=409,
        )

    if current_utc >= _ensure_utc(attempt.expires_at):
        _finalize_attempt_locked(
            db,
            attempt,
            submission_type="timeout",
            submitted_at=_ensure_utc(attempt.expires_at),
        )
        db.commit()
        raise ExamDomainError(
            "পরীক্ষার সময় শেষ হয়ে যাওয়ায় আপনার পরীক্ষা স্বয়ংক্রিয়ভাবে জমা হয়েছে।",
            code="attempt_expired",
            status_code=409,
        )

    question_row = db.scalar(
        select(ExamAttemptQuestion).where(
            ExamAttemptQuestion.id == attempt_question_id,
            ExamAttemptQuestion.attempt_id == attempt.id,
        )
    )
    if question_row is None:
        raise ExamDomainError(
            "এই প্রচেষ্টায় প্রশ্নটি পাওয়া যায়নি।",
            code="attempt_question_not_found",
            status_code=404,
        )

    question_row.selected_answer = normalized
    question_row.answered_at = current_utc if normalized is not None else None
    db.commit()

    _, answered_count, unanswered_count, marked_count = _serialize_palette_and_counts(
        db, attempt.id
    )
    return {
        "attempt_id": attempt.id,
        "attempt_question_id": question_row.id,
        "position": int(question_row.position),
        "selected_answer": question_row.selected_answer,
        "marked_for_review": bool(question_row.marked_for_review),
        "answered_at": (
            _ensure_utc(question_row.answered_at)
            if question_row.answered_at is not None
            else None
        ),
        "answered_count": answered_count,
        "unanswered_count": unanswered_count,
        "marked_for_review_count": marked_count,
        "server_now": current_utc,
    }


def update_attempt_review_flag(
    db: Session,
    user: User,
    attempt_id: uuid.UUID,
    attempt_question_id: uuid.UUID,
    *,
    marked_for_review: bool,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Toggle or set the Mark for Review flag on an active attempt question."""
    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    attempt = _load_owned_attempt(db, user, attempt_id)
    _acquire_lock(db, "exam_attempt_finalize", attempt.id)
    db.refresh(attempt)

    if attempt.status != "in_progress":
        raise ExamDomainError(
            "পরীক্ষা জমা দেওয়ার পর রিভিউ চিহ্ন পরিবর্তন করা যাবে না।",
            code="attempt_already_submitted",
            status_code=409,
        )

    if current_utc >= _ensure_utc(attempt.expires_at):
        _finalize_attempt_locked(
            db,
            attempt,
            submission_type="timeout",
            submitted_at=_ensure_utc(attempt.expires_at),
        )
        db.commit()
        raise ExamDomainError(
            "পরীক্ষার সময় শেষ হয়ে যাওয়ায় আপনার পরীক্ষা স্বয়ংক্রিয়ভাবে জমা হয়েছে।",
            code="attempt_expired",
            status_code=409,
        )

    question_row = db.scalar(
        select(ExamAttemptQuestion).where(
            ExamAttemptQuestion.id == attempt_question_id,
            ExamAttemptQuestion.attempt_id == attempt.id,
        )
    )
    if question_row is None:
        raise ExamDomainError(
            "এই প্রচেষ্টায় প্রশ্নটি পাওয়া যায়নি।",
            code="attempt_question_not_found",
            status_code=404,
        )

    question_row.marked_for_review = bool(marked_for_review)
    db.commit()

    _, answered_count, unanswered_count, marked_count = _serialize_palette_and_counts(
        db, attempt.id
    )
    return {
        "attempt_id": attempt.id,
        "attempt_question_id": question_row.id,
        "position": int(question_row.position),
        "selected_answer": question_row.selected_answer,
        "marked_for_review": bool(question_row.marked_for_review),
        "answered_count": answered_count,
        "unanswered_count": unanswered_count,
        "marked_for_review_count": marked_count,
        "server_now": current_utc,
    }


def submit_exam_attempt(
    db: Session,
    user: User,
    attempt_id: uuid.UUID,
    *,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Idempotently finalize an attempt manually or as timeout if past expires_at."""
    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    attempt = _load_owned_attempt(db, user, attempt_id)

    if attempt.status == "cancelled":
        raise ExamDomainError(
            "বাতিলকৃত পরীক্ষা জমা দেওয়া যাবে না।",
            code="attempt_cancelled",
            status_code=409,
        )

    if attempt.status == "in_progress":
        deadline_utc = _ensure_utc(attempt.expires_at)
        if current_utc >= deadline_utc:
            _finalize_attempt_locked(
                db,
                attempt,
                submission_type="timeout",
                submitted_at=deadline_utc,
            )
        else:
            _finalize_attempt_locked(
                db,
                attempt,
                submission_type="manual",
                submitted_at=current_utc,
            )
        db.commit()

    return {
        "attempt_id": attempt.id,
        "status": attempt.status,
        "submission_type": attempt.submission_type,
        "submitted_at": (
            _ensure_utc(attempt.submitted_at) if attempt.submitted_at else current_utc
        ),
        "total_score": float(attempt.total_score or 0),
        "max_marks": float(attempt.max_marks),
        "percentage": float(attempt.percentage or 0),
        "correct_count": int(attempt.correct_count),
        "incorrect_count": int(attempt.incorrect_count),
        "unanswered_count": int(attempt.unanswered_count),
        "passed": attempt.passed,
    }


def get_exam_attempt_result(
    db: Session,
    user: User,
    attempt_id: uuid.UUID,
    *,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Return calculated score, subject/topic analytics, and answer review snapshots."""
    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    attempt = _load_owned_attempt(db, user, attempt_id)

    if (
        attempt.status == "in_progress"
        and _ensure_utc(attempt.expires_at) <= current_utc
    ):
        _finalize_attempt_locked(
            db,
            attempt,
            submission_type="timeout",
            submitted_at=_ensure_utc(attempt.expires_at),
        )
        db.commit()

    if attempt.status not in FINAL_STATUSES:
        raise ExamDomainError(
            "পরীক্ষা এখনো চলমান রয়েছে। ফলাফল দেখতে আগে পরীক্ষা জমা দিন।",
            code="attempt_not_finalized",
            status_code=409,
        )

    rows = list(
        db.scalars(
            select(ExamAttemptQuestion)
            .where(ExamAttemptQuestion.attempt_id == attempt.id)
            .order_by(ExamAttemptQuestion.position.asc())
        ).all()
    )

    subject_buckets: dict[str, dict[str, Any]] = {}
    topic_buckets: dict[tuple[str, str], dict[str, Any]] = {}
    review_questions: list[dict[str, Any]] = []

    for item in rows:
        subj_key = item.subject_name_snapshot
        if subj_key not in subject_buckets:
            subject_buckets[subj_key] = {
                "subject_id": item.subject_id,
                "name": subj_key,
                "total_questions": 0,
                "correct_count": 0,
                "incorrect_count": 0,
                "unanswered_count": 0,
                "marks_obtained": Decimal("0.00"),
            }
        sb = subject_buckets[subj_key]
        sb["total_questions"] += 1
        marks_val = Decimal(item.awarded_marks or 0)
        sb["marks_obtained"] += marks_val
        if item.result_status == "correct":
            sb["correct_count"] += 1
        elif item.result_status == "incorrect":
            sb["incorrect_count"] += 1
        else:
            sb["unanswered_count"] += 1

        topic_key = (item.topic_name_snapshot, subj_key)
        if topic_key not in topic_buckets:
            topic_buckets[topic_key] = {
                "topic_id": item.topic_id,
                "name": item.topic_name_snapshot,
                "subject_name": subj_key,
                "total_questions": 0,
                "correct_count": 0,
                "incorrect_count": 0,
                "unanswered_count": 0,
                "marks_obtained": Decimal("0.00"),
            }
        tb = topic_buckets[topic_key]
        tb["total_questions"] += 1
        tb["marks_obtained"] += marks_val
        if item.result_status == "correct":
            tb["correct_count"] += 1
        elif item.result_status == "incorrect":
            tb["incorrect_count"] += 1
        else:
            tb["unanswered_count"] += 1

        review_questions.append(
            {
                "id": item.id,
                "question_id": item.question_id,
                "position": int(item.position),
                "subject_name": item.subject_name_snapshot,
                "topic_name": item.topic_name_snapshot,
                "question_text": item.question_text_snapshot,
                "options": [
                    {"key": "A", "text": item.option_a_snapshot},
                    {"key": "B", "text": item.option_b_snapshot},
                    {"key": "C", "text": item.option_c_snapshot},
                    {"key": "D", "text": item.option_d_snapshot},
                ],
                "selected_answer": item.selected_answer,
                "correct_answer": item.correct_answer_snapshot,
                "result_status": item.result_status or "unanswered",
                "awarded_marks": float(_quantize_2dp(marks_val)),
                "marked_for_review": bool(item.marked_for_review),
                "explanation": item.explanation_snapshot,
            }
        )

    started_utc = _ensure_utc(attempt.started_at)
    submitted_utc = (
        _ensure_utc(attempt.submitted_at)
        if attempt.submitted_at is not None
        else _ensure_utc(attempt.expires_at)
    )
    time_used_seconds = max(
        0,
        min(
            int(attempt.duration_seconds),
            int((submitted_utc - started_utc).total_seconds()),
        ),
    )

    retake_allowed = False
    if attempt.exam is not None and attempt.exam.status == "published":
        if attempt.exam.scheduled_start_at is not None:
            occ_info = build_fixed_scheduled_occurrence(
                attempt.exam, now_utc=current_utc
            )
            retake_allowed = bool(occ_info["is_past_practice"])
        elif attempt.exam.availability_type == "on_demand":
            retake_allowed = True
        elif attempt.occurrence_date is not None:
            from app.services.exams.exam_paper import has_dated_frozen_paper

            if has_dated_frozen_paper(db, attempt.exam.id, attempt.occurrence_date):
                config = get_daily_schedule_config(db)
                occ = resolve_daily_occurrence_for_date(
                    attempt.exam,
                    config,
                    attempt.occurrence_date.isoformat(),
                    serialized_mode=_serialize_exam_mode_summary(attempt),
                    now_utc=current_utc,
                    allow_past_with_paper=True,
                    db=db,
                )
                retake_allowed = bool(occ.get("is_past_practice"))

    return {
        "attempt_id": attempt.id,
        "exam_id": attempt.exam_id,
        "exam_slug": attempt.exam.slug if attempt.exam is not None else None,
        "exam_title": attempt.exam_title_snapshot or attempt.mode_name_snapshot,
        "exam_title_bn": (
            attempt.exam_title_bn_snapshot
            or attempt.exam_title_snapshot
            or attempt.mode_name_snapshot
        ),
        "availability_type": (
            attempt.exam.availability_type
            if attempt.exam is not None
            else ("daily_scheduled" if attempt.occurrence_date is not None else "on_demand")
        ),
        "occurrence_date": (
            attempt.occurrence_date.isoformat()
            if attempt.occurrence_date is not None
            else None
        ),
        "status": attempt.status,
        "submission_type": attempt.submission_type,
        "started_at": started_utc,
        "expires_at": _ensure_utc(attempt.expires_at),
        "submitted_at": submitted_utc,
        "time_used_seconds": time_used_seconds,
        "actual_question_count": int(attempt.actual_question_count),
        "answered_count": int(attempt.correct_count) + int(attempt.incorrect_count),
        "correct_count": int(attempt.correct_count),
        "incorrect_count": int(attempt.incorrect_count),
        "unanswered_count": int(attempt.unanswered_count),
        "total_score": float(_quantize_2dp(Decimal(attempt.total_score or 0))),
        "max_marks": float(_quantize_2dp(Decimal(attempt.max_marks))),
        "percentage": float(_quantize_2dp(Decimal(attempt.percentage or 0))),
        "passed": attempt.passed,
        "retake_allowed": retake_allowed,
        "exam_mode": _serialize_exam_mode_summary(attempt),
        "subject_breakdown": [
            {
                **row,
                "marks_obtained": float(_quantize_2dp(row["marks_obtained"])),
            }
            for row in subject_buckets.values()
        ],
        "topic_breakdown": [
            {
                **row,
                "marks_obtained": float(_quantize_2dp(row["marks_obtained"])),
            }
            for row in topic_buckets.values()
        ],
        "questions": review_questions,
    }


def list_user_exam_history(
    db: Session,
    user: User,
    *,
    page: int = 1,
    page_size: int = DEFAULT_EXAM_PAGE_SIZE,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Return authenticated user's permanent examination history, newest first."""
    if page < 1:
        raise ExamDomainError(
            "সঠিক পেজ নম্বর নির্বাচন করুন।",
            code="invalid_page",
            status_code=422,
        )
    if page_size < 1 or page_size > 20:
        raise ExamDomainError(
            "প্রতি পেজে সর্বোচ্চ ২০টি ইতিহাস দেখানো যাবে।",
            code="invalid_page_size",
            status_code=422,
        )

    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    if finalize_expired_attempts(db, user_id=user.id, now_utc=current_utc) > 0:
        db.commit()

    base_stmt = (
        select(ExamAttempt)
        .options(joinedload(ExamAttempt.exam))
        .where(
            ExamAttempt.user_id == user.id,
            ExamAttempt.status != "cancelled",
        )
    )
    total_items = int(
        db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    )
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    if total_items > 0 and page > total_pages:
        raise ExamDomainError(
            f"মোট {total_pages}টি পেজ রয়েছে।",
            code="page_out_of_range",
            status_code=404,
        )

    offset = (page - 1) * page_size
    attempts = list(
        db.scalars(
            base_stmt.order_by(
                ExamAttempt.started_at.desc(), ExamAttempt.created_at.desc()
            )
            .offset(offset)
            .limit(page_size)
        ).all()
    )

    items = [
        {
            "attempt_id": item.id,
            "exam_id": item.exam_id,
            "exam_slug": item.exam.slug if item.exam is not None else None,
            "exam_title": item.exam_title_snapshot or item.mode_name_snapshot,
            "exam_title_bn": (
                item.exam_title_bn_snapshot
                or item.exam_title_snapshot
                or item.mode_name_snapshot
            ),
            "mode_code": item.mode_code_snapshot,
            "mode_name": item.mode_name_snapshot,
            "occurrence_date": (
                item.occurrence_date.isoformat()
                if item.occurrence_date is not None
                else None
            ),
            "status": item.status,
            "submission_type": item.submission_type,
            "started_at": _ensure_utc(item.started_at),
            "expires_at": _ensure_utc(item.expires_at),
            "submitted_at": (
                _ensure_utc(item.submitted_at) if item.submitted_at else None
            ),
            "actual_question_count": int(item.actual_question_count),
            "correct_count": int(item.correct_count),
            "incorrect_count": int(item.incorrect_count),
            "unanswered_count": int(item.unanswered_count),
            "total_score": (
                float(_quantize_2dp(Decimal(item.total_score)))
                if item.total_score is not None
                else None
            ),
            "max_marks": float(_quantize_2dp(Decimal(item.max_marks))),
            "percentage": (
                float(_quantize_2dp(Decimal(item.percentage)))
                if item.percentage is not None
                else None
            ),
            "passed": item.passed,
        }
        for item in attempts
    ]

    return {
        "items": items,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
        "server_now": current_utc,
    }


def inspect_user_exam_context(
    db: Session,
    user: User,
    exam: Exam,
    *,
    occurrence_date: date | None = None,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Optional authenticated viewer state used on exam details page."""
    current_utc = _ensure_utc(now_utc or datetime.now(timezone.utc))
    if finalize_expired_attempts(db, user_id=user.id, now_utc=current_utc) > 0:
        db.commit()

    active_attempt = db.scalar(
        select(ExamAttempt).where(
            ExamAttempt.user_id == user.id,
            ExamAttempt.status == "in_progress",
        )
    )
    existing_occ_attempt: ExamAttempt | None = None
    existing_stmt = select(ExamAttempt).where(
        ExamAttempt.user_id == user.id,
        ExamAttempt.exam_id == exam.id,
        ExamAttempt.status.in_(FINAL_STATUSES),
    )
    if occurrence_date is not None:
        existing_stmt = existing_stmt.where(
            ExamAttempt.occurrence_date == occurrence_date
        )
    else:
        existing_stmt = existing_stmt.where(ExamAttempt.occurrence_date.is_(None))
    existing_occ_attempt = db.scalar(
        existing_stmt.order_by(ExamAttempt.submitted_at.desc().nullslast())
    )

    return {
        "active_attempt_id": active_attempt.id if active_attempt is not None else None,
        "active_attempt_same_exam": bool(
            active_attempt is not None
            and active_attempt.exam_id == exam.id
            and active_attempt.occurrence_date == occurrence_date
        ),
        "completed_occurrence_attempt_id": (
            existing_occ_attempt.id
            if existing_occ_attempt is not None and occurrence_date is not None
            else None
        ),
        "completed_attempt_id": (
            existing_occ_attempt.id if existing_occ_attempt is not None else None
        ),
    }
