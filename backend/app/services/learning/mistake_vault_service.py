"""Mistake Vault collection, mastery tracking, queue navigation, snapshots, and retries."""

from datetime import datetime, timezone
import math
from typing import Any
import uuid

from sqlalchemy import case, func, or_, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, joinedload

from app.core.rate_limit import PostgreSQLRateLimiter
from app.models.administration import PlatformSetting
from app.models.examination import ExamAttemptQuestion
from app.models.learning import MistakeVaultItem, MistakeVaultReview
from app.models.question_bank import Question, Subject, Topic
from app.models.user import User
from app.services.learning.mistake_vault_policy import (
    MistakeVaultDomainError,
    evaluate_mistake_vault_access,
    record_mistake_vault_retry_usage,
)

MASTERY_THRESHOLD_SETTING_KEY = "mistake_vault_mastery_threshold"
DEFAULT_MASTERY_THRESHOLD = 2
DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 20
VALID_OPTIONS: frozenset[str] = frozenset({"A", "B", "C", "D"})
VALID_FILTER_STATUSES: frozenset[str] = frozenset({"active", "mastered", "archived"})
VALID_SORTS: frozenset[str] = frozenset(
    {"recently_attempted", "most_wrong", "recently_added", "oldest_first"}
)


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _acquire_vault_lock(db: Session, scope: str, key: str) -> None:
    lock_key = PostgreSQLRateLimiter.advisory_lock_key(scope, key)
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})


def get_mastery_threshold(db: Session) -> int:
    """Resolve required consecutive correct retries from PlatformSetting."""
    setting = db.scalar(
        select(PlatformSetting).where(
            PlatformSetting.setting_key == MASTERY_THRESHOLD_SETTING_KEY
        )
    )
    if setting is not None and isinstance(setting.setting_value, dict):
        raw_val = setting.setting_value.get("value")
        try:
            parsed = int(raw_val)  # type: ignore[arg-type]
            if parsed >= 1:
                return parsed
        except (TypeError, ValueError):
            pass
    return DEFAULT_MASTERY_THRESHOLD


