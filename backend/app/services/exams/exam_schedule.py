"""Daily Quick Commute recurring schedule generation and timezone helpers."""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.administration import PlatformSetting
from app.models.examination import Exam

DAILY_SCHEDULE_SETTING_KEY = "daily_quick_commute_schedule"
DEFAULT_DAILY_EXAM_SLUG = "daily-quick-commute"
DEFAULT_START_TIME = "21:00"
DEFAULT_TIMEZONE = "Asia/Dhaka"
DEFAULT_HORIZON_DAYS = 14


class ExamDomainError(Exception):
    """Structured exception for exam catalogue and schedule errors."""

    def __init__(
        self,
        message: str,
        *,
        code: str,
        status_code: int,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.extra = extra or {}


@dataclass(frozen=True)
class DailyScheduleConfig:
    """Resolved recurring daily Quick Commute schedule settings."""

    enabled: bool
    exam_slug: str
    start_time: time
    start_time_str: str
    timezone_name: str
    horizon_days: int
    cancelled_dates: frozenset[str]


def _parse_start_time(raw_value: Any) -> tuple[time, str]:
    text_value = str(raw_value or DEFAULT_START_TIME).strip()
    parts = text_value.split(":")
    if len(parts) != 2:
        return time(21, 0), DEFAULT_START_TIME
    try:
        hour = int(parts[0])
        minute = int(parts[1])
        parsed = time(hour=hour, minute=minute)
        return parsed, f"{hour:02d}:{minute:02d}"
    except ValueError:
        return time(21, 0), DEFAULT_START_TIME


def _resolve_timezone(tz_name: Any) -> tuple[ZoneInfo, str]:
    cleaned = str(tz_name or DEFAULT_TIMEZONE).strip() or DEFAULT_TIMEZONE
    try:
        return ZoneInfo(cleaned), cleaned
    except ZoneInfoNotFoundError:
        return ZoneInfo(DEFAULT_TIMEZONE), DEFAULT_TIMEZONE


def get_daily_schedule_config(db: Session) -> DailyScheduleConfig:
    """Load recurring daily Quick Commute schedule from PlatformSetting."""
    setting = db.scalar(
        select(PlatformSetting).where(
            PlatformSetting.setting_key == DAILY_SCHEDULE_SETTING_KEY
        )
    )
    raw = dict(setting.setting_value) if setting and isinstance(setting.setting_value, dict) else {}

    enabled = bool(raw.get("enabled", True))
    exam_slug = str(raw.get("exam_slug") or DEFAULT_DAILY_EXAM_SLUG).strip() or DEFAULT_DAILY_EXAM_SLUG
    parsed_time, normalized_time_str = _parse_start_time(raw.get("start_time"))
    _, tz_name = _resolve_timezone(raw.get("timezone"))

    try:
        horizon_days = int(raw.get("horizon_days", DEFAULT_HORIZON_DAYS))
    except (TypeError, ValueError):
        horizon_days = DEFAULT_HORIZON_DAYS
    horizon_days = max(1, min(90, horizon_days))

    raw_cancelled = raw.get("cancelled_dates")
    cancelled_dates: set[str] = set()
    if isinstance(raw_cancelled, list):
        for item in raw_cancelled:
            if isinstance(item, str) and item.strip():
                cancelled_dates.add(item.strip())

    return DailyScheduleConfig(
        enabled=enabled,
        exam_slug=exam_slug,
        start_time=parsed_time,
        start_time_str=normalized_time_str,
        timezone_name=tz_name,
        horizon_days=horizon_days,
        cancelled_dates=frozenset(cancelled_dates),
    )


def serialize_schedule_config(config: DailyScheduleConfig) -> dict[str, Any]:
    """Serialize schedule configuration cleanly for API responses."""
    return {
        "enabled": config.enabled,
        "exam_slug": config.exam_slug,
        "start_time": config.start_time_str,
        "timezone": config.timezone_name,
        "horizon_days": config.horizon_days,
    }


def _build_occurrence_for_date(
    exam: Exam,
    config: DailyScheduleConfig,
    target_date: date,
    *,
    now_utc: datetime,
    today_local: date,
    tz: ZoneInfo,
    serialized_mode: dict[str, Any],
) -> dict[str, Any]:
    start_local = datetime.combine(target_date, config.start_time, tzinfo=tz)
    starts_at_utc = start_local.astimezone(timezone.utc)
    duration_seconds = int(
        serialized_mode.get("duration_seconds")
        or exam.duration_seconds_override
        or exam.exam_mode.duration_seconds
    )
    ends_at_utc = starts_at_utc + timedelta(seconds=duration_seconds)

    seconds_until_start = max(0, int((starts_at_utc - now_utc).total_seconds()))
    seconds_until_end = max(0, int((ends_at_utc - now_utc).total_seconds()))
    is_within_window = starts_at_utc <= now_utc < ends_at_utc
    is_past_practice = ends_at_utc <= now_utc

    if is_past_practice:
        occ_status = "past"
        occ_status_bn = "পূর্ববর্তী পরীক্ষা"
    elif is_within_window:
        occ_status = "started"
        occ_status_bn = "শুরু হয়েছে"
    elif target_date == today_local:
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
        "occurrence_date": target_date.isoformat(),
        "occurrence_status": occ_status,
        "occurrence_status_bn": occ_status_bn,
        "start_time_local": config.start_time_str,
        "timezone": config.timezone_name,
        "starts_at_utc": starts_at_utc,
        "ends_at_utc": ends_at_utc,
        "seconds_until_start": seconds_until_start,
        "seconds_until_end": seconds_until_end,
        "is_within_window": is_within_window,
        "is_past_practice": is_past_practice,
        "exam_mode": serialized_mode,
    }


