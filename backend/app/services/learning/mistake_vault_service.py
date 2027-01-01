"""Mistake Vault collection, mastery tracking, filtering, and retry service."""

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
    """Atomically upsert MistakeVaultItem records inside exam finalization transaction."""
    event_time = _ensure_utc(finalized_at) or datetime.now(timezone.utc)
    collected = 0

    for aq in attempt_questions:
        if aq.result_status not in {"incorrect", "unanswered"}:
            continue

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
                },
            )
        )
        db.execute(stmt)
        collected += 1

    return collected


def _option_text_map(question: Question) -> dict[str, str]:
    return {
        "A": question.option_a,
        "B": question.option_b,
        "C": question.option_c,
        "D": question.option_d,
    }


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
            "id": q.id,
            "question_number": int(q.question_number),
            "question_text": q.question_text,
            "subject_id": q.subject_id,
            "subject_name": subject.name if subject is not None else "",
            "subject_name_bn": subject.name_bn if subject is not None else None,
            "topic_id": q.topic_id,
            "topic_name": topic.name if topic is not None else "",
            "topic_name_bn": topic.name_bn if topic is not None else None,
            "difficulty": q.difficulty,
            "exam_name": q.exam_name,
            "exam_year": q.exam_year,
            "options": [
                {"key": key, "text": text_val}
                for key, text_val in _option_text_map(q).items()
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
    counts_rows = db.execute(
        select(
            Question.subject_id,
            func.count(MistakeVaultItem.id).label("item_count"),
        )
        .join(MistakeVaultItem, MistakeVaultItem.question_id == Question.id)
        .where(MistakeVaultItem.user_id == user.id)
        .group_by(Question.subject_id)
    ).all()
    count_by_subject = {row.subject_id: int(row.item_count) for row in counts_rows}

    subjects = list(
        db.scalars(
            select(Subject)
            .options(joinedload(Subject.topics))
            .where(Subject.is_active.is_(True))
            .order_by(Subject.display_order.asc(), Subject.name.asc())
        ).unique().all()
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

    if subject_id is not None:
        base_stmt = base_stmt.where(Question.subject_id == subject_id)
    if topic_id is not None:
        base_stmt = base_stmt.where(Question.topic_id == topic_id)

    cleaned_q = q.strip()
    if cleaned_q:
        pattern = f"%{cleaned_q}%"
        base_stmt = base_stmt.where(
            or_(
                Question.question_text.ilike(pattern),
                Subject.name.ilike(pattern),
                Subject.name_bn.ilike(pattern),
                Topic.name.ilike(pattern),
                Topic.name_bn.ilike(pattern),
            )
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

    if cleaned_sort == "most_wrong":
        order_clauses = (
            (MistakeVaultItem.wrong_count + MistakeVaultItem.skipped_count).desc(),
            MistakeVaultItem.wrong_count.desc(),
            MistakeVaultItem.last_attempted_at.desc(),
        )
    elif cleaned_sort == "recently_added":
        order_clauses = (
            MistakeVaultItem.first_added_at.desc(),
            MistakeVaultItem.created_at.desc(),
        )
    elif cleaned_sort == "oldest_first":
        order_clauses = (
            MistakeVaultItem.first_added_at.asc(),
            MistakeVaultItem.created_at.asc(),
        )
    else:
        order_clauses = (
            MistakeVaultItem.last_attempted_at.desc(),
            MistakeVaultItem.created_at.desc(),
        )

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
) -> dict[str, Any]:
    """Return one owned Mistake Vault item and recent reviews without revealing the answer."""
    item = _load_owned_vault_item(db, user, item_id)
    threshold = get_mastery_threshold(db)
    recent_reviews = list(
        db.scalars(
            select(MistakeVaultReview)
            .where(MistakeVaultReview.vault_item_id == item.id)
            .order_by(
                MistakeVaultReview.reviewed_at.desc(), MistakeVaultReview.id.desc()
            )
            .limit(20)
        ).all()
    )
    return {
        "item": _serialize_vault_item(item, mastery_threshold=threshold),
        "reviews": [_serialize_review(r) for r in recent_reviews],
    }


def list_mistake_vault_reviews(
    db: Session,
    user: User,
    item_id: uuid.UUID,
    *,
    page: int = 1,
    page_size: int = MAX_PAGE_SIZE,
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
    question = item.question
    opt_map = _option_text_map(question)
    correct_key = question.correct_option
    return {
        "item_id": item.id,
        "review_id": review.id,
        "result_status": review.result_status,
        "selected_answer": review.selected_answer,
        "correct_answer": correct_key,
        "correct_option_text": opt_map.get(correct_key, ""),
        "explanation": question.explanation,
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
    """Atomically evaluate a retry or skip, save review history, and apply mastery threshold."""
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

    _acquire_vault_lock(db, "mistake_vault_review", f"{user.id}:{item_id}")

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
            return _build_review_response_payload(
                item, existing_review, threshold=threshold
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
    correct_key = item.question.correct_option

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

    _acquire_vault_lock(db, "mistake_vault_review", f"{user.id}:{item_id}")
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
