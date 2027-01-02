"""Administrator Question Bank management (subjects, topics, questions, and CSV imports)."""

from __future__ import annotations

import math
from pathlib import Path
import re
import tempfile
from typing import Any, Literal
import uuid

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.examination import ExamAttemptQuestion
from app.models.learning import MistakeVaultItem
from app.models.question_bank import Question, QuestionImportBatch, Subject, Topic
from app.models.user import User
from app.seed.import_questions import (
    compute_question_content_hash,
    import_questions_from_csv,
    normalize_text_nfc,
)
from app.services.admin.audit_service import AdminDomainError, record_admin_audit

MAX_CSV_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB bounded server-side limit
_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
VALID_OPTIONS: frozenset[str] = frozenset({"A", "B", "C", "D"})


def _validate_slug(raw_slug: str) -> str:
    cleaned = raw_slug.strip().lower()
    if not cleaned or len(cleaned) > 150 or not _SLUG_RE.match(cleaned):
        raise AdminDomainError(
            "স্লাগ শুধুমাত্র ছোট হাতের ইংরেজি অক্ষর, সংখ্যা ও হাইফেন (-) ব্যবহার করে লিখুন।",
            code="invalid_slug",
            status_code=422,
        )
    return cleaned


def _detect_language(question_text: str) -> str:
    return "bn" if re.search(r"[\u0980-\u09FF]", question_text) else "en"


def _serialize_import_batch(batch: QuestionImportBatch) -> dict[str, Any]:
    return {
        "id": batch.id,
        "filename": batch.filename,
        "file_checksum": batch.file_checksum,
        "source_key": batch.source_key,
        "total_rows": batch.total_rows,
        "inserted_rows": batch.inserted_rows,
        "updated_rows": batch.updated_rows,
        "skipped_rows": batch.skipped_rows,
        "failed_rows": batch.failed_rows,
        "status": batch.status,
        "error_summary": batch.error_summary,
        "uploaded_by": batch.uploaded_by,
        "uploader_name": batch.uploader.full_name if batch.uploader is not None else None,
        "created_at": batch.created_at,
    }


def get_question_bank_overview(db: Session) -> dict[str, Any]:
    """Return Question Bank counts, per-subject breakdown, and recent CSV import batches."""
    q_counts = db.execute(
        select(
            func.count(case((Question.is_active.is_(True), Question.id))).label("active"),
            func.count(case((Question.is_active.is_(False), Question.id))).label("inactive"),
        )
    ).one()
    sub_counts = db.execute(
        select(
            func.count(Subject.id).label("total"),
            func.count(case((Subject.is_active.is_(True), Subject.id))).label("active"),
        )
    ).one()
    topic_counts = db.execute(
        select(
            func.count(Topic.id).label("total"),
            func.count(case((Topic.is_active.is_(True), Topic.id))).label("active"),
        )
    ).one()
    import_batches_count = int(
        db.scalar(select(func.count(QuestionImportBatch.id))) or 0
    )

    topic_sq = (
        select(
            Topic.subject_id,
            func.count(Topic.id).label("topic_count"),
        )
        .group_by(Topic.subject_id)
        .subquery()
    )
    q_sq = (
        select(
            Question.subject_id,
            func.count(case((Question.is_active.is_(True), Question.id))).label(
                "active_questions"
            ),
            func.count(case((Question.is_active.is_(False), Question.id))).label(
                "inactive_questions"
            ),
            func.count(Question.id).label("total_questions"),
        )
        .group_by(Question.subject_id)
        .subquery()
    )

    subject_rows = db.execute(
        select(
            Subject,
            func.coalesce(topic_sq.c.topic_count, 0).label("topic_count"),
            func.coalesce(q_sq.c.active_questions, 0).label("active_questions"),
            func.coalesce(q_sq.c.inactive_questions, 0).label("inactive_questions"),
            func.coalesce(q_sq.c.total_questions, 0).label("total_questions"),
        )
        .outerjoin(topic_sq, topic_sq.c.subject_id == Subject.id)
        .outerjoin(q_sq, q_sq.c.subject_id == Subject.id)
        .order_by(Subject.display_order.asc(), Subject.name.asc())
    ).all()

    recent_imports = list(
        db.scalars(
            select(QuestionImportBatch)
            .options(joinedload(QuestionImportBatch.uploader))
            .order_by(QuestionImportBatch.created_at.desc())
            .limit(10)
        ).all()
    )

    return {
        "active_questions": int(q_counts.active or 0),
        "inactive_questions": int(q_counts.inactive or 0),
        "total_subjects": int(sub_counts.total or 0),
        "active_subjects": int(sub_counts.active or 0),
        "total_topics": int(topic_counts.total or 0),
        "active_topics": int(topic_counts.active or 0),
        "import_batches_count": import_batches_count,
        "subjects_breakdown": [
            {
                "id": row.Subject.id,
                "name": row.Subject.name,
                "name_bn": row.Subject.name_bn,
                "slug": row.Subject.slug,
                "display_order": row.Subject.display_order,
                "is_active": row.Subject.is_active,
                "topic_count": int(row.topic_count or 0),
                "active_questions": int(row.active_questions or 0),
                "inactive_questions": int(row.inactive_questions or 0),
                "total_questions": int(row.total_questions or 0),
            }
            for row in subject_rows
        ],
        "recent_imports": [_serialize_import_batch(batch) for batch in recent_imports],
    }