def collect_mistakes_from_finalized_attempt(
    db: Session,
    user_id: uuid.UUID,
    attempt_questions: list[ExamAttemptQuestion],
    *,
    finalized_at: datetime,
) -> int:
    """Atomically upsert MistakeVaultItem records + historical snapshots during exam finalization."""
    candidates = [
        aq
        for aq in attempt_questions
        if aq.result_status in {"incorrect", "unanswered"}
    ]
    if not candidates:
        return 0

    event_time = _ensure_utc(finalized_at) or datetime.now(timezone.utc)
    q_ids = [aq.question_id for aq in candidates]
    q_number_rows = db.execute(
        select(Question.id, Question.question_number).where(Question.id.in_(q_ids))
    ).all()
    q_number_map = {row.id: int(row.question_number) for row in q_number_rows}

    collected = 0
    for aq in candidates:
        is_wrong = aq.result_status == "incorrect"
        wrong_inc = 1 if is_wrong else 0
        skip_inc = 0 if is_wrong else 1

        _acquire_vault_lock(db, "mistake_vault_upsert", f"{user_id}:{aq.question_id}")

        stmt = (
            pg_insert(MistakeVaultItem)
            .values(
                user_id=user_id,
                question_id=aq.question_id,
                status="active",
                wrong_count=wrong_inc,
                skipped_count=skip_inc,
                consecutive_correct=0,
                first_added_at=event_time,
                last_attempted_at=event_time,
                last_reviewed_at=None,
                mastered_at=None,
                subject_id_snapshot=aq.subject_id,
                topic_id_snapshot=aq.topic_id,
                subject_name_snapshot=aq.subject_name_snapshot,
                topic_name_snapshot=aq.topic_name_snapshot,
                question_number_snapshot=q_number_map.get(aq.question_id),
                question_text_snapshot=aq.question_text_snapshot,
                option_a_snapshot=aq.option_a_snapshot,
                option_b_snapshot=aq.option_b_snapshot,
                option_c_snapshot=aq.option_c_snapshot,
                option_d_snapshot=aq.option_d_snapshot,
                correct_answer_snapshot=aq.correct_answer_snapshot,
                explanation_snapshot=aq.explanation_snapshot,
            )
            .on_conflict_do_update(
                index_elements=["user_id", "question_id"],
                set_={
                    "status": "active",
                    "wrong_count": MistakeVaultItem.wrong_count + wrong_inc,
                    "skipped_count": MistakeVaultItem.skipped_count + skip_inc,
                    "consecutive_correct": 0,
                    "mastered_at": None,
                    "last_attempted_at": event_time,
                    "updated_at": event_time,
                    # Preserve historical snapshots captured on first encounter
                    "subject_id_snapshot": func.coalesce(
                        MistakeVaultItem.subject_id_snapshot, aq.subject_id
                    ),
                    "topic_id_snapshot": func.coalesce(
                        MistakeVaultItem.topic_id_snapshot, aq.topic_id
                    ),
                    "subject_name_snapshot": func.coalesce(
                        MistakeVaultItem.subject_name_snapshot,
                        aq.subject_name_snapshot,
                    ),
                    "topic_name_snapshot": func.coalesce(
                        MistakeVaultItem.topic_name_snapshot,
                        aq.topic_name_snapshot,
                    ),
                    "question_number_snapshot": func.coalesce(
                        MistakeVaultItem.question_number_snapshot,
                        q_number_map.get(aq.question_id),
                    ),
                    "question_text_snapshot": func.coalesce(
                        MistakeVaultItem.question_text_snapshot,
                        aq.question_text_snapshot,
                    ),
                    "option_a_snapshot": func.coalesce(
                        MistakeVaultItem.option_a_snapshot, aq.option_a_snapshot
                    ),
                    "option_b_snapshot": func.coalesce(
                        MistakeVaultItem.option_b_snapshot, aq.option_b_snapshot
                    ),
                    "option_c_snapshot": func.coalesce(
                        MistakeVaultItem.option_c_snapshot, aq.option_c_snapshot
                    ),
                    "option_d_snapshot": func.coalesce(
                        MistakeVaultItem.option_d_snapshot, aq.option_d_snapshot
                    ),
                    "correct_answer_snapshot": func.coalesce(
                        MistakeVaultItem.correct_answer_snapshot,
                        aq.correct_answer_snapshot,
                    ),
                    "explanation_snapshot": case(
                        (
                            MistakeVaultItem.question_text_snapshot.is_(None),
                            aq.explanation_snapshot,
                        ),
                        else_=MistakeVaultItem.explanation_snapshot,
                    ),
                },
            )
        )
        db.execute(stmt)
        collected += 1

    return collected


def _effective_option_map(item: MistakeVaultItem) -> dict[str, str]:
    q = item.question
    has_snap = item.question_text_snapshot is not None
    return {
        "A": (
            item.option_a_snapshot
            if has_snap and item.option_a_snapshot is not None
            else (q.option_a if q is not None else "")
        ),
        "B": (
            item.option_b_snapshot
            if has_snap and item.option_b_snapshot is not None
            else (q.option_b if q is not None else "")
        ),
        "C": (
            item.option_c_snapshot
            if has_snap and item.option_c_snapshot is not None
            else (q.option_c if q is not None else "")
        ),
        "D": (
            item.option_d_snapshot
            if has_snap and item.option_d_snapshot is not None
            else (q.option_d if q is not None else "")
        ),
    }


def _effective_correct_answer(item: MistakeVaultItem) -> str:
    if item.correct_answer_snapshot is not None:
        return item.correct_answer_snapshot
    if item.question is not None:
        return item.question.correct_option
    raise MistakeVaultDomainError(
        "প্রশ্নটির সঠিক উত্তর পাওয়া যায়নি।",
        code="missing_answer_reference",
        status_code=500,
    )