def generate_upcoming_daily_occurrences(
    exam: Exam,
    config: DailyScheduleConfig,
    *,
    serialized_mode: dict[str, Any],
    now_utc: datetime | None = None,
) -> list[dict[str, Any]]:
    """Generate unique chronological daily occurrences within the active horizon."""
    if not config.enabled or exam.status != "published" or exam.availability_type != "daily_scheduled":
        return []
    if exam.exam_mode is None or not exam.exam_mode.is_active:
        return []

    current_utc = now_utc or datetime.now(timezone.utc)
    if current_utc.tzinfo is None:
        current_utc = current_utc.replace(tzinfo=timezone.utc)

    tz, _ = _resolve_timezone(config.timezone_name)
    now_local = current_utc.astimezone(tz)
    today_local = now_local.date()

    occurrences: list[dict[str, Any]] = []
    seen_dates: set[date] = set()

    # Check today through horizon_days ahead so we produce up to horizon_days valid dates.
    for day_offset in range(0, config.horizon_days + 2):
        if len(occurrences) >= config.horizon_days:
            break
        candidate_date = today_local + timedelta(days=day_offset)
        if candidate_date in seen_dates:
            continue
        date_str = candidate_date.isoformat()
        if date_str in config.cancelled_dates:
            continue

        occurrence = _build_occurrence_for_date(
            exam,
            config,
            candidate_date,
            now_utc=current_utc,
            today_local=today_local,
            tz=tz,
            serialized_mode=serialized_mode,
        )
        # Exclude today's slot once its duration window has ended.
        if occurrence["ends_at_utc"] <= current_utc:
            continue

        seen_dates.add(candidate_date)
        occurrences.append(occurrence)

    return occurrences


def resolve_daily_occurrence_for_date(
    exam: Exam,
    config: DailyScheduleConfig,
    date_str: str | None,
    *,
    serialized_mode: dict[str, Any],
    now_utc: datetime | None = None,
    allow_past_with_paper: bool = False,
    db: Session | None = None,
) -> dict[str, Any]:
    """Resolve and validate a requested daily occurrence date or pick the next active date."""
    if not config.enabled or exam.status != "published":
        raise ExamDomainError(
            "দৈনিক পরীক্ষার সময়সূচি এই মুহূর্তে সক্রিয় নেই।",
            code="schedule_disabled",
            status_code=404,
        )

    current_utc = now_utc or datetime.now(timezone.utc)
    if current_utc.tzinfo is None:
        current_utc = current_utc.replace(tzinfo=timezone.utc)

    tz, _ = _resolve_timezone(config.timezone_name)
    today_local = current_utc.astimezone(tz).date()

    if date_str is None or not date_str.strip():
        upcoming = generate_upcoming_daily_occurrences(
            exam,
            config,
            serialized_mode=serialized_mode,
            now_utc=current_utc,
        )
        if not upcoming:
            raise ExamDomainError(
                "আসন্ন কোনো দৈনিক পরীক্ষার সময়সূচি পাওয়া যায়নি।",
                code="occurrence_not_available",
                status_code=404,
            )
        return upcoming[0]

    cleaned_date = date_str.strip()
    try:
        target_date = date.fromisoformat(cleaned_date)
    except ValueError as exc:
        raise ExamDomainError(
            "অনুগ্রহ করে সঠিক YYYY-MM-DD ফরম্যাটে তারিখ দিন।",
            code="invalid_occurrence_date",
            status_code=422,
        ) from exc

    if cleaned_date in config.cancelled_dates:
        raise ExamDomainError(
            "নির্বাচিত তারিখের পরীক্ষাটি বাতিল করা হয়েছে।",
            code="occurrence_cancelled",
            status_code=404,
        )

    max_date = today_local + timedelta(days=config.horizon_days)
    if target_date > max_date:
        raise ExamDomainError(
            "নির্বাচিত তারিখটি বর্তমানে প্রকাশিত সময়সূচির সীমার বাইরে।",
            code="occurrence_out_of_horizon",
            status_code=404,
        )

    occurrence = _build_occurrence_for_date(
        exam,
        config,
        target_date,
        now_utc=current_utc,
        today_local=today_local,
        tz=tz,
        serialized_mode=serialized_mode,
    )
    if occurrence["ends_at_utc"] <= current_utc:
        if allow_past_with_paper and db is not None:
            from app.services.exams.exam_paper import has_dated_frozen_paper

            if has_dated_frozen_paper(db, exam.id, target_date):
                return occurrence
        raise ExamDomainError(
            "নির্বাচিত তারিখের দৈনিক পরীক্ষার সময় ইতিমধ্যেই শেষ হয়ে গেছে।",
            code="occurrence_expired",
            status_code=404,
        )
    return occurrence