def list_subjects(
    db: Session,
    *,
    q: str | None = None,
    is_active: bool | None = None,
) -> list[dict[str, Any]]:
    """List subjects with topic and question counts, optional search and status filter."""
    topic_sq = (
        select(
            Topic.subject_id,
            func.count(Topic.id).label("topic_count"),
        )
        .group_by(Topic.subject_id)
        .subquery()
    )
    q_sq = (
        select(
            Question.subject_id,
            func.count(case((Question.is_active.is_(True), Question.id))).label(
                "active_questions"
            ),
            func.count(Question.id).label("total_questions"),
        )
        .group_by(Question.subject_id)
        .subquery()
    )

    stmt = (
        select(
            Subject,
            func.coalesce(topic_sq.c.topic_count, 0).label("topic_count"),
            func.coalesce(q_sq.c.active_questions, 0).label("active_questions"),
            func.coalesce(q_sq.c.total_questions, 0).label("total_questions"),
        )
        .outerjoin(topic_sq, topic_sq.c.subject_id == Subject.id)
        .outerjoin(q_sq, q_sq.c.subject_id == Subject.id)
    )
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Subject.name.ilike(pat),
                Subject.name_bn.ilike(pat),
                Subject.slug.ilike(pat),
            )
        )
    if is_active is not None:
        stmt = stmt.where(Subject.is_active.is_(is_active))

    rows = db.execute(
        stmt.order_by(Subject.display_order.asc(), Subject.name.asc())
    ).all()

    return [
        {
            "id": row.Subject.id,
            "name": row.Subject.name,
            "name_bn": row.Subject.name_bn,
            "slug": row.Subject.slug,
            "display_order": row.Subject.display_order,
            "is_active": row.Subject.is_active,
            "topic_count": int(row.topic_count or 0),
            "active_questions": int(row.active_questions or 0),
            "total_questions": int(row.total_questions or 0),
            "created_at": row.Subject.created_at,
            "updated_at": row.Subject.updated_at,
        }
        for row in rows
    ]


def create_subject(
    db: Session,
    *,
    actor: User,
    name: str,
    name_bn: str | None,
    slug: str,
    display_order: int = 0,
    is_active: bool = True,
) -> dict[str, Any]:
    """Create a new Subject validating slug uniqueness and logging audit entry."""
    norm_slug = _validate_slug(slug)
    existing = db.scalar(
        select(Subject).where(func.lower(Subject.slug) == norm_slug)
    )
    if existing is not None:
        raise AdminDomainError(
            "এই স্লাগটি ইতিমধ্যেই অন্য বিষয়ের জন্য ব্যবহৃত হচ্ছে।",
            code="duplicate_subject_slug",
            status_code=409,
        )

    subject = Subject(
        name=name.strip(),
        name_bn=name_bn.strip() if name_bn and name_bn.strip() else None,
        slug=norm_slug,
        display_order=int(display_order),
        is_active=bool(is_active),
    )
    db.add(subject)
    db.flush()

    record_admin_audit(
        db,
        actor=actor,
        action="subject_created",
        entity_type="subject",
        entity_id=subject.id,
        details={"slug": subject.slug, "name": subject.name, "is_active": subject.is_active},
    )
    db.commit()
    return next(item for item in list_subjects(db) if item["id"] == subject.id)