def _effective_explanation(item: MistakeVaultItem) -> str | None:
    if item.question_text_snapshot is not None:
        return item.explanation_snapshot
    return item.question.explanation if item.question is not None else None


def _question_is_retryable(question: Question | None) -> bool:
    if question is None or not question.is_active:
        return False
    if question.topic is not None and not question.topic.is_active:
        return False
    if question.subject is not None and not question.subject.is_active:
        return False
    return True


def _serialize_vault_item(
    item: MistakeVaultItem,
    *,
    mastery_threshold: int,
) -> dict[str, Any]:
    q = item.question
    subject = q.subject if q is not None else None
    topic = q.topic if q is not None else None

    question_text = (
        item.question_text_snapshot
        if item.question_text_snapshot is not None
        else (q.question_text if q is not None else "")
    )
    question_number = (
        int(item.question_number_snapshot)
        if item.question_number_snapshot is not None
        else (int(q.question_number) if q is not None else 0)
    )
    subject_id = item.subject_id_snapshot or (q.subject_id if q is not None else None)
    topic_id = item.topic_id_snapshot or (q.topic_id if q is not None else None)

    subject_name = (
        item.subject_name_snapshot
        if item.subject_name_snapshot is not None
        else (subject.name if subject is not None else "")
    )
    subject_name_bn = (
        item.subject_name_snapshot
        if item.subject_name_snapshot is not None
        else (subject.name_bn if subject is not None else None)
    )
    topic_name = (
        item.topic_name_snapshot
        if item.topic_name_snapshot is not None
        else (topic.name if topic is not None else "")
    )
    topic_name_bn = (
        item.topic_name_snapshot
        if item.topic_name_snapshot is not None
        else (topic.name_bn if topic is not None else None)
    )

    opt_map = _effective_option_map(item)

    return {
        "id": item.id,
        "question_id": item.question_id,
        "status": item.status,
        "wrong_count": int(item.wrong_count),
        "skipped_count": int(item.skipped_count),
        "consecutive_correct": int(item.consecutive_correct),
        "mastery_threshold": mastery_threshold,
        "first_added_at": _ensure_utc(item.first_added_at),
        "last_attempted_at": _ensure_utc(item.last_attempted_at),
        "last_reviewed_at": _ensure_utc(item.last_reviewed_at),
        "mastered_at": _ensure_utc(item.mastered_at),
        "question_is_active": _question_is_retryable(q),
        "question": {
            "id": item.question_id,
            "question_number": question_number,
            "question_text": question_text,
            "subject_id": subject_id,
            "subject_name": subject_name,
            "subject_name_bn": subject_name_bn,
            "topic_id": topic_id,
            "topic_name": topic_name,
            "topic_name_bn": topic_name_bn,
            "difficulty": q.difficulty if q is not None else None,
            "exam_name": q.exam_name if q is not None else None,
            "exam_year": q.exam_year if q is not None else None,
            "options": [
                {"key": key, "text": text_val}
                for key, text_val in opt_map.items()
                if text_val
            ],
        },
    }


def _serialize_review(review: MistakeVaultReview) -> dict[str, Any]:
    return {
        "id": review.id,
        "vault_item_id": review.vault_item_id,
        "selected_answer": review.selected_answer,
        "result_status": review.result_status,
        "reviewed_at": _ensure_utc(review.reviewed_at),
    }


def _order_clauses_for_sort(sort_by: str) -> tuple[Any, ...]:
    if sort_by == "most_wrong":
        return (
            (MistakeVaultItem.wrong_count + MistakeVaultItem.skipped_count).desc(),
            MistakeVaultItem.wrong_count.desc(),
            MistakeVaultItem.last_attempted_at.desc(),
            MistakeVaultItem.id.asc(),
        )
    if sort_by == "recently_added":
        return (
            MistakeVaultItem.first_added_at.desc(),
            MistakeVaultItem.created_at.desc(),
            MistakeVaultItem.id.asc(),
        )
    if sort_by == "oldest_first":
        return (
            MistakeVaultItem.first_added_at.asc(),
            MistakeVaultItem.created_at.asc(),
            MistakeVaultItem.id.asc(),
        )
    return (
        MistakeVaultItem.last_attempted_at.desc(),
        MistakeVaultItem.created_at.desc(),
        MistakeVaultItem.id.asc(),
    )


