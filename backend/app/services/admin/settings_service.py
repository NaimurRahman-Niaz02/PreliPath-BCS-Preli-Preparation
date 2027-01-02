"""Allowlisted runtime PlatformSetting administration with strict validation and audit logging."""

from __future__ import annotations

from datetime import date, time
import re
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.administration import PlatformSetting
from app.models.examination import Exam
from app.models.user import User
from app.services.admin.audit_service import AdminDomainError, record_admin_audit

ALLOWLISTED_RUNTIME_SETTINGS: tuple[str, ...] = (
    "mistake_vault_mastery_threshold",
    "daily_quick_commute_schedule",
)

_HHMM_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def _serialize_setting(row: PlatformSetting) -> dict[str, Any]:
    return {
        "id": row.id,
        "setting_key": row.setting_key,
        "setting_value": dict(row.setting_value or {}),
        "description": row.description,
        "updated_at": row.updated_at,
        "updated_by_name": row.updater.full_name if row.updater is not None else None,
    }


def list_admin_settings(db: Session) -> dict[str, Any]:
    """Return ONLY allowlisted editable runtime PlatformSettings (never env secrets)."""
    rows = list(
        db.scalars(
            select(PlatformSetting)
            .options(joinedload(PlatformSetting.updater))
            .where(PlatformSetting.setting_key.in_(ALLOWLISTED_RUNTIME_SETTINGS))
            .order_by(PlatformSetting.setting_key.asc())
        ).all()
    )
    return {
        "items": [_serialize_setting(row) for row in rows],
        "editable_keys": list(ALLOWLISTED_RUNTIME_SETTINGS),
    }