def update_subject(
    db: Session,
    *,
    actor: User,
    subject_id: uuid.UUID,
    name: str | None = None,
    name_bn: str | None = None,
    slug: str | None = None,
    display_order: int | None = None,
    is_active: bool | None = None,
) -> dict[str, Any]:
    """Update Subject metadata or active flag cleanly."""
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise AdminDomainError(
            "বিষয়টি পাওয়া যায়নি।",
            code="subject_not_found",
            status_code=404,
        )

    changes: dict[str, Any] = {}
    if slug is not None:
        norm_slug = _validate_slug(slug)
        conflict = db.scalar(
            select(Subject.id).where(
                func.lower(Subject.slug) == norm_slug,
                Subject.id != subject.id,
            )
        )
        if conflict is not None:
            raise AdminDomainError(
                "এই স্লাগটি ইতিমধ্যেই অন্য বিষয়ের জন্য ব্যবহৃত হচ্ছে।",
                code="duplicate_subject_slug",
                status_code=409,
            )
        if subject.slug != norm_slug:
            changes["slug"] = norm_slug
            subject.slug = norm_slug

    if name is not None and name.strip() and subject.name != name.strip():
        subject.name = name.strip()
        changes["name"] = subject.name
    if name_bn is not None:
        cleaned_bn = name_bn.strip() if name_bn.strip() else None
        if subject.name_bn != cleaned_bn:
            subject.name_bn = cleaned_bn
            changes["name_bn"] = cleaned_bn
    if display_order is not None and subject.display_order != int(display_order):
        subject.display_order = int(display_order)
        changes["display_order"] = subject.display_order
    if is_active is not None and subject.is_active != bool(is_active):
        subject.is_active = bool(is_active)
        changes["is_active"] = subject.is_active

    record_admin_audit(
        db,
        actor=actor,
        action="subject_updated",
        entity_type="subject",
        entity_id=subject.id,
        details=changes,
    )
    db.commit()
    return next(item for item in list_subjects(db) if item["id"] == subject.id)


def list_topics(
    db: Session,
    *,
    subject_id: uuid.UUID | None = None,
    q: str | None = None,
    is_active: bool | None = None,
) -> list[dict[str, Any]]:
    """List topics with parent subject names and question counts."""
    q_sq = (
        select(
            Question.topic_id,
            func.count(case((Question.is_active.is_(True), Question.id))).label(
                "active_questions"
            ),
            func.count(Question.id).label("total_questions"),
        )
        .group_by(Question.topic_id)
        .subquery()
    )

    stmt = (
        select(
            Topic,
            Subject.name.label("subject_name"),
            Subject.name_bn.label("subject_name_bn"),
            func.coalesce(q_sq.c.active_questions, 0).label("active_questions"),
            func.coalesce(q_sq.c.total_questions, 0).label("total_questions"),
        )
        .join(Subject, Subject.id == Topic.subject_id)
        .outerjoin(q_sq, q_sq.c.topic_id == Topic.id)
    )
    if subject_id is not None:
        stmt = stmt.where(Topic.subject_id == subject_id)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Topic.name.ilike(pat),
                Topic.name_bn.ilike(pat),
                Topic.slug.ilike(pat),
            )
        )
    if is_active is not None:
        stmt = stmt.where(Topic.is_active.is_(is_active))

    rows = db.execute(
        stmt.order_by(Subject.display_order.asc(), Topic.name.asc())
    ).all()

    return [
        {
            "id": row.Topic.id,
            "subject_id": row.Topic.subject_id,
            "subject_name": row.subject_name,
            "subject_name_bn": row.subject_name_bn,
            "name": row.Topic.name,
            "name_bn": row.Topic.name_bn,
            "slug": row.Topic.slug,
            "is_active": row.Topic.is_active,
            "active_questions": int(row.active_questions or 0),
            "total_questions": int(row.total_questions or 0),
            "created_at": row.Topic.created_at,
            "updated_at": row.Topic.updated_at,
        }
        for row in rows
    ]