def _apply_item_filters(
    stmt: Any,
    *,
    q: str = "",
    subject_id: uuid.UUID | None = None,
    topic_id: uuid.UUID | None = None,
) -> Any:
    if subject_id is not None:
        stmt = stmt.where(
            func.coalesce(MistakeVaultItem.subject_id_snapshot, Question.subject_id)
            == subject_id
        )
    if topic_id is not None:
        stmt = stmt.where(
            func.coalesce(MistakeVaultItem.topic_id_snapshot, Question.topic_id)
            == topic_id
        )
    cleaned_q = q.strip()
    if cleaned_q:
        pattern = f"%{cleaned_q}%"
        stmt = stmt.where(
            or_(
                MistakeVaultItem.question_text_snapshot.ilike(pattern),
                MistakeVaultItem.subject_name_snapshot.ilike(pattern),
                MistakeVaultItem.topic_name_snapshot.ilike(pattern),
                Question.question_text.ilike(pattern),
                Subject.name.ilike(pattern),
                Subject.name_bn.ilike(pattern),
                Topic.name.ilike(pattern),
                Topic.name_bn.ilike(pattern),
            )
        )
    return stmt


def get_mistake_vault_overview(
    db: Session,
    user: User,
) -> dict[str, int]:
    """Return real DB aggregations for the authenticated user's Mistake Vault."""
    row = db.execute(
        select(
            func.coalesce(
                func.sum(case((MistakeVaultItem.status == "active", 1), else_=0)), 0
            ).label("active_count"),
            func.coalesce(
                func.sum(case((MistakeVaultItem.status == "mastered", 1), else_=0)), 0
            ).label("mastered_count"),
            func.coalesce(
                func.sum(case((MistakeVaultItem.status == "archived", 1), else_=0)), 0
            ).label("archived_count"),
            func.coalesce(func.sum(MistakeVaultItem.wrong_count), 0).label(
                "total_wrong_count"
            ),
            func.coalesce(func.sum(MistakeVaultItem.skipped_count), 0).label(
                "total_skipped_count"
            ),
        ).where(MistakeVaultItem.user_id == user.id)
    ).one()

    return {
        "active_count": int(row.active_count or 0),
        "mastered_count": int(row.mastered_count or 0),
        "archived_count": int(row.archived_count or 0),
        "total_wrong_count": int(row.total_wrong_count or 0),
        "total_skipped_count": int(row.total_skipped_count or 0),
        "mastery_threshold": get_mastery_threshold(db),
    }


def list_mistake_vault_subjects(db: Session, user: User) -> list[dict[str, Any]]:
    """Return active question-bank subjects with active topics and user item counts."""
    eff_subj_id = func.coalesce(
        MistakeVaultItem.subject_id_snapshot, Question.subject_id
    )
    counts_rows = db.execute(
        select(
            eff_subj_id.label("subject_id"),
            func.count(MistakeVaultItem.id).label("item_count"),
        )
        .join(Question, Question.id == MistakeVaultItem.question_id)
        .where(MistakeVaultItem.user_id == user.id)
        .group_by(eff_subj_id)
    ).all()
    count_by_subject = {row.subject_id: int(row.item_count) for row in counts_rows}

    subjects = list(
        db.scalars(
            select(Subject)
            .options(joinedload(Subject.topics))
            .where(Subject.is_active.is_(True))
            .order_by(Subject.display_order.asc(), Subject.name.asc())
        )
        .unique()
        .all()
    )

    result: list[dict[str, Any]] = []
    for subj in subjects:
        active_topics = sorted(
            [t for t in subj.topics if t.is_active],
            key=lambda t: (t.display_order, t.name),
        )
        result.append(
            {
                "id": subj.id,
                "name": subj.name,
                "name_bn": subj.name_bn,
                "slug": subj.slug,
                "item_count": count_by_subject.get(subj.id, 0),
                "topics": [
                    {
                        "id": topic.id,
                        "subject_id": topic.subject_id,
                        "name": topic.name,
                        "name_bn": topic.name_bn,
                        "slug": topic.slug,
                    }
                    for topic in active_topics
                ],
            }
        )
    return result


