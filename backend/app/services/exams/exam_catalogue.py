"""Exam catalogue queries, search, pagination, and detail builders."""

from datetime import date, datetime, timedelta, timezone
import math
from typing import Any
import uuid
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.examination import Exam, ExamMode
from app.models.user import User
from app.services.exams.exam_schedule import (
    DEFAULT_TIMEZONE,
    ExamDomainError,
    generate_upcoming_daily_occurrences,
    get_daily_schedule_config,
    resolve_daily_occurrence_for_date,
    serialize_schedule_config,
)

DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 20
PARTICIPATION_NOTICE_BN = "পরীক্ষায় অংশগ্রহণের সুবিধা শিগগিরই চালু হবে।"


def serialize_exam_mode(mode: ExamMode, *, exam: Exam | None = None) -> dict[str, Any]:
    """Serialize configured ExamMode values with optional per-exam overrides."""
    duration_seconds = int(
        exam.duration_seconds_override
        if exam is not None and exam.duration_seconds_override is not None
        else mode.duration_seconds
    )
    target_question_count = int(
        exam.question_count_override
        if exam is not None and exam.question_count_override is not None
        else mode.target_question_count
    )
    return {
        "id": mode.id,
        "code": mode.code,
        "name": mode.name,
        "name_bn": mode.name_bn,
        "target_question_count": target_question_count,
        "duration_seconds": duration_seconds,
        "duration_minutes": max(1, duration_seconds // 60),
        "correct_marks": float(mode.correct_marks),
        "incorrect_marks": float(mode.incorrect_marks),
        "unanswered_marks": float(mode.unanswered_marks),
        "pass_percentage": (
            float(mode.pass_percentage) if mode.pass_percentage is not None else None
        ),
    }


def _availability_label_bn(availability_type: str) -> str:
    if availability_type == "daily_scheduled":
        return "দৈনিক নির্ধারিত সময়সূচি"
    return "যেকোনো সময় অংশগ্রহণ করা যাবে"


def serialize_past_exam(
    exam: Exam,
    *,
    occurrence_date: str | None = None,
    start_time_local: str | None = None,
    timezone_name: str = DEFAULT_TIMEZONE,
    starts_at_utc: datetime | None = None,
    ended_at_utc: datetime | None = None,
) -> dict[str, Any]:
    """Serialize a past or practice-ready exam entry."""
    return {
        "id": exam.id,
        "code": exam.code,
        "slug": exam.slug,
        "title": exam.title,
        "title_bn": exam.title_bn,
        "description": exam.description,
        "availability_type": exam.availability_type,
        "availability_label_bn": "পূর্ববর্তী পরীক্ষা — অনুশীলনের জন্য উন্মুক্ত",
        "status": exam.status,
        "published_at": exam.published_at,
        "occurrence_date": occurrence_date,
        "occurrence_status": "past",
        "occurrence_status_bn": "অনুশীলনযোগ্য",
        "start_time_local": start_time_local,
        "timezone": timezone_name,
        "starts_at_utc": starts_at_utc,
        "ended_at_utc": ended_at_utc,
        "is_past_practice": True,
        "exam_mode": serialize_exam_mode(exam.exam_mode, exam=exam),
    }


def _build_pagination(page: int, page_size: int, total_items: int) -> dict[str, Any]:
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    return {
        "page": page,
        "page_size": page_size,
        "total_items": total_items,
        "total_pages": total_pages,
        "has_prev": page > 1,
        "has_next": page < total_pages,
    }


def _load_daily_scheduled_exam(db: Session, slug: str) -> Exam | None:
    return db.scalar(
        select(Exam)
        .options(joinedload(Exam.exam_mode))
        .where(
            func.lower(Exam.slug) == slug.strip().lower(),
            Exam.availability_type == "daily_scheduled",
            Exam.status == "published",
        )
    )


def _matches_query_on_occurrence(occurrence: dict[str, Any], cleaned_query: str) -> bool:
    if not cleaned_query:
        return True
    needle = cleaned_query.lower()
    mode = occurrence.get("exam_mode") or {}
    haystack = " ".join(
        [
            str(occurrence.get("title") or ""),
            str(occurrence.get("title_bn") or ""),
            str(occurrence.get("description") or ""),
            str(occurrence.get("occurrence_date") or ""),
            str(occurrence.get("occurrence_status_bn") or ""),
            str(mode.get("name") or ""),
            str(mode.get("name_bn") or ""),
        ]
    ).lower()
    return needle in haystack


def _query_published_past_exams(
    db: Session,
    *,
    q: str = "",
) -> Any:
    stmt = (
        select(Exam)
        .options(joinedload(Exam.exam_mode))
        .join(ExamMode, ExamMode.id == Exam.exam_mode_id)
        .where(
            Exam.availability_type == "on_demand",
            Exam.status == "published",
            ExamMode.is_active.is_(True),
        )
    )
    cleaned = q.strip()
    if cleaned:
        pattern = f"%{cleaned}%"
        stmt = stmt.where(
            or_(
                Exam.title.ilike(pattern),
                Exam.title_bn.ilike(pattern),
                Exam.description.ilike(pattern),
                ExamMode.name.ilike(pattern),
                ExamMode.name_bn.ilike(pattern),
            )
        )
    return stmt.order_by(Exam.published_at.desc().nullslast(), Exam.created_at.desc())


def build_fixed_scheduled_occurrence(
    exam: Exam,
    *,
    now_utc: datetime,
    timezone_name: str = DEFAULT_TIMEZONE,
) -> dict[str, Any]:
    """Build occurrence metadata for an exam with an explicit scheduled_start_at."""
    assert exam.scheduled_start_at is not None and exam.exam_mode is not None
    tz = ZoneInfo(timezone_name)
    starts_at_utc = (
        exam.scheduled_start_at.replace(tzinfo=timezone.utc)
        if exam.scheduled_start_at.tzinfo is None
        else exam.scheduled_start_at.astimezone(timezone.utc)
    )
    serialized_mode = serialize_exam_mode(exam.exam_mode, exam=exam)
    duration_seconds = int(serialized_mode["duration_seconds"])
    ends_at_utc = starts_at_utc + timedelta(seconds=duration_seconds)

    start_local = starts_at_utc.astimezone(tz)
    today_local = now_utc.astimezone(tz).date()
    occ_date = start_local.date()
    is_past_practice = ends_at_utc <= now_utc
    is_within_window = starts_at_utc <= now_utc < ends_at_utc

    if is_past_practice:
        occ_status = "past"
        occ_status_bn = "পূর্ববর্তী পরীক্ষা"
    elif is_within_window:
        occ_status = "started"
        occ_status_bn = "শুরু হয়েছে"
    elif occ_date == today_local:
        occ_status = "today"
        occ_status_bn = "আজকের পরীক্ষা"
    else:
        occ_status = "upcoming"
        occ_status_bn = "আসন্ন"

    return {
        "exam_id": exam.id,
        "code": exam.code,
        "slug": exam.slug,
        "title": exam.title,
        "title_bn": exam.title_bn,
        "description": exam.description,
        "availability_type": exam.availability_type,
        "status": exam.status,
        "occurrence_date": occ_date.isoformat(),
        "occurrence_status": occ_status,
        "occurrence_status_bn": occ_status_bn,
        "start_time_local": f"{start_local.hour:02d}:{start_local.minute:02d}",
        "timezone": timezone_name,
        "starts_at_utc": starts_at_utc,
        "ends_at_utc": ends_at_utc,
        "seconds_until_start": max(0, int((starts_at_utc - now_utc).total_seconds())),
        "seconds_until_end": max(0, int((ends_at_utc - now_utc).total_seconds())),
        "is_within_window": is_within_window,
        "is_past_practice": is_past_practice,
        "exam_mode": serialized_mode,
    }


def _all_upcoming_occurrences(
    db: Session,
    *,
    q: str = "",
    now_utc: datetime,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    config = get_daily_schedule_config(db)
    serialized_config = serialize_schedule_config(config)
    occurrences: list[dict[str, Any]] = []

    daily_exam = _load_daily_scheduled_exam(db, config.exam_slug)
    if daily_exam is not None and daily_exam.exam_mode is not None and daily_exam.scheduled_start_at is None:
        serialized_mode = serialize_exam_mode(daily_exam.exam_mode, exam=daily_exam)
        occurrences.extend(
            generate_upcoming_daily_occurrences(
                daily_exam,
                config,
                serialized_mode=serialized_mode,
                now_utc=now_utc,
            )
        )

    # All published exams with an explicit scheduled_start_at (both Quick Commute & Full Mock)
    # stay in Incoming until their actual exam end time passes.
    fixed_scheduled = list(
        db.scalars(
            select(Exam)
            .options(joinedload(Exam.exam_mode))
            .join(ExamMode, ExamMode.id == Exam.exam_mode_id)
            .where(
                Exam.status == "published",
                Exam.scheduled_start_at.is_not(None),
                ExamMode.is_active.is_(True),
            )
            .order_by(Exam.scheduled_start_at.asc(), Exam.slug.asc())
        ).all()
    )
    for item in fixed_scheduled:
        occ = build_fixed_scheduled_occurrence(item, now_utc=now_utc)
        if occ["ends_at_utc"] > now_utc:
            occurrences.append(occ)

    occurrences.sort(key=lambda item: (item["starts_at_utc"], str(item["slug"])))

    cleaned = q.strip()
    if cleaned:
        occurrences = [
            item for item in occurrences if _matches_query_on_occurrence(item, cleaned)
        ]
    return occurrences, serialized_config


def _all_past_exams(
    db: Session,
    *,
    q: str = "",
    now_utc: datetime,
) -> list[dict[str, Any]]:
    """Collect ended scheduled exams, past daily dates with frozen papers, and undated on-demand mocks."""
    from app.services.exams.exam_paper import list_dated_frozen_paper_dates

    current_utc = (
        now_utc.replace(tzinfo=timezone.utc)
        if now_utc.tzinfo is None
        else now_utc.astimezone(timezone.utc)
    )
    config = get_daily_schedule_config(db)
    tz = ZoneInfo(config.timezone_name)
    past_items: list[tuple[datetime, dict[str, Any]]] = []

    # 1. Fixed-schedule published exams (both quick_commute and full_mock) whose window ended
    fixed_scheduled = list(
        db.scalars(
            select(Exam)
            .options(joinedload(Exam.exam_mode))
            .join(ExamMode, ExamMode.id == Exam.exam_mode_id)
            .where(
                Exam.status == "published",
                Exam.scheduled_start_at.is_not(None),
                ExamMode.is_active.is_(True),
            )
        ).all()
    )
    for exam in fixed_scheduled:
        occ = build_fixed_scheduled_occurrence(exam, now_utc=current_utc)
        if occ["ends_at_utc"] <= current_utc:
            past_items.append(
                (
                    occ["ends_at_utc"],
                    serialize_past_exam(
                        exam,
                        occurrence_date=occ["occurrence_date"],
                        start_time_local=occ["start_time_local"],
                        timezone_name=occ["timezone"],
                        starts_at_utc=occ["starts_at_utc"],
                        ended_at_utc=occ["ends_at_utc"],
                    ),
                )
            )

    # 2. Past recurring daily_scheduled dates that explicitly have a frozen dated paper
    recurring_daily = list(
        db.scalars(
            select(Exam)
            .options(joinedload(Exam.exam_mode))
            .join(ExamMode, ExamMode.id == Exam.exam_mode_id)
            .where(
                Exam.availability_type == "daily_scheduled",
                Exam.status == "published",
                Exam.scheduled_start_at.is_(None),
                ExamMode.is_active.is_(True),
            )
        ).all()
    )
    for exam in recurring_daily:
        serialized_mode = serialize_exam_mode(exam.exam_mode, exam=exam)
        duration_seconds = int(serialized_mode["duration_seconds"])
        for occ_date in list_dated_frozen_paper_dates(db, exam.id):
            if occ_date.isoformat() in config.cancelled_dates:
                continue
            start_local = datetime.combine(occ_date, config.start_time, tzinfo=tz)
            starts_at_utc = start_local.astimezone(timezone.utc)
            ends_at_utc = starts_at_utc + timedelta(seconds=duration_seconds)
            if ends_at_utc <= current_utc:
                past_items.append(
                    (
                        ends_at_utc,
                        serialize_past_exam(
                            exam,
                            occurrence_date=occ_date.isoformat(),
                            start_time_local=config.start_time_str,
                            timezone_name=config.timezone_name,
                            starts_at_utc=starts_at_utc,
                            ended_at_utc=ends_at_utc,
                        ),
                    )
                )

    # 3. Unscheduled on-demand Full Mock exams (published without scheduled_start_at)
    on_demand_exams = list(
        db.scalars(
            select(Exam)
            .options(joinedload(Exam.exam_mode))
            .join(ExamMode, ExamMode.id == Exam.exam_mode_id)
            .where(
                Exam.availability_type == "on_demand",
                Exam.status == "published",
                Exam.scheduled_start_at.is_(None),
                ExamMode.is_active.is_(True),
            )
        ).all()
    )
    for exam in on_demand_exams:
        sort_dt = exam.published_at or exam.created_at or current_utc
        if sort_dt.tzinfo is None:
            sort_dt = sort_dt.replace(tzinfo=timezone.utc)
        past_items.append((sort_dt, serialize_past_exam(exam)))

    past_items.sort(key=lambda pair: pair[0], reverse=True)
    serialized = [item for _, item in past_items]

    cleaned = q.strip()
    if cleaned:
        serialized = [
            item for item in serialized if _matches_query_on_occurrence(item, cleaned)
        ]
    return serialized


def get_exam_overview(
    db: Session,
    *,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Return counts of incoming and past exams plus the next scheduled occurrence."""
    current_utc = now_utc or datetime.now(timezone.utc)
    upcoming, serialized_config = _all_upcoming_occurrences(db, now_utc=current_utc)
    past_all = _all_past_exams(db, now_utc=current_utc)
    return {
        "upcoming_count": len(upcoming),
        "on_demand_count": len(past_all),
        "daily_schedule_enabled": bool(serialized_config["enabled"]),
        "schedule_config": serialized_config,
        "next_occurrence": upcoming[0] if upcoming else None,
        "server_time_utc": current_utc,
    }


def list_upcoming_exams(
    db: Session,
    *,
    q: str = "",
    page: int = 1,
    page_size: int = DEFAULT_PAGE_SIZE,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """List upcoming chronological daily Quick Commute occurrences with search & pagination."""
    if page < 1:
        raise ExamDomainError(
            "সঠিক পেজ নম্বর নির্বাচন করুন।",
            code="invalid_page",
            status_code=422,
        )
    if page_size < 1 or page_size > MAX_PAGE_SIZE:
        raise ExamDomainError(
            f"প্রতি পেজে সর্বোচ্চ {MAX_PAGE_SIZE}টি পরীক্ষা দেখানো যাবে।",
            code="invalid_page_size",
            status_code=422,
        )

    current_utc = now_utc or datetime.now(timezone.utc)
    all_occurrences, serialized_config = _all_upcoming_occurrences(
        db,
        q=q,
        now_utc=current_utc,
    )
    total_items = len(all_occurrences)
    pagination = _build_pagination(page, page_size, total_items)
    if total_items > 0 and page > pagination["total_pages"]:
        raise ExamDomainError(
            f"মোট {pagination['total_pages']}টি পেজ রয়েছে।",
            code="page_out_of_range",
            status_code=404,
        )

    offset = (page - 1) * page_size
    sliced = all_occurrences[offset : offset + page_size]
    return {
        "occurrences": sliced,
        "pagination": pagination,
        "schedule_config": serialized_config,
        "query": q.strip(),
        "server_time_utc": current_utc,
    }


def list_past_exams(
    db: Session,
    *,
    q: str = "",
    page: int = 1,
    page_size: int = DEFAULT_PAGE_SIZE,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """List past exams and practice-ready exams ordered newest first."""
    if page < 1:
        raise ExamDomainError(
            "সঠিক পেজ নম্বর নির্বাচন করুন।",
            code="invalid_page",
            status_code=422,
        )
    if page_size < 1 or page_size > MAX_PAGE_SIZE:
        raise ExamDomainError(
            f"প্রতি পেজে সর্বোচ্চ {MAX_PAGE_SIZE}টি পরীক্ষা দেখানো যাবে।",
            code="invalid_page_size",
            status_code=422,
        )

    current_utc = now_utc or datetime.now(timezone.utc)
    past_all = _all_past_exams(db, q=q, now_utc=current_utc)
    total_items = len(past_all)
    pagination = _build_pagination(page, page_size, total_items)
    if total_items > 0 and page > pagination["total_pages"]:
        raise ExamDomainError(
            f"মোট {pagination['total_pages']}টি পেজ রয়েছে।",
            code="page_out_of_range",
            status_code=404,
        )

    offset = (page - 1) * page_size
    sliced = past_all[offset : offset + page_size]
    return {
        "exams": sliced,
        "pagination": pagination,
        "query": q.strip(),
        "server_time_utc": current_utc,
    }


def search_exams(
    db: Session,
    *,
    q: str = "",
    upcoming_limit: int = 6,
    past_limit: int = 6,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Search across both incoming scheduled exams and past practice exams."""
    current_utc = now_utc or datetime.now(timezone.utc)
    cleaned = q.strip()
    upcoming, _ = _all_upcoming_occurrences(db, q=cleaned, now_utc=current_utc)
    past_all = _all_past_exams(db, q=cleaned, now_utc=current_utc)

    return {
        "query": cleaned,
        "upcoming": upcoming[: max(1, min(20, upcoming_limit))],
        "past": past_all[: max(1, min(20, past_limit))],
        "upcoming_total": len(upcoming),
        "past_total": len(past_all),
        "server_time_utc": current_utc,
    }


def _build_instructions_for_exam(exam: Exam, mode: ExamMode) -> list[str]:
    effective_questions = int(exam.question_count_override or mode.target_question_count)
    effective_seconds = int(exam.duration_seconds_override or mode.duration_seconds)
    duration_minutes = max(1, effective_seconds // 60)
    instructions = [
        f"এই পরীক্ষায় মোট {effective_questions}টি প্রশ্ন থাকবে এবং সময়সীমা {duration_minutes} মিনিট।",
        f"প্রতিটি সঠিক উত্তরের জন্য +{float(mode.correct_marks):g} নম্বর এবং প্রতিটি ভুল উত্তরের জন্য {float(mode.incorrect_marks):g} নম্বর প্রযোজ্য হবে।",
        "অনুত্তরিত প্রশ্নের জন্য কোনো নম্বর যোগ বা কাটা হবে না।",
    ]
    if exam.availability_type == "daily_scheduled":
        instructions.append(
            "দৈনিক পরীক্ষাটি নির্ধারিত বাংলাদেশ সময় অনুযায়ী শুরু হবে এবং নির্দিষ্ট সময়ের মধ্যে সম্পন্ন করতে হবে।"
        )
    else:
        instructions.append(
            "পূর্ণাঙ্গ মডেল টেস্টটি প্রকাশিত থাকার পর যেকোনো সময় শুরু করা যাবে।"
        )
    return instructions


def get_exam_details(
    db: Session,
    exam_slug: str,
    *,
    occurrence_date: str | None = None,
    now_utc: datetime | None = None,
    viewer: User | None = None,
) -> dict[str, Any]:
    """Return complete metadata, prepared-paper readiness, and mode/schedule info."""
    from app.services.exams.exam_attempt_service import inspect_user_exam_context
    from app.services.exams.exam_paper import count_prepared_paper_questions

    cleaned_slug = exam_slug.strip().lower()
    if not cleaned_slug:
        raise ExamDomainError(
            "নির্বাচিত পরীক্ষাটি পাওয়া যায়নি।",
            code="exam_not_found",
            status_code=404,
        )

    exam = db.scalar(
        select(Exam)
        .options(joinedload(Exam.exam_mode))
        .where(func.lower(Exam.slug) == cleaned_slug)
    )
    if (
        exam is None
        or exam.status != "published"
        or exam.exam_mode is None
        or not exam.exam_mode.is_active
    ):
        raise ExamDomainError(
            "নির্বাচিত পরীক্ষাটি পাওয়া যায়নি বা বর্তমানে প্রকাশিত নয়।",
            code="exam_not_found",
            status_code=404,
        )

    current_utc = now_utc or datetime.now(timezone.utc)
    serialized_mode = serialize_exam_mode(exam.exam_mode, exam=exam)

    occurrence_payload: dict[str, Any] | None = None
    schedule_config_payload: dict[str, Any] | None = None
    parsed_occ_date: date | None = None

    if exam.scheduled_start_at is not None:
        occurrence_payload = build_fixed_scheduled_occurrence(
            exam, now_utc=current_utc
        )
        if occurrence_date and occurrence_date.strip() != occurrence_payload["occurrence_date"]:
            raise ExamDomainError(
                "নির্বাচিত তারিখে এই পরীক্ষার সময়সূচি নেই।",
                code="occurrence_not_available",
                status_code=404,
            )
        parsed_occ_date = date.fromisoformat(
            str(occurrence_payload["occurrence_date"])
        )
    elif exam.availability_type == "daily_scheduled":
        config = get_daily_schedule_config(db)
        schedule_config_payload = serialize_schedule_config(config)
        occurrence_payload = resolve_daily_occurrence_for_date(
            exam,
            config,
            occurrence_date,
            serialized_mode=serialized_mode,
            now_utc=current_utc,
            allow_past_with_paper=True,
            db=db,
        )
        parsed_occ_date = date.fromisoformat(
            str(occurrence_payload["occurrence_date"])
        )

    prepared_count = count_prepared_paper_questions(
        db,
        exam,
        occurrence_date=parsed_occ_date,
    )
    user_context = (
        inspect_user_exam_context(
            db,
            viewer,
            exam,
            occurrence_date=parsed_occ_date,
            now_utc=current_utc,
        )
        if viewer is not None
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
            "availability_label_bn": _availability_label_bn(exam.availability_type),
            "status": exam.status,
            "published_at": exam.published_at,
            "exam_mode": serialized_mode,
        },
        "occurrence": occurrence_payload,
        "schedule_config": schedule_config_payload,
        "paper_ready": prepared_count > 0,
        "actual_question_count": prepared_count,
        "user_context": user_context,
        "instructions_bn": _build_instructions_for_exam(exam, exam.exam_mode),
        "participation_notice_bn": PARTICIPATION_NOTICE_BN,
        "server_time_utc": current_utc,
    }


def get_exam_schedule_occurrence(
    db: Session,
    exam_slug: str,
    *,
    occurrence_date: str | None = None,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Return a validated single occurrence for a daily scheduled exam."""
    detail = get_exam_details(
        db,
        exam_slug,
        occurrence_date=occurrence_date,
        now_utc=now_utc,
    )
    if detail["occurrence"] is None:
        raise ExamDomainError(
            "এই পরীক্ষার জন্য নির্ধারিত সময়সূচি নেই।",
            code="not_a_scheduled_exam",
            status_code=404,
        )
    return {
        "occurrence": detail["occurrence"],
        "schedule_config": detail["schedule_config"],
        "server_time_utc": detail["server_time_utc"],
    }


def create_or_update_full_mock_exam(
    db: Session,
    *,
    code: str,
    slug: str,
    title: str,
    title_bn: str,
    description: str,
    status: str = "draft",
    created_by: uuid.UUID | None = None,
) -> Exam:
    """Service helper prepared for future admin workflows to publish Full Mock exams."""
    if status not in {"draft", "published", "cancelled", "archived"}:
        raise ExamDomainError(
            "অবৈধ পরীক্ষার স্ট্যাটাস দেওয়া হয়েছে।",
            code="invalid_exam_status",
            status_code=422,
        )

    full_mock_mode = db.scalar(
        select(ExamMode).where(ExamMode.code == "full_mock", ExamMode.is_active.is_(True))
    )
    if full_mock_mode is None:
        raise ExamDomainError(
            "ফুল মক পরীক্ষার মোড পাওয়া যায়নি।",
            code="exam_mode_not_found",
            status_code=404,
        )

    existing = db.scalar(select(Exam).where(func.lower(Exam.slug) == slug.strip().lower()))
    published_at = datetime.now(timezone.utc) if status == "published" else None
    if existing is None:
        exam = Exam(
            code=code.strip(),
            slug=slug.strip().lower(),
            title=title.strip(),
            title_bn=title_bn.strip(),
            description=description.strip(),
            exam_mode_id=full_mock_mode.id,
            availability_type="on_demand",
            status=status,
            published_at=published_at,
            created_by=created_by,
        )
        db.add(exam)
        db.flush()
        return exam

    existing.title = title.strip()
    existing.title_bn = title_bn.strip()
    existing.description = description.strip()
    existing.status = status
    if status == "published" and existing.published_at is None:
        existing.published_at = datetime.now(timezone.utc)
    db.flush()
    return existing
