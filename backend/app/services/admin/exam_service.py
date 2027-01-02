"""Administrator Examination catalogue, lifecycle, paper readiness, and paper editor."""

from __future__ import annotations

from datetime import date, datetime, timezone
import math
import re
from typing import Any
import uuid

from sqlalchemy import case, delete, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.examination import Exam, ExamAttempt, ExamMode, ExamQuestion
from app.models.question_bank import Question
from app.models.user import User
from app.services.admin.audit_service import AdminDomainError, record_admin_audit
from app.services.exams.exam_catalogue import serialize_exam_mode
from app.services.exams.exam_paper import (
    count_prepared_paper_questions,
    get_prepared_paper_rows,
    prepare_exam_paper,
)
from app.services.exams.exam_schedule import (
    ExamDomainError,
    get_daily_schedule_config,
    serialize_schedule_config,
)

_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
ALLOWED_EXAM_STATUSES: frozenset[str] = frozenset(
    {"draft", "published", "cancelled", "archived"}
)


def _validate_exam_slug(raw: str) -> str:
    cleaned = raw.strip().lower()
    if not cleaned or len(cleaned) > 120 or not _SLUG_RE.match(cleaned):
        raise AdminDomainError(
            "পরীক্ষার স্লাগ শুধুমাত্র ছোট হাতের ইংরেজি অক্ষর, সংখ্যা ও হাইফেন (-) দিয়ে লিখুন।",
            code="invalid_exam_slug",
            status_code=422,
        )
    return cleaned