def list_mistake_vault_items(
    db: Session,
    user: User,
    *,
    status: str = "active",
    q: str = "",
    subject_id: uuid.UUID | None = None,
    topic_id: uuid.UUID | None = None,
    sort_by: str = "recently_attempted",
    page: int = 1,
    page_size: int = DEFAULT_PAGE_SIZE,
) -> dict[str, Any]:
    """List paginated, searchable, filterable Mistake Vault items owned by user."""
    cleaned_status = status.strip().lower()
    if cleaned_status not in VALID_FILTER_STATUSES:
        raise MistakeVaultDomainError(
            "সঠিক ফিল্টার স্ট্যাটাস নির্বাচন করুন।",
            code="invalid_status_filter",
            status_code=422,
        )

    cleaned_sort = sort_by.strip().lower()
    if cleaned_sort not in VALID_SORTS:
        raise MistakeVaultDomainError(
            "সঠিক সাজানোর ক্রম নির্বাচন করুন।",
            code="invalid_sort_option",
            status_code=422,
        )

    if page < 1:
        raise MistakeVaultDomainError(
            "সঠিক পেজ নম্বর নির্বাচন করুন।",
            code="invalid_page",
            status_code=422,
        )
    if page_size < 1 or page_size > MAX_PAGE_SIZE:
        raise MistakeVaultDomainError(
            f"প্রতি পেজে সর্বোচ্চ {MAX_PAGE_SIZE}টি প্রশ্ন দেখানো যাবে।",
            code="invalid_page_size",
            status_code=422,
        )

    base_stmt = (
        select(MistakeVaultItem)
        .options(
            joinedload(MistakeVaultItem.question).joinedload(Question.subject),
            joinedload(MistakeVaultItem.question).joinedload(Question.topic),
        )
        .join(Question, Question.id == MistakeVaultItem.question_id)
        .join(Subject, Subject.id == Question.subject_id)
        .join(Topic, Topic.id == Question.topic_id)
        .where(
            MistakeVaultItem.user_id == user.id,
            MistakeVaultItem.status == cleaned_status,
        )
    )
    base_stmt = _apply_item_filters(
        base_stmt, q=q, subject_id=subject_id, topic_id=topic_id
    )

    total_items = int(
        db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    )
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    if total_items > 0 and page > total_pages:
        raise MistakeVaultDomainError(
            f"মোট {total_pages}টি পেজ রয়েছে।",
            code="page_out_of_range",
            status_code=404,
        )

    order_clauses = _order_clauses_for_sort(cleaned_sort)
    offset = (page - 1) * page_size
    rows = list(
        db.scalars(base_stmt.order_by(*order_clauses).offset(offset).limit(page_size))
        .unique()
        .all()
    )
    threshold = get_mastery_threshold(db)

    return {
        "items": [_serialize_vault_item(row, mastery_threshold=threshold) for row in rows],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
        "overview": get_mistake_vault_overview(db, user),
    }