def _validate_mastery_threshold(raw_value: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(raw_value, dict) or "value" not in raw_value:
        raise AdminDomainError(
            "mistake_vault_mastery_threshold-এর জন্য 'value' ফিল্ড প্রয়োজন।",
            code="invalid_setting_value",
            status_code=422,
        )
    val = raw_value["value"]
    if isinstance(val, bool) or not isinstance(val, int) or val < 1 or val > 20:
        raise AdminDomainError(
            "মাস্টারি থ্রেশহোল্ড ১ থেকে ২০-এর মধ্যে পূর্ণসংখ্যা হতে হবে।",
            code="invalid_setting_value",
            status_code=422,
        )
    return {"value": int(val)}


def _validate_daily_schedule_setting(
    db: Session,
    raw_value: dict[str, Any],
) -> dict[str, Any]:
    if not isinstance(raw_value, dict):
        raise AdminDomainError(
            "দৈনিক সময়সূচি কনফিগারেশনটি সঠিক অবজেক্ট নয়।",
            code="invalid_setting_value",
            status_code=422,
        )

    enabled = raw_value.get("enabled")
    if not isinstance(enabled, bool):
        raise AdminDomainError(
            "'enabled' মানটি অবশ্যই true বা false হতে হবে।",
            code="invalid_setting_value",
            status_code=422,
        )

    exam_slug = str(raw_value.get("exam_slug") or "").strip().lower()
    if not exam_slug:
        raise AdminDomainError(
            "'exam_slug' দেওয়া বাধ্যতামূলক।",
            code="invalid_setting_value",
            status_code=422,
        )
    linked_exam = db.scalar(
        select(Exam).where(
            func.lower(Exam.slug) == exam_slug,
            Exam.availability_type == "daily_scheduled",
        )
    )
    if linked_exam is None:
        raise AdminDomainError(
            "নির্বাচিত exam_slug দিয়ে কোনো দৈনিক নির্ধারিত পরীক্ষা পাওয়া যায়নি।",
            code="invalid_daily_exam_slug",
            status_code=422,
        )

    raw_time = str(raw_value.get("start_time") or "").strip()
    match = _HHMM_RE.match(raw_time)
    if not match:
        raise AdminDomainError(
            "'start_time' অবশ্যই HH:MM (২৪ ঘণ্টা) ফরম্যাটে হতে হবে, যেমন 21:00।",
            code="invalid_start_time",
            status_code=422,
        )
    normalized_time = f"{int(match.group(1)):02d}:{int(match.group(2)):02d}"
    _ = time(hour=int(match.group(1)), minute=int(match.group(2)))

    tz_name = str(raw_value.get("timezone") or "").strip()
    try:
        ZoneInfo(tz_name)
    except ZoneInfoNotFoundError as exc:
        raise AdminDomainError(
            f"অবৈধ টাইমজোন '{tz_name}'। যেমন Asia/Dhaka ব্যবহার করুন।",
            code="invalid_timezone",
            status_code=422,
        ) from exc

    horizon = raw_value.get("horizon_days")
    if isinstance(horizon, bool) or not isinstance(horizon, int) or horizon < 1 or horizon > 60:
        raise AdminDomainError(
            "'horizon_days' অবশ্যই ১ থেকে ৬০ দিনের মধ্যে হতে হবে।",
            code="invalid_horizon_days",
            status_code=422,
        )

    raw_cancelled = raw_value.get("cancelled_dates", [])
    if not isinstance(raw_cancelled, list):
        raise AdminDomainError(
            "'cancelled_dates' একটি তারিখ তালিকা (YYYY-MM-DD) হতে হবে।",
            code="invalid_cancelled_dates",
            status_code=422,
        )
    parsed_dates: set[str] = set()
    for item in raw_cancelled:
        text_date = str(item).strip()
        try:
            parsed_dates.add(date.fromisoformat(text_date).isoformat())
        except ValueError as exc:
            raise AdminDomainError(
                f"অবৈধ বাতিল তারিখ '{text_date}'। YYYY-MM-DD ফরম্যাট ব্যবহার করুন।",
                code="invalid_cancelled_dates",
                status_code=422,
            ) from exc

    return {
        "enabled": enabled,
        "exam_slug": linked_exam.slug,
        "start_time": normalized_time,
        "timezone": tz_name,
        "horizon_days": int(horizon),
        "cancelled_dates": sorted(parsed_dates),
    }


def update_admin_setting(
    db: Session,
    *,
    actor: User,
    setting_key: str,
    setting_value: dict[str, Any],
) -> dict[str, Any]:
    """Validate and update an allowlisted runtime PlatformSetting with immutable audit logging."""
    clean_key = setting_key.strip()
    if clean_key not in ALLOWLISTED_RUNTIME_SETTINGS:
        raise AdminDomainError(
            "এই সেটিংস কী অ্যাডমিন প্যানেল থেকে পরিবর্তন করার অনুমোদিত নয়।",
            code="setting_not_editable",
            status_code=403,
        )

    if clean_key == "mistake_vault_mastery_threshold":
        validated_value = _validate_mastery_threshold(setting_value)
    else:
        validated_value = _validate_daily_schedule_setting(db, setting_value)

    row = db.scalar(
        select(PlatformSetting)
        .options(joinedload(PlatformSetting.updater))
        .where(PlatformSetting.setting_key == clean_key)
    )
    previous_value = dict(row.setting_value or {}) if row is not None else None
    if row is None:
        row = PlatformSetting(
            setting_key=clean_key,
            setting_value=validated_value,
            updated_by=actor.id,
        )
        db.add(row)
        db.flush()
    else:
        row.setting_value = validated_value
        row.updated_by = actor.id
        db.flush()

    record_admin_audit(
        db,
        actor=actor,
        action="platform_setting_updated",
        entity_type="platform_setting",
        entity_id=row.id,
        details={
            "setting_key": clean_key,
            "previous_value": previous_value,
            "new_value": validated_value,
        },
    )
    db.commit()

    refreshed = db.scalar(
        select(PlatformSetting)
        .options(joinedload(PlatformSetting.updater))
        .where(PlatformSetting.id == row.id)
    )
    assert refreshed is not None
    return _serialize_setting(refreshed)