def create_topic(
    db: Session,
    *,
    actor: User,
    subject_id: uuid.UUID,
    name: str,
    name_bn: str | None,
    slug: str,
    is_active: bool = True,
) -> dict[str, Any]:
    """Create a Topic attached to a verified Subject with unique (subject_id, slug)."""
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise AdminDomainError(
            "নির্বাচিত বিষয়টি পাওয়া যায়নি।",
            code="subject_not_found",
            status_code=404,
        )

    norm_slug = _validate_slug(slug)
    conflict = db.scalar(
        select(Topic.id).where(
            Topic.subject_id == subject_id,
            func.lower(Topic.slug) == norm_slug,
        )
    )
    if conflict is not None:
        raise AdminDomainError(
            "এই বিষয়ে নির্বাচিত স্লাগটি ইতিমধ্যেই ব্যবহৃত হচ্ছে।",
            code="duplicate_topic_slug",
            status_code=409,
        )

    topic = Topic(
        subject_id=subject_id,
        name=name.strip(),
        name_bn=name_bn.strip() if name_bn and name_bn.strip() else None,
        slug=norm_slug,
        is_active=bool(is_active),
    )
    db.add(topic)
    db.flush()

    record_admin_audit(
        db,
        actor=actor,
        action="topic_created",
        entity_type="topic",
        entity_id=topic.id,
        details={
            "subject_id": str(subject_id),
            "slug": topic.slug,
            "name": topic.name,
        },
    )
    db.commit()
    return next(item for item in list_topics(db, subject_id=subject_id) if item["id"] == topic.id)


def update_topic(
    db: Session,
    *,
    actor: User,
    topic_id: uuid.UUID,
    subject_id: uuid.UUID | None = None,
    name: str | None = None,
    name_bn: str | None = None,
    slug: str | None = None,
    is_active: bool | None = None,
) -> dict[str, Any]:
    """Update Topic fields while protecting dependent questions when changing subject."""
    topic = db.get(Topic, topic_id)
    if topic is None:
        raise AdminDomainError(
            "টপিকটি পাওয়া যায়নি।",
            code="topic_not_found",
            status_code=404,
        )

    target_subject_id = subject_id if subject_id is not None else topic.subject_id
    if target_subject_id != topic.subject_id:
        target_subject = db.get(Subject, target_subject_id)
        if target_subject is None:
            raise AdminDomainError(
                "নির্বাচিত নতুন বিষয়টি পাওয়া যায়নি।",
                code="subject_not_found",
                status_code=404,
            )
        linked_questions = int(
            db.scalar(
                select(func.count(Question.id)).where(Question.topic_id == topic.id)
            )
            or 0
        )
        if linked_questions > 0:
            raise AdminDomainError(
                "এই টপিকের অধীনে ইতিমধ্যেই প্রশ্ন রয়েছে; বিষয় পরিবর্তন করা যাবে না।",
                code="topic_has_questions_cannot_move_subject",
                status_code=409,
            )

    target_slug = _validate_slug(slug) if slug is not None else topic.slug
    if target_slug != topic.slug or target_subject_id != topic.subject_id:
        conflict = db.scalar(
            select(Topic.id).where(
                Topic.subject_id == target_subject_id,
                func.lower(Topic.slug) == target_slug,
                Topic.id != topic.id,
            )
        )
        if conflict is not None:
            raise AdminDomainError(
                "এই বিষয়ে নির্বাচিত স্লাগটি ইতিমধ্যেই ব্যবহৃত হচ্ছে।",
                code="duplicate_topic_slug",
                status_code=409,
            )

    changes: dict[str, Any] = {}
    if topic.subject_id != target_subject_id:
        topic.subject_id = target_subject_id
        changes["subject_id"] = str(target_subject_id)
    if topic.slug != target_slug:
        topic.slug = target_slug
        changes["slug"] = target_slug
    if name is not None and name.strip() and topic.name != name.strip():
        topic.name = name.strip()
        changes["name"] = topic.name
    if name_bn is not None:
        cleaned_bn = name_bn.strip() if name_bn.strip() else None
        if topic.name_bn != cleaned_bn:
            topic.name_bn = cleaned_bn
            changes["name_bn"] = cleaned_bn
    if is_active is not None and topic.is_active != bool(is_active):
        topic.is_active = bool(is_active)
        changes["is_active"] = topic.is_active

    record_admin_audit(
        db,
        actor=actor,
        action="topic_updated",
        entity_type="topic",
        entity_id=topic.id,
        details=changes,
    )
    db.commit()
    return next(item for item in list_topics(db) if item["id"] == topic.id)