def _resolve_queue_context(
    db: Session,
    user: User,
    current_item: MistakeVaultItem,
    *,
    q: str = "",
    subject_id: uuid.UUID | None = None,
    topic_id: uuid.UUID | None = None,
    sort_by: str = "recently_attempted",
) -> dict[str, Any]:
    """Compute prev/next/position across ALL matching active mistakes via SQL window functions."""
    cleaned_sort = sort_by.strip().lower()
    if cleaned_sort not in VALID_SORTS:
        cleaned_sort = "recently_attempted"

    order_clauses = _order_clauses_for_sort(cleaned_sort)

    anchor_stmt = (
        select(
            MistakeVaultItem.id,
            MistakeVaultItem.status,
            func.lag(MistakeVaultItem.id).over(order_by=order_clauses).label("prev_id"),
            func.lead(MistakeVaultItem.id).over(order_by=order_clauses).label("next_id"),
            func.row_number().over(order_by=order_clauses).label("pos"),
        )
        .join(Question, Question.id == MistakeVaultItem.question_id)
        .join(Subject, Subject.id == Question.subject_id)
        .join(Topic, Topic.id == Question.topic_id)
        .where(
            MistakeVaultItem.user_id == user.id,
            or_(
                MistakeVaultItem.status == "active",
                MistakeVaultItem.id == current_item.id,
            ),
        )
    )
    anchor_stmt = _apply_item_filters(
        anchor_stmt, q=q, subject_id=subject_id, topic_id=topic_id
    )
    subq = anchor_stmt.subquery()
    anchor_row = db.execute(
        select(subq.c.prev_id, subq.c.next_id, subq.c.pos).where(
            subq.c.id == current_item.id
        )
    ).first()

    active_stmt = (
        select(func.count(MistakeVaultItem.id))
        .join(Question, Question.id == MistakeVaultItem.question_id)
        .join(Subject, Subject.id == Question.subject_id)
        .join(Topic, Topic.id == Question.topic_id)
        .where(
            MistakeVaultItem.user_id == user.id,
            MistakeVaultItem.status == "active",
        )
    )
    active_stmt = _apply_item_filters(
        active_stmt, q=q, subject_id=subject_id, topic_id=topic_id
    )
    active_count = int(db.scalar(active_stmt) or 0)

    if anchor_row is None:
        return {
            "position": None,
            "total_active": active_count,
            "prev_item_id": None,
            "next_item_id": None,
        }

    # If current_item is active, pos is its exact active position; otherwise position is null while prev/next still work
    pos = (
        int(anchor_row.pos)
        if current_item.status == "active" and anchor_row.pos is not None
        else None
    )
    return {
        "position": pos,
        "total_active": active_count,
        "prev_item_id": anchor_row.prev_id,
        "next_item_id": anchor_row.next_id,
    }


def _load_owned_vault_item(
    db: Session,
    user: User,
    item_id: uuid.UUID,
) -> MistakeVaultItem:
    item = db.scalar(
        select(MistakeVaultItem)
        .options(
            joinedload(MistakeVaultItem.question).joinedload(Question.subject),
            joinedload(MistakeVaultItem.question).joinedload(Question.topic),
        )
        .where(
            MistakeVaultItem.id == item_id,
            MistakeVaultItem.user_id == user.id,
        )
    )
    if item is None:
        raise MistakeVaultDomainError(
            "ভুলের খাতার প্রশ্নটি পাওয়া যায়নি।",
            code="vault_item_not_found",
            status_code=404,
        )
    return item


def get_mistake_vault_item_detail(
    db: Session,
    user: User,
    item_id: uuid.UUID,
    *,
    include_queue: bool = False,
    q: str = "",
    subject_id: uuid.UUID | None = None,
    topic_id: uuid.UUID | None = None,
    sort_by: str = "recently_attempted",
) -> dict[str, Any]:
    """Return one owned Mistake Vault item, initial paginated reviews, and optional queue neighbors."""
    item = _load_owned_vault_item(db, user, item_id)
    threshold = get_mastery_threshold(db)

    reviews_page = list_mistake_vault_reviews(db, user, item.id, page=1, page_size=10)
    queue_context = (
        _resolve_queue_context(
            db,
            user,
            item,
            q=q,
            subject_id=subject_id,
            topic_id=topic_id,
            sort_by=sort_by,
        )
        if include_queue
        else None
    )

    return {
        "item": _serialize_vault_item(item, mastery_threshold=threshold),
        "reviews": reviews_page["reviews"],
        "reviews_pagination": reviews_page["pagination"],
        "queue": queue_context,
    }