def list_admin_exams(
    db: Session,
    *,
    q: str | None = None,
    mode_code: str | None = None,
    status: str | None = None,
    availability_type: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """Return exam overview KPIs, ExamModes list, and server-paginated exams."""
    overview_row = db.execute(
        select(
            func.count(Exam.id).label("total"),
            func.count(case((Exam.status == "published", Exam.id))).label("published"),
            func.count(case((Exam.status == "draft", Exam.id))).label("draft"),
            func.count(case((Exam.status == "cancelled", Exam.id))).label("cancelled"),
            func.count(case((Exam.status == "archived", Exam.id))).label("archived"),
        )
    ).one()
    total_attempts = int(db.scalar(select(func.count(ExamAttempt.id))) or 0)

    mode_dist_rows = db.execute(
        select(
            ExamMode.code,
            ExamMode.name_bn,
            func.count(Exam.id).label("exam_count"),
        )
        .outerjoin(Exam, Exam.exam_mode_id == ExamMode.id)
        .group_by(ExamMode.id, ExamMode.code, ExamMode.name_bn)
        .order_by(ExamMode.code.asc())
    ).all()

    modes = list(
        db.scalars(select(ExamMode).where(ExamMode.is_active.is_(True)).order_by(ExamMode.code.asc())).all()
    )

    stmt = select(Exam).options(joinedload(Exam.exam_mode)).join(
        ExamMode, ExamMode.id == Exam.exam_mode_id
    )
    count_stmt = select(func.count(Exam.id)).join(
        ExamMode, ExamMode.id == Exam.exam_mode_id
    )

    conditions = []
    if q and q.strip():
        pat = f"%{q.strip()}%"
        conditions.append(
            or_(
                Exam.title.ilike(pat),
                Exam.title_bn.ilike(pat),
                Exam.slug.ilike(pat),
                Exam.code.ilike(pat),
            )
        )
    if mode_code and mode_code.strip():
        conditions.append(ExamMode.code == mode_code.strip())
    if status and status.strip():
        conditions.append(Exam.status == status.strip())
    if availability_type and availability_type.strip():
        conditions.append(Exam.availability_type == availability_type.strip())

    for cond in conditions:
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total_items = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    offset = (page - 1) * page_size

    exams = list(
        db.scalars(
            stmt.order_by(Exam.created_at.desc()).offset(offset).limit(page_size)
        ).all()
    )
    exam_ids = [e.id for e in exams]

    # Single aggregate queries for undated paper question counts and attempt counts
    paper_counts: dict[uuid.UUID, int] = {}
    attempt_counts: dict[uuid.UUID, int] = {}
    if exam_ids:
        for eid, cnt in db.execute(
            select(ExamQuestion.exam_id, func.count(ExamQuestion.id))
            .where(
                ExamQuestion.exam_id.in_(exam_ids),
                ExamQuestion.occurrence_date.is_(None),
            )
            .group_by(ExamQuestion.exam_id)
        ).all():
            paper_counts[eid] = int(cnt or 0)

        for eid, cnt in db.execute(
            select(ExamAttempt.exam_id, func.count(ExamAttempt.id))
            .where(ExamAttempt.exam_id.in_(exam_ids))
            .group_by(ExamAttempt.exam_id)
        ).all():
            attempt_counts[eid] = int(cnt or 0)

    daily_cfg = serialize_schedule_config(get_daily_schedule_config(db))

    return {
        "overview": {
            "total_exams": int(overview_row.total or 0),
            "published_exams": int(overview_row.published or 0),
            "draft_exams": int(overview_row.draft or 0),
            "cancelled_exams": int(overview_row.cancelled or 0),
            "archived_exams": int(overview_row.archived or 0),
            "total_attempts": total_attempts,
            "mode_distribution": [
                {
                    "mode_code": row.code,
                    "mode_name_bn": row.name_bn,
                    "exam_count": int(row.exam_count or 0),
                }
                for row in mode_dist_rows
            ],
        },
        "exam_modes": [serialize_exam_mode(mode) for mode in modes],
        "daily_schedule_config": daily_cfg,
        "items": [
            {
                "id": e.id,
                "code": e.code,
                "slug": e.slug,
                "title": e.title,
                "title_bn": e.title_bn,
                "description": e.description,
                "availability_type": e.availability_type,
                "status": e.status,
                "published_at": e.published_at,
                "scheduled_start_at": e.scheduled_start_at,
                "question_count_override": e.question_count_override,
                "duration_seconds_override": e.duration_seconds_override,
                "paper_question_count": paper_counts.get(e.id, 0),
                "attempts_count": attempt_counts.get(e.id, 0),
                "created_at": e.created_at,
                "updated_at": e.updated_at,
                "exam_mode": serialize_exam_mode(e.exam_mode, exam=e),
            }
            for e in exams
        ],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
    }


def get_admin_exam_detail(
    db: Session,
    *,
    exam_id: uuid.UUID,
    occurrence_date: date | None = None,
) -> dict[str, Any]:
    """Return complete exam details, mode overrides, paper readiness, and ordered paper questions."""
    exam = db.scalar(
        select(Exam)
        .options(joinedload(Exam.exam_mode))
        .where(Exam.id == exam_id)
    )
    if exam is None or exam.exam_mode is None:
        raise AdminDomainError(
            "পরীক্ষাটি পাওয়া যায়নি।",
            code="exam_not_found",
            status_code=404,
        )

    eff_occ_date = (
        occurrence_date if exam.availability_type == "daily_scheduled" else None
    )
    paper_rows = get_prepared_paper_rows(db, exam, occurrence_date=eff_occ_date)
    actual_q_count = len(paper_rows)
    target_q_count = int(
        exam.question_count_override or exam.exam_mode.target_question_count
    )
    attempts_count = int(
        db.scalar(select(func.count(ExamAttempt.id)).where(ExamAttempt.exam_id == exam.id))
        or 0
    )
    completed_attempts_count = int(
        db.scalar(
            select(func.count(ExamAttempt.id)).where(
                ExamAttempt.exam_id == exam.id,
                ExamAttempt.status.in_(("submitted", "auto_submitted")),
            )
        )
        or 0
    )

    daily_cfg = (
        serialize_schedule_config(get_daily_schedule_config(db))
        if exam.availability_type == "daily_scheduled"
        else None
    )

    return {
        "exam": {
            "id": exam.id,
            "code": exam.code,
            "slug": exam.slug,
            "title": exam.title,
            "title_bn": exam.title_bn,
            "description": exam.description,
            "availability_type": exam.availability_type,
            "status": exam.status,
            "published_at": exam.published_at,
            "scheduled_start_at": exam.scheduled_start_at,
            "question_count_override": exam.question_count_override,
            "duration_seconds_override": exam.duration_seconds_override,
            "paper_question_count": actual_q_count,
            "attempts_count": attempts_count,
            "created_at": exam.created_at,
            "updated_at": exam.updated_at,
            "exam_mode": serialize_exam_mode(exam.exam_mode, exam=exam),
        },
        "paper_ready": actual_q_count > 0,
        "actual_question_count": actual_q_count,
        "target_question_count": target_q_count,
        "completed_attempts_count": completed_attempts_count,
        "occurrence_date": eff_occ_date.isoformat() if eff_occ_date is not None else None,
        "daily_schedule_config": daily_cfg,
        "paper_questions": [
            {
                "exam_question_id": row.id,
                "question_id": row.question_id,
                "position": row.position,
                "occurrence_date": row.occurrence_date.isoformat()
                if row.occurrence_date
                else None,
                "question_text": row.question.question_text if row.question else "",
                "subject_name": (
                    row.question.subject.name_bn or row.question.subject.name
                    if row.question and row.question.subject
                    else None
                ),
                "topic_name": (
                    row.question.topic.name_bn or row.question.topic.name
                    if row.question and row.question.topic
                    else None
                ),
                "correct_option": row.question.correct_option if row.question else None,
                "is_active": row.question.is_active if row.question else False,
            }
            for row in paper_rows
        ],
    }


def create_admin_exam(
    db: Session,
    *,
    actor: User,
    code: str,
    slug: str,
    title: str,
    title_bn: str,
    description: str,
    mode_code: str,
    availability_type: str,
    question_count_override: int | None = None,
    duration_seconds_override: int | None = None,
    scheduled_start_at: datetime | None = None,
) -> dict[str, Any]:
    """Create a new draft exam cleanly, validating uniqueness and overrides."""
    mode = db.scalar(
        select(ExamMode).where(
            ExamMode.code == mode_code.strip(),
            ExamMode.is_active.is_(True),
        )
    )
    if mode is None:
        raise AdminDomainError(
            "নির্বাচিত পরীক্ষার মোড পাওয়া যায়নি।",
            code="exam_mode_not_found",
            status_code=404,
        )

    if availability_type not in {"daily_scheduled", "on_demand"}:
        raise AdminDomainError(
            "অবৈধ পরীক্ষার প্রাপ্যতা ধরন দেওয়া হয়েছে।",
            code="invalid_availability_type",
            status_code=422,
        )

    norm_slug = _validate_exam_slug(slug)
    clean_code = code.strip()
    if not clean_code or len(clean_code) > 80:
        raise AdminDomainError(
            "পরীক্ষার কোড ১ থেকে ৮০ অক্ষরের মধ্যে হতে হবে।",
            code="invalid_exam_code",
            status_code=422,
        )

    if db.scalar(select(Exam.id).where(func.lower(Exam.slug) == norm_slug)) is not None:
        raise AdminDomainError(
            "এই স্লাগটি ইতিমধ্যেই অন্য পরীক্ষার জন্য ব্যবহৃত হচ্ছে।",
            code="duplicate_exam_slug",
            status_code=409,
        )
    if db.scalar(select(Exam.id).where(func.lower(Exam.code) == clean_code.lower())) is not None:
        raise AdminDomainError(
            "এই কোডটি ইতিমধ্যেই অন্য পরীক্ষার জন্য ব্যবহৃত হচ্ছে।",
            code="duplicate_exam_code",
            status_code=409,
        )

    if question_count_override is not None and question_count_override <= 0:
        raise AdminDomainError(
            "প্রশ্ন সংখ্যা অবশ্যই শূন্যের চেয়ে বেশি হতে হবে।",
            code="invalid_question_count",
            status_code=422,
        )
    if duration_seconds_override is not None and duration_seconds_override < 60:
        raise AdminDomainError(
            "পরীক্ষার সময়সীমা কমপক্ষে ৬০ সেকেন্ড হতে হবে।",
            code="invalid_duration_seconds",
            status_code=422,
        )

    exam = Exam(
        code=clean_code,
        slug=norm_slug,
        title=title.strip(),
        title_bn=title_bn.strip(),
        description=description.strip(),
        exam_mode_id=mode.id,
        availability_type=availability_type,
        status="draft",
        published_at=None,
        scheduled_start_at=scheduled_start_at,
        question_count_override=question_count_override,
        duration_seconds_override=duration_seconds_override,
        created_by=actor.id,
    )
    db.add(exam)
    db.flush()

    record_admin_audit(
        db,
        actor=actor,
        action="exam_created",
        entity_type="exam",
        entity_id=exam.id,
        details={
            "slug": exam.slug,
            "mode_code": mode.code,
            "availability_type": availability_type,
            "status": "draft",
        },
    )
    db.commit()
    return get_admin_exam_detail(db, exam_id=exam.id)


def update_admin_exam(
    db: Session,
    *,
    actor: User,
    exam_id: uuid.UUID,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Update exam metadata or lifecycle status while requiring a ready paper before publishing."""
    exam = db.scalar(
        select(Exam).options(joinedload(Exam.exam_mode)).where(Exam.id == exam_id)
    )
    if exam is None:
        raise AdminDomainError(
            "পরীক্ষাটি পাওয়া যায়নি।",
            code="exam_not_found",
            status_code=404,
        )

    changes: dict[str, Any] = {}
    if "slug" in payload and payload["slug"] is not None:
        norm_slug = _validate_exam_slug(payload["slug"])
        if norm_slug != exam.slug:
            conflict = db.scalar(
                select(Exam.id).where(
                    func.lower(Exam.slug) == norm_slug, Exam.id != exam.id
                )
            )
            if conflict is not None:
                raise AdminDomainError(
                    "এই স্লাগটি ইতিমধ্যেই অন্য পরীক্ষার জন্য ব্যবহৃত হচ্ছে।",
                    code="duplicate_exam_slug",
                    status_code=409,
                )
            exam.slug = norm_slug
            changes["slug"] = norm_slug

    if "mode_code" in payload and payload["mode_code"] is not None:
        mode = db.scalar(
            select(ExamMode).where(
                ExamMode.code == str(payload["mode_code"]).strip(),
                ExamMode.is_active.is_(True),
            )
        )
        if mode is None:
            raise AdminDomainError(
                "নির্বাচিত পরীক্ষার মোড পাওয়া যায়নি।",
                code="exam_mode_not_found",
                status_code=404,
            )
        if exam.exam_mode_id != mode.id:
            exam.exam_mode_id = mode.id
            changes["mode_code"] = mode.code

    if "availability_type" in payload and payload["availability_type"] is not None:
        avail = str(payload["availability_type"])
        if avail not in {"daily_scheduled", "on_demand"}:
            raise AdminDomainError(
                "অবৈধ পরীক্ষার প্রাপ্যতা ধরন।",
                code="invalid_availability_type",
                status_code=422,
            )
        if exam.availability_type != avail:
            exam.availability_type = avail
            changes["availability_type"] = avail

    for text_field in ("title", "title_bn", "description"):
        if text_field in payload and payload[text_field] is not None:
            val = str(payload[text_field]).strip()
            if val and getattr(exam, text_field) != val:
                setattr(exam, text_field, val)
                changes[text_field] = val

    if "question_count_override" in payload:
        q_ov = payload["question_count_override"]
        if q_ov is not None and int(q_ov) <= 0:
            raise AdminDomainError(
                "প্রশ্ন সংখ্যা অবশ্যই শূন্যের চেয়ে বেশি হতে হবে।",
                code="invalid_question_count",
                status_code=422,
            )
        exam.question_count_override = int(q_ov) if q_ov is not None else None
        changes["question_count_override"] = exam.question_count_override

    if "duration_seconds_override" in payload:
        d_ov = payload["duration_seconds_override"]
        if d_ov is not None and int(d_ov) < 60:
            raise AdminDomainError(
                "পরীক্ষার সময়সীমা কমপক্ষে ৬০ সেকেন্ড হতে হবে।",
                code="invalid_duration_seconds",
                status_code=422,
            )
        exam.duration_seconds_override = int(d_ov) if d_ov is not None else None
        changes["duration_seconds_override"] = exam.duration_seconds_override

    if "scheduled_start_at" in payload:
        exam.scheduled_start_at = payload["scheduled_start_at"]
        changes["scheduled_start_at"] = (
            payload["scheduled_start_at"].isoformat()
            if payload["scheduled_start_at"] is not None
            else None
        )

    audit_action = "exam_updated"
    if "status" in payload and payload["status"] is not None:
        new_status = str(payload["status"]).strip()
        if new_status not in ALLOWED_EXAM_STATUSES:
            raise AdminDomainError(
                "অবৈধ পরীক্ষার স্ট্যাটাস।",
                code="invalid_exam_status",
                status_code=422,
            )
        if new_status != exam.status:
            if new_status == "published":
                prepared_cnt = count_prepared_paper_questions(db, exam)
                if prepared_cnt <= 0:
                    raise AdminDomainError(
                        "প্রশ্নপত্র প্রস্তুত না করে পরীক্ষা প্রকাশ করা যাবে না।",
                        code="exam_paper_not_ready",
                        status_code=422,
                    )
                if exam.published_at is None:
                    exam.published_at = datetime.now(timezone.utc)
                audit_action = "exam_published"
            elif new_status == "cancelled":
                audit_action = "exam_cancelled"
            elif new_status == "archived":
                audit_action = "exam_archived"
            exam.status = new_status
            changes["status"] = new_status

    record_admin_audit(
        db,
        actor=actor,
        action=audit_action,
        entity_type="exam",
        entity_id=exam.id,
        details=changes,
    )
    db.commit()
    return get_admin_exam_detail(db, exam_id=exam.id)


def prepare_admin_exam_paper(
    db: Session,
    *,
    actor: User,
    exam_id: uuid.UUID,
    occurrence_date: date | None = None,
) -> dict[str, Any]:
    """Generate a prepared frozen question paper using existing prepare_exam_paper helper."""
    exam = db.get(Exam, exam_id)
    if exam is None:
        raise AdminDomainError(
            "পরীক্ষাটি পাওয়া যায়নি।",
            code="exam_not_found",
            status_code=404,
        )

    eff_occ = occurrence_date if exam.availability_type == "daily_scheduled" else None
    try:
        result = prepare_exam_paper(db, exam.slug, occurrence_date=eff_occ)
    except ExamDomainError as exc:
        raise AdminDomainError(
            exc.message, code=exc.code, status_code=exc.status_code
        ) from exc

    record_admin_audit(
        db,
        actor=actor,
        action="exam_paper_prepared",
        entity_type="exam",
        entity_id=exam.id,
        details={
            "created": result.created,
            "question_count": result.question_count,
            "occurrence_date": eff_occ.isoformat() if eff_occ else None,
        },
    )
    db.commit()
    return get_admin_exam_detail(db, exam_id=exam.id, occurrence_date=eff_occ)


def update_admin_exam_paper_questions(
    db: Session,
    *,
    actor: User,
    exam_id: uuid.UUID,
    question_ids: list[uuid.UUID],
    occurrence_date: date | None = None,
) -> dict[str, Any]:
    """Replace undated (or specific occurrence) ExamQuestion entries safely without altering historical attempts."""
    exam = db.get(Exam, exam_id)
    if exam is None:
        raise AdminDomainError(
            "পরীক্ষাটি পাওয়া যায়নি।",
            code="exam_not_found",
            status_code=404,
        )

    eff_occ = occurrence_date if exam.availability_type == "daily_scheduled" else None
    deduped_ids: list[uuid.UUID] = []
    seen: set[uuid.UUID] = set()
    for qid in question_ids:
        if qid not in seen:
            seen.add(qid)
            deduped_ids.append(qid)

    if deduped_ids:
        found_active_ids = set(
            db.scalars(
                select(Question.id).where(
                    Question.id.in_(deduped_ids),
                    Question.is_active.is_(True),
                )
            ).all()
        )
        if len(found_active_ids) != len(deduped_ids):
            raise AdminDomainError(
                "তালিকায় থাকা এক বা একাধিক প্রশ্ন পাওয়া যায়নি বা নিষ্ক্রিয়।",
                code="invalid_paper_questions",
                status_code=422,
            )

    if not deduped_ids and exam.status == "published":
        raise AdminDomainError(
            "প্রকাশিত পরীক্ষার প্রশ্নপত্র সম্পূর্ণ খালি রাখা যাবে না।",
            code="cannot_empty_published_paper",
            status_code=422,
        )

    del_stmt = delete(ExamQuestion).where(ExamQuestion.exam_id == exam.id)
    if eff_occ is not None:
        del_stmt = del_stmt.where(ExamQuestion.occurrence_date == eff_occ)
    else:
        del_stmt = del_stmt.where(ExamQuestion.occurrence_date.is_(None))
    db.execute(del_stmt)
    db.flush()

    for pos, qid in enumerate(deduped_ids, start=1):
        db.add(
            ExamQuestion(
                exam_id=exam.id,
                question_id=qid,
                occurrence_date=eff_occ,
                position=pos,
            )
        )

    record_admin_audit(
        db,
        actor=actor,
        action="exam_paper_updated",
        entity_type="exam",
        entity_id=exam.id,
        details={
            "question_count": len(deduped_ids),
            "occurrence_date": eff_occ.isoformat() if eff_occ else None,
        },
    )
    db.commit()
    return get_admin_exam_detail(db, exam_id=exam.id, occurrence_date=eff_occ)