def _serialize_question(
    q: Question,
    *,
    attempt_snapshots_count: int = 0,
    mistake_snapshots_count: int = 0,
) -> dict[str, Any]:
    return {
        "id": q.id,
        "subject_id": q.subject_id,
        "subject_name": q.subject.name if q.subject else None,
        "subject_name_bn": q.subject.name_bn if q.subject else None,
        "topic_id": q.topic_id,
        "topic_name": q.topic.name if q.topic else None,
        "topic_name_bn": q.topic.name_bn if q.topic else None,
        "question_number": q.question_number,
        "question_text": q.question_text,
        "option_a": q.option_a,
        "option_b": q.option_b,
        "option_c": q.option_c,
        "option_d": q.option_d,
        "correct_option": q.correct_option,
        "explanation": q.explanation,
        "language": q.language,
        "difficulty": q.difficulty,
        "exam_name": q.exam_name,
        "exam_year": q.exam_year,
        "question_type": q.question_type,
        "is_active": q.is_active,
        "source_key": q.source_key,
        "import_batch_id": q.import_batch_id,
        "created_at": q.created_at,
        "updated_at": q.updated_at,
        "historical_attempt_snapshots": attempt_snapshots_count,
        "mistake_vault_snapshots": mistake_snapshots_count,
    }