def list_mistake_vault_reviews(
    db: Session,
    user: User,
    item_id: uuid.UUID,
    *,
    page: int = 1,
    page_size: int = DEFAULT_PAGE_SIZE,
) -> dict[str, Any]:
    """Return paginated MistakeVaultReview records for an owned item, newest first."""
    if page < 1:
        raise MistakeVaultDomainError(
            "সঠিক পেজ নম্বর নির্বাচন করুন।",
            code="invalid_page",
            status_code=422,
        )
    if page_size < 1 or page_size > 50:
        raise MistakeVaultDomainError(
            "প্রতি পেজে সর্বোচ্চ ৫০টি ইতিহাস দেখানো যাবে।",
            code="invalid_page_size",
            status_code=422,
        )

    item = _load_owned_vault_item(db, user, item_id)
    base_stmt = select(MistakeVaultReview).where(
        MistakeVaultReview.vault_item_id == item.id
    )
    total_items = int(
        db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    )
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    if total_items > 0 and page > total_pages:
        raise MistakeVaultDomainError(
            f"মোট {total_pages}টি পেজ রয়েছে।",
            code="page_out_of_range",
            status_code=404,
        )

    offset = (page - 1) * page_size
    reviews = list(
        db.scalars(
            base_stmt.order_by(
                MistakeVaultReview.reviewed_at.desc(), MistakeVaultReview.id.desc()
            )
            .offset(offset)
            .limit(page_size)
        ).all()
    )
    return {
        "item_id": item.id,
        "reviews": [_serialize_review(r) for r in reviews],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        },
    }


def _build_review_response_payload(
    item: MistakeVaultItem,
    review: MistakeVaultReview,
    *,
    threshold: int,
) -> dict[str, Any]:
    opt_map = _effective_option_map(item)
    correct_key = _effective_correct_answer(item)
    explanation = _effective_explanation(item)
    return {
        "item_id": item.id,
        "review_id": review.id,
        "result_status": review.result_status,
        "selected_answer": review.selected_answer,
        "correct_answer": correct_key,
        "correct_option_text": opt_map.get(correct_key, ""),
        "explanation": explanation,
        "wrong_count": int(item.wrong_count),
        "skipped_count": int(item.skipped_count),
        "consecutive_correct": int(item.consecutive_correct),
        "mastery_threshold": threshold,
        "status": item.status,
        "last_attempted_at": _ensure_utc(item.last_attempted_at),
        "last_reviewed_at": _ensure_utc(item.last_reviewed_at),
        "mastered_at": _ensure_utc(item.mastered_at),
        "reviewed_at": _ensure_utc(review.reviewed_at),
    }


