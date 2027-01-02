"""Centralized append-only administrative audit logging service."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
import math
from typing import Any
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.db.base import DHAKA_TIMEZONE
from app.models.administration import AdminAuditLog
from app.models.user import User

FORBIDDEN_AUDIT_KEY_FRAGMENTS: tuple[str, ...] = (
    "password",
    "secret",
    "token",
    "api_key",
    "apikey",
    "credential",
    "authorization",
    "private_key",
)


class AdminDomainError(Exception):
    """Structured exception for administrative validation and policy errors."""

    def __init__(
        self,
        message: str,
        *,
        code: str,
        status_code: int = 400,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


def _is_forbidden_key(key: str) -> bool:
    lowered = key.strip().lower()
    return any(fragment in lowered for fragment in FORBIDDEN_AUDIT_KEY_FRAGMENTS)


def _json_safe_value(value: Any) -> Any:
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        return value[:500]
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return sanitize_audit_details(value)
    if isinstance(value, (list, tuple, set)):
        return [_json_safe_value(item) for item in list(value)[:50]]
    return str(value)[:500]


def sanitize_audit_details(raw: dict[str, Any] | None) -> dict[str, Any]:
    """Strip sensitive keys and coerce values into JSON-safe audit metadata."""
    if not raw:
        return {}
    cleaned: dict[str, Any] = {}
    for key, value in raw.items():
        key_str = str(key)
        if _is_forbidden_key(key_str):
            continue
        cleaned[key_str] = _json_safe_value(value)
    return cleaned


def record_admin_audit(
    db: Session,
    *,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> AdminAuditLog:
    """Append an immutable AdminAuditLog entry in the caller's active DB transaction."""
    entry = AdminAuditLog(
        actor_user_id=actor.id if actor is not None else None,
        action=action.strip()[:100],
        entity_type=entity_type.strip()[:50],
        entity_id=entity_id,
        details=sanitize_audit_details(details),
    )
    db.add(entry)
    return entry


def list_audit_logs(
    db: Session,
    *,
    actor_user_id: uuid.UUID | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """Return paginated immutable audit log records filtered by actor, action, entity, and Dhaka date."""
    stmt = select(AdminAuditLog).options(joinedload(AdminAuditLog.actor))
    count_stmt = select(func.count(AdminAuditLog.id))

    filters = []
    if actor_user_id is not None:
        filters.append(AdminAuditLog.actor_user_id == actor_user_id)
    if action and action.strip():
        filters.append(AdminAuditLog.action.ilike(f"%{action.strip()}%"))
    if entity_type and entity_type.strip():
        filters.append(AdminAuditLog.entity_type == entity_type.strip())
    if date_from is not None:
        start_utc = datetime.combine(date_from, time.min, tzinfo=DHAKA_TIMEZONE).astimezone(
            timezone.utc
        )
        filters.append(AdminAuditLog.created_at >= start_utc)
    if date_to is not None:
        end_utc = (
            datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=DHAKA_TIMEZONE)
            .astimezone(timezone.utc)
        )
        filters.append(AdminAuditLog.created_at < end_utc)

    for condition in filters:
        stmt = stmt.where(condition)
        count_stmt = count_stmt.where(condition)

    total_items = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    offset = (page - 1) * page_size

    rows = list(
        db.scalars(
            stmt.order_by(AdminAuditLog.created_at.desc(), AdminAuditLog.id.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )

    items = [
        {
            "id": row.id,
            "action": row.action,
            "entity_type": row.entity_type,
            "entity_id": row.entity_id,
            "actor_user_id": row.actor_user_id,
            "actor_name": row.actor.full_name if row.actor is not None else None,
            "actor_email": row.actor.email if row.actor is not None else None,
            "details": sanitize_audit_details(row.details),
            "created_at": row.created_at,
        }
        for row in rows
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
    }