def list_questions(
    db: Session,
    *,
    q: str | None = None,
    subject_id: uuid.UUID | None = None,
    topic_id: uuid.UUID | None = None,
    exam_name: str | None = None,
    exam_year: int | None = None,
    difficulty: str | None = None,
    is_active: bool | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """Return server-filtered, paginated Question records."""
    stmt = select(Question).options(
        joinedload(Question.subject),
        joinedload(Question.topic),
    )
    count_stmt = select(func.count(Question.id))

    conditions = []
    if q and q.strip():
        pat = f"%{q.strip()}%"
        conditions.append(
            or_(
                Question.question_text.ilike(pat),
                Question.option_a.ilike(pat),
                Question.option_b.ilike(pat),
                Question.option_c.ilike(pat),
                Question.option_d.ilike(pat),
                Question.explanation.ilike(pat),
            )
        )
    if subject_id is not None:
        conditions.append(Question.subject_id == subject_id)
    if topic_id is not None:
        conditions.append(Question.topic_id == topic_id)
    if exam_name and exam_name.strip():
        conditions.append(Question.exam_name.ilike(f"%{exam_name.strip()}%"))
    if exam_year is not None:
        conditions.append(Question.exam_year == exam_year)
    if difficulty and difficulty.strip():
        conditions.append(Question.difficulty == difficulty.strip())
    if is_active is not None:
        conditions.append(Question.is_active.is_(is_active))

    for cond in conditions:
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total_items = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    offset = (page - 1) * page_size

    rows = list(
        db.scalars(
            stmt.order_by(Question.subject_id.asc(), Question.question_number.asc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )

    return {
        "items": [_serialize_question(item) for item in rows],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
    }


def get_question_detail(db: Session, *, question_id: uuid.UUID) -> dict[str, Any]:
    """Return full question details along with immutable historical snapshot counts."""
    q = db.scalar(
        select(Question)
        .options(joinedload(Question.subject), joinedload(Question.topic))
        .where(Question.id == question_id)
    )
    if q is None:
        raise AdminDomainError(
            "প্রশ্নটি পাওয়া যায়নি।",
            code="question_not_found",
            status_code=404,
        )

    att_cnt = int(
        db.scalar(
            select(func.count(ExamAttemptQuestion.id)).where(
                ExamAttemptQuestion.question_id == q.id
            )
        )
        or 0
    )
    mv_cnt = int(
        db.scalar(
            select(func.count(MistakeVaultItem.id)).where(
                MistakeVaultItem.question_id == q.id
            )
        )
        or 0
    )
    return _serialize_question(
        q,
        attempt_snapshots_count=att_cnt,
        mistake_snapshots_count=mv_cnt,
    )


def _validate_question_fields(
    db: Session,
    *,
    subject_id: uuid.UUID,
    topic_id: uuid.UUID,
    option_a: str,
    option_b: str,
    option_c: str,
    option_d: str,
    correct_option: str,
) -> tuple[Subject, Topic, str]:
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise AdminDomainError(
            "নির্বাচিত বিষয়টি পাওয়া যায়নি।",
            code="subject_not_found",
            status_code=404,
        )
    topic = db.get(Topic, topic_id)
    if topic is None:
        raise AdminDomainError(
            "নির্বাচিত টপিকটি পাওয়া যায়নি।",
            code="topic_not_found",
            status_code=404,
        )
    if topic.subject_id != subject.id:
        raise AdminDomainError(
            "নির্বাচিত টপিকটি নির্বাচিত বিষয়ের অন্তর্ভুক্ত নয়।",
            code="topic_subject_mismatch",
            status_code=422,
        )

    normalized_answer = correct_option.strip().upper()
    if normalized_answer not in VALID_OPTIONS:
        raise AdminDomainError(
            "সঠিক উত্তর অবশ্যই A, B, C অথবা D হতে হবে।",
            code="invalid_correct_option",
            status_code=422,
        )
    opts = {
        "A": option_a.strip(),
        "B": option_b.strip(),
        "C": option_c.strip(),
        "D": option_d.strip(),
    }
    if any(not val for val in opts.values()):
        raise AdminDomainError(
            "প্রশ্নের চারটি অপশনই পূরণ করা বাধ্যতামূলক।",
            code="empty_question_option",
            status_code=422,
        )
    return subject, topic, normalized_answer


def create_question(
    db: Session,
    *,
    actor: User,
    subject_id: uuid.UUID,
    topic_id: uuid.UUID,
    question_number: int | None,
    question_text: str,
    option_a: str,
    option_b: str,
    option_c: str,
    option_d: str,
    correct_option: str,
    explanation: str | None = None,
    language: str | None = None,
    difficulty: str | None = None,
    exam_name: str | None = None,
    exam_year: int | None = None,
    is_active: bool = True,
) -> dict[str, Any]:
    """Create a validated MCQ question with stable question_number and content_hash."""
    subject, topic, norm_ans = _validate_question_fields(
        db,
        subject_id=subject_id,
        topic_id=topic_id,
        option_a=option_a,
        option_b=option_b,
        option_c=option_c,
        option_d=option_d,
        correct_option=correct_option,
    )

    clean_q = normalize_text_nfc(question_text) or ""
    clean_a = normalize_text_nfc(option_a) or ""
    clean_b = normalize_text_nfc(option_b) or ""
    clean_c = normalize_text_nfc(option_c) or ""
    clean_d = normalize_text_nfc(option_d) or ""
    clean_exp = normalize_text_nfc(explanation, optional=True)
    clean_exam_name = normalize_text_nfc(exam_name, optional=True)
    clean_diff = normalize_text_nfc(difficulty, optional=True)

    if question_number is None:
        max_num = int(
            db.scalar(
                select(func.coalesce(func.max(Question.question_number), 0)).where(
                    Question.subject_id == subject.id
                )
            )
            or 0
        )
        assigned_number = max_num + 1
    else:
        if question_number <= 0:
            raise AdminDomainError(
                "প্রশ্ন নম্বর শূন্যের চেয়ে বড় হতে হবে।",
                code="invalid_question_number",
                status_code=422,
            )
        dup_num = db.scalar(
            select(Question.id).where(
                Question.subject_id == subject.id,
                Question.question_number == question_number,
            )
        )
        if dup_num is not None:
            raise AdminDomainError(
                "এই বিষয়ে নির্ধারিত প্রশ্ন নম্বরটি ইতিমধ্যেই ব্যবহৃত হচ্ছে।",
                code="duplicate_question_number",
                status_code=409,
            )
        assigned_number = int(question_number)

    content_hash = compute_question_content_hash(
        subject_slug=subject.slug,
        topic_slug=topic.slug,
        question_text=clean_q,
        option_a=clean_a,
        option_b=clean_b,
        option_c=clean_c,
        option_d=clean_d,
        correct_option=norm_ans,
        exam_name=clean_exam_name,
        exam_year=exam_year,
    )
    dup_hash = db.scalar(
        select(Question.id).where(Question.content_hash == content_hash).limit(1)
    )
    if dup_hash is not None:
        raise AdminDomainError(
            "একই বিষয়বস্তুর অনুরূপ প্রশ্ন ইতিমধ্যেই প্রশ্নব্যাংকে রয়েছে।",
            code="duplicate_question_content",
            status_code=409,
        )

    lang = (language.strip().lower()[:10] if language and language.strip() else _detect_language(clean_q))

    q = Question(
        subject_id=subject.id,
        topic_id=topic.id,
        question_number=assigned_number,
        source_key="admin_manual",
        question_text=clean_q,
        option_a=clean_a,
        option_b=clean_b,
        option_c=clean_c,
        option_d=clean_d,
        correct_option=norm_ans,
        explanation=clean_exp,
        language=lang,
        difficulty=clean_diff,
        exam_name=clean_exam_name,
        exam_year=exam_year,
        question_type="mcq",
        content_hash=content_hash,
        is_active=bool(is_active),
        created_by=actor.id,
        updated_by=actor.id,
    )
    db.add(q)
    db.flush()

    record_admin_audit(
        db,
        actor=actor,
        action="question_created",
        entity_type="question",
        entity_id=q.id,
        details={
            "subject_id": str(subject.id),
            "topic_id": str(topic.id),
            "question_number": assigned_number,
        },
    )
    db.commit()
    return get_question_detail(db, question_id=q.id)


def update_question(
    db: Session,
    *,
    actor: User,
    question_id: uuid.UUID,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Update question fields safely while preserving historical exam/vault snapshots."""
    q = db.get(Question, question_id)
    if q is None:
        raise AdminDomainError(
            "প্রশ্নটি পাওয়া যায়নি।",
            code="question_not_found",
            status_code=404,
        )

    target_subject_id = payload.get("subject_id") or q.subject_id
    target_topic_id = payload.get("topic_id") or q.topic_id
    opt_a = normalize_text_nfc(payload.get("option_a", q.option_a)) or ""
    opt_b = normalize_text_nfc(payload.get("option_b", q.option_b)) or ""
    opt_c = normalize_text_nfc(payload.get("option_c", q.option_c)) or ""
    opt_d = normalize_text_nfc(payload.get("option_d", q.option_d)) or ""
    corr = str(payload.get("correct_option", q.correct_option))

    subject, topic, norm_ans = _validate_question_fields(
        db,
        subject_id=target_subject_id,
        topic_id=target_topic_id,
        option_a=opt_a,
        option_b=opt_b,
        option_c=opt_c,
        option_d=opt_d,
        correct_option=corr,
    )

    if "question_number" in payload and payload["question_number"] is not None:
        new_num = int(payload["question_number"])
        if new_num <= 0:
            raise AdminDomainError(
                "প্রশ্ন নম্বর শূন্যের চেয়ে বড় হতে হবে।",
                code="invalid_question_number",
                status_code=422,
            )
        if new_num != q.question_number or subject.id != q.subject_id:
            dup_num = db.scalar(
                select(Question.id).where(
                    Question.subject_id == subject.id,
                    Question.question_number == new_num,
                    Question.id != q.id,
                )
            )
            if dup_num is not None:
                raise AdminDomainError(
                    "এই বিষয়ে নির্ধারিত প্রশ্ন নম্বরটি ইতিমধ্যেই ব্যবহৃত হচ্ছে।",
                    code="duplicate_question_number",
                    status_code=409,
                )
        q.question_number = new_num

    q.subject_id = subject.id
    q.topic_id = topic.id
    if "question_text" in payload and payload["question_text"] is not None:
        cleaned_qt = normalize_text_nfc(payload["question_text"]) or ""
        if not cleaned_qt:
            raise AdminDomainError(
                "প্রশ্নের বিবরণ খালি রাখা যাবে না।",
                code="empty_question_text",
                status_code=422,
            )
        q.question_text = cleaned_qt

    q.option_a = opt_a
    q.option_b = opt_b
    q.option_c = opt_c
    q.option_d = opt_d
    q.correct_option = norm_ans

    if "explanation" in payload:
        q.explanation = normalize_text_nfc(payload["explanation"], optional=True)
    if "language" in payload and payload["language"] is not None:
        q.language = str(payload["language"]).strip().lower()[:10]
    if "difficulty" in payload:
        q.difficulty = normalize_text_nfc(payload["difficulty"], optional=True)
    if "exam_name" in payload:
        q.exam_name = normalize_text_nfc(payload["exam_name"], optional=True)
    if "exam_year" in payload:
        q.exam_year = payload["exam_year"]
    if "is_active" in payload and payload["is_active"] is not None:
        q.is_active = bool(payload["is_active"])

    new_hash = compute_question_content_hash(
        subject_slug=subject.slug,
        topic_slug=topic.slug,
        question_text=q.question_text,
        option_a=q.option_a,
        option_b=q.option_b,
        option_c=q.option_c,
        option_d=q.option_d,
        correct_option=q.correct_option,
        exam_name=q.exam_name,
        exam_year=q.exam_year,
    )
    dup_hash = db.scalar(
        select(Question.id).where(
            Question.content_hash == new_hash,
            Question.id != q.id,
        )
    )
    if dup_hash is not None:
        raise AdminDomainError(
            "একই বিষয়বস্তুর অনুরূপ প্রশ্ন ইতিমধ্যেই প্রশ্নব্যাংকে রয়েছে।",
            code="duplicate_question_content",
            status_code=409,
        )
    q.content_hash = new_hash
    q.updated_by = actor.id

    record_admin_audit(
        db,
        actor=actor,
        action="question_updated",
        entity_type="question",
        entity_id=q.id,
        details={
            "subject_id": str(q.subject_id),
            "topic_id": str(q.topic_id),
            "is_active": q.is_active,
        },
    )
    db.commit()
    return get_question_detail(db, question_id=q.id)


def list_import_batches(
    db: Session,
    *,
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """List paginated CSV question import batch history."""
    total_items = int(
        db.scalar(select(func.count(QuestionImportBatch.id))) or 0
    )
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    offset = (page - 1) * page_size

    rows = list(
        db.scalars(
            select(QuestionImportBatch)
            .options(joinedload(QuestionImportBatch.uploader))
            .order_by(QuestionImportBatch.created_at.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )
    return {
        "items": [_serialize_import_batch(batch) for batch in rows],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
    }


def run_admin_csv_import(
    db: Session,
    *,
    actor: User,
    filename: str,
    raw_bytes: bytes,
    source_key: str,
    dry_run: bool,
) -> dict[str, Any]:
    """Safely validate and optionally commit an uploaded CSV using the existing importer."""
    clean_filename = Path(filename or "upload.csv").name
    if not clean_filename.lower().endswith(".csv"):
        raise AdminDomainError(
            "শুধুমাত্র .csv ফরম্যাটের ফাইল আপলোড করা যাবে।",
            code="invalid_csv_filename",
            status_code=422,
        )
    if not raw_bytes:
        raise AdminDomainError(
            "আপলোড করা CSV ফাইলটি খালি।",
            code="empty_csv_file",
            status_code=422,
        )
    if len(raw_bytes) > MAX_CSV_UPLOAD_BYTES:
        raise AdminDomainError(
            "CSV ফাইলের আকার ৫ মেগাবাইটের বেশি হতে পারবে না।",
            code="csv_file_too_large",
            status_code=413,
        )

    clean_source_key = source_key.strip()[:100] if source_key and source_key.strip() else "admin_csv"

    with tempfile.TemporaryDirectory() as tmp_dir:
        temp_path = Path(tmp_dir) / clean_filename
        temp_path.write_bytes(raw_bytes)
        try:
            summary = import_questions_from_csv(
                db,
                csv_path=temp_path,
                source_key=clean_source_key,
                uploaded_by=actor.id,
                dry_run=dry_run,
            )
        except ValueError as exc:
            raise AdminDomainError(
                f"CSV ফাইল যাচাইকরণ ব্যর্থ হয়েছে: {exc}",
                code="csv_validation_error",
                status_code=422,
            ) from exc

    if not dry_run:
        record_admin_audit(
            db,
            actor=actor,
            action="question_csv_imported",
            entity_type="question_import_batch",
            entity_id=summary.batch_id,
            details={
                "filename": summary.filename,
                "source_key": summary.source_key,
                "total_rows": summary.total_rows,
                "inserted_rows": summary.inserted_rows,
                "skipped_rows": summary.skipped_rows,
                "failed_rows": summary.failed_rows,
                "status": summary.status,
            },
        )
        db.commit()

    return {
        "batch_id": summary.batch_id,
        "filename": summary.filename,
        "source_key": summary.source_key,
        "dry_run": summary.dry_run,
        "total_rows": summary.total_rows,
        "inserted_rows": summary.inserted_rows,
        "updated_rows": summary.updated_rows,
        "skipped_rows": summary.skipped_rows,
        "duplicate_rows": summary.duplicate_rows,
        "failed_rows": summary.failed_rows,
        "subjects_created": summary.subjects_created,
        "topics_created": summary.topics_created,
        "status": summary.status,
        "file_checksum": summary.file_checksum,
        "errors": [
            {
                "row_number": err.row_number,
                "external_id": err.external_id,
                "reason": err.reason,
            }
            for err in summary.errors[:100]
        ],
    }