def submit_mistake_vault_review(
    db: Session,
    user: User,
    item_id: uuid.UUID,
    *,
    selected_answer: str | None,
    idempotency_key: str | None = None,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Atomically evaluate retry/skip under user-level lock with idempotency & snapshot grading."""
    clean_key = (
        idempotency_key.strip()[:80]
        if isinstance(idempotency_key, str) and idempotency_key.strip()
        else None
    )

    normalized_answer: str | None = None
    if selected_answer is not None:
        cleaned = selected_answer.strip().upper()
        if cleaned:
            if cleaned not in VALID_OPTIONS:
                raise MistakeVaultDomainError(
                    "অনুগ্রহ করে A, B, C বা D থেকে একটি সঠিক বিকল্প নির্বাচন করুন।",
                    code="invalid_option",
                    status_code=422,
                )
            normalized_answer = cleaned

    # Deadlock-free single consistent user-level lock serializes concurrent retries across items & daily usage.
    _acquire_vault_lock(db, "mistake_vault_user", str(user.id))

    item = _load_owned_vault_item(db, user, item_id)
    threshold = get_mastery_threshold(db)

    if clean_key is not None:
        existing_review = db.scalar(
            select(MistakeVaultReview).where(
                MistakeVaultReview.vault_item_id == item.id,
                MistakeVaultReview.idempotency_key == clean_key,
            )
        )
        if existing_review is not None:
            if existing_review.selected_answer != normalized_answer:
                raise MistakeVaultDomainError(
                    "একই অনুরোধের আইডি দিয়ে ভিন্ন উত্তর জমা দেওয়া যাবে না।",
                    code="idempotency_key_conflict",
                    status_code=409,
                )
            return _build_review_response_payload(
                item, existing_review, threshold=threshold
            )

    if item.status == "archived":
        raise MistakeVaultDomainError(
            "আর্কাইভ করা প্রশ্ন পুনরায় অনুশীলন করা যাবে না। অনুগ্রহ করে প্রথমে প্রশ্নটি পুনরায় সক্রিয় করুন।",
            code="vault_item_archived",
            status_code=409,
        )

    if not _question_is_retryable(item.question):
        raise MistakeVaultDomainError(
            "এই প্রশ্নটি বর্তমানে প্রশ্নব্যাংকে নিষ্ক্রিয় থাকায় পুনরায় অনুশীলন করা যাবে না।",
            code="question_inactive",
            status_code=400,
        )

    evaluate_mistake_vault_access(db, user.id)

    event_time = _ensure_utc(now_utc or datetime.now(timezone.utc)) or datetime.now(
        timezone.utc
    )
    correct_key = _effective_correct_answer(item)

    if normalized_answer is None:
        result_status = "unanswered"
        item.skipped_count = int(item.skipped_count) + 1
        item.consecutive_correct = 0
        item.status = "active"
        item.mastered_at = None
    elif normalized_answer == correct_key:
        result_status = "correct"
        next_consecutive = int(item.consecutive_correct) + 1
        item.consecutive_correct = next_consecutive
        if next_consecutive >= threshold:
            item.status = "mastered"
            if item.mastered_at is None:
                item.mastered_at = event_time
        else:
            item.status = "active"
    else:
        result_status = "incorrect"
        item.wrong_count = int(item.wrong_count) + 1
        item.consecutive_correct = 0
        item.status = "active"
        item.mastered_at = None

    item.last_attempted_at = event_time
    item.last_reviewed_at = event_time
    item.updated_at = event_time

    review = MistakeVaultReview(
        vault_item_id=item.id,
        selected_answer=normalized_answer,
        result_status=result_status,
        reviewed_at=event_time,
        idempotency_key=clean_key,
    )
    db.add(review)
    db.flush()

    record_mistake_vault_retry_usage(db, user.id)
    db.commit()

    db.refresh(item)
    db.refresh(review)
    return _build_review_response_payload(item, review, threshold=threshold)


def update_mistake_vault_item_status(
    db: Session,
    user: User,
    item_id: uuid.UUID,
    *,
    target_status: str,
) -> dict[str, Any]:
    """Archive, restore to active, or reopen an owned Mistake Vault item."""
    normalized = target_status.strip().lower()
    if normalized not in {"active", "archived"}:
        raise MistakeVaultDomainError(
            "অনুগ্রহ করে valid স্ট্যাটাস (active বা archived) নির্বাচন করুন।",
            code="invalid_target_status",
            status_code=422,
        )

    _acquire_vault_lock(db, "mistake_vault_user", str(user.id))
    item = _load_owned_vault_item(db, user, item_id)

    if normalized == "archived":
        item.status = "archived"
    else:
        item.status = "active"
        item.mastered_at = None
        if int(item.consecutive_correct) >= get_mastery_threshold(db):
            item.consecutive_correct = 0

    item.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(item)

    threshold = get_mastery_threshold(db)
    return {
        "item": _serialize_vault_item(item, mastery_threshold=threshold),
    }
