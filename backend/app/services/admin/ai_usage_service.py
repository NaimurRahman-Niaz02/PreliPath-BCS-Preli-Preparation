"""Administrator AI usage analytics and safe metadata-filtered request monitoring."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
import math
from typing import Any
import uuid

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.db.base import DHAKA_TIMEZONE
from app.models.learning import AIInteraction
from app.models.user import User

ALLOWLISTED_AI_META_KEYS: tuple[str, ...] = (
    "model",
    "prompt_version",
    "language",
    "source",
    "period",
    "duration_days",
    "intensity",
    "plan_type",
    "processing_duration_ms",
    "input_tokens",
    "output_tokens",
    "thought_tokens",
    "total_tokens",
    "failure_category",
    "provider_request_id",
)


def _extract_safe_ai_metadata(raw_meta: dict[str, Any] | None) -> dict[str, Any]:
    if not isinstance(raw_meta, dict):
        return {}
    return {
        key: raw_meta[key]
        for key in ALLOWLISTED_AI_META_KEYS
        if key in raw_meta and raw_meta[key] is not None
    }


def _safe_int(val: Any) -> int | None:
    if isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return int(val)
    return None


def _build_ai_filters(
    *,
    q: str | None = None,
    provider: str | None = None,
    model: str | None = None,
    interaction_type: str | None = None,
    status: str | None = None,
    user_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[Any]:
    filters: list[Any] = []
    if q and q.strip():
        pat = f"%{q.strip()}%"
        filters.append(or_(User.full_name.ilike(pat), User.email.ilike(pat)))
    if provider and provider.strip():
        filters.append(AIInteraction.provider == provider.strip())
    if model and model.strip():
        filters.append(AIInteraction.model == model.strip())
    if interaction_type and interaction_type.strip():
        filters.append(AIInteraction.interaction_type == interaction_type.strip())
    if status and status.strip():
        filters.append(AIInteraction.status == status.strip())
    if user_id is not None:
        filters.append(AIInteraction.user_id == user_id)
    if date_from is not None:
        start_utc = datetime.combine(date_from, time.min, tzinfo=DHAKA_TIMEZONE).astimezone(
            timezone.utc
        )
        filters.append(AIInteraction.created_at >= start_utc)
    if date_to is not None:
        end_utc = (
            datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=DHAKA_TIMEZONE)
            .astimezone(timezone.utc)
        )
        filters.append(AIInteraction.created_at < end_utc)
    return filters


def get_ai_usage_overview(
    db: Session,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    provider: str | None = None,
    interaction_type: str | None = None,
) -> dict[str, Any]:
    """Compute AI request counts, provider/model/type breakdowns, and recorded token usage."""
    filters = _build_ai_filters(
        provider=provider,
        interaction_type=interaction_type,
        date_from=date_from,
        date_to=date_to,
    )

    agg_stmt = select(
        func.count(AIInteraction.id).label("total"),
        func.count(case((AIInteraction.status == "completed", AIInteraction.id))).label(
            "completed"
        ),
        func.count(case((AIInteraction.status == "failed", AIInteraction.id))).label("failed"),
        func.count(case((AIInteraction.status == "pending", AIInteraction.id))).label("pending"),
        func.count(
            case((AIInteraction.interaction_type == "explain_question", AIInteraction.id))
        ).label("explain_question"),
        func.count(
            case((AIInteraction.interaction_type == "weakness_analysis", AIInteraction.id))
        ).label("weakness_analysis"),
        func.count(
            case((AIInteraction.interaction_type == "study_strategy", AIInteraction.id))
        ).label("study_strategy"),
    )
    for cond in filters:
        agg_stmt = agg_stmt.where(cond)
    agg = db.execute(agg_stmt).one()

    by_provider_stmt = select(AIInteraction.provider, func.count(AIInteraction.id))
    by_model_stmt = select(AIInteraction.model, func.count(AIInteraction.id))
    meta_stmt = select(AIInteraction.request_metadata).where(
        AIInteraction.status == "completed"
    )
    for cond in filters:
        by_provider_stmt = by_provider_stmt.where(cond)
        by_model_stmt = by_model_stmt.where(cond)
        meta_stmt = meta_stmt.where(cond)

    provider_rows = db.execute(
        by_provider_stmt.group_by(AIInteraction.provider).order_by(AIInteraction.provider.asc())
    ).all()
    model_rows = db.execute(
        by_model_stmt.group_by(AIInteraction.model).order_by(func.count(AIInteraction.id).desc())
    ).all()

    input_tokens = 0
    output_tokens = 0
    thought_tokens = 0
    total_tokens = 0
    for meta in db.scalars(meta_stmt).all():
        if not isinstance(meta, dict):
            continue
        input_tokens += _safe_int(meta.get("input_tokens")) or 0
        output_tokens += _safe_int(meta.get("output_tokens")) or 0
        thought_tokens += _safe_int(meta.get("thought_tokens")) or 0
        total_tokens += _safe_int(meta.get("total_tokens")) or 0

    return {
        "total_requests": int(agg.total or 0),
        "completed_requests": int(agg.completed or 0),
        "failed_requests": int(agg.failed or 0),
        "pending_requests": int(agg.pending or 0),
        "by_interaction_type": {
            "explain_question": int(agg.explain_question or 0),
            "weakness_analysis": int(agg.weakness_analysis or 0),
            "study_strategy": int(agg.study_strategy or 0),
        },
        "by_provider": [
            {"provider": row[0], "count": int(row[1] or 0)} for row in provider_rows
        ],
        "by_model": [
            {"model": row[0] or "unknown", "count": int(row[1] or 0)} for row in model_rows
        ],
        "tokens": {
            "input_tokens": input_tokens,
            "output_tokens": output_tokens,
            "thought_tokens": thought_tokens,
            "total_tokens": total_tokens,
        },
    }


def list_ai_interactions(
    db: Session,
    *,
    q: str | None = None,
    provider: str | None = None,
    model: str | None = None,
    interaction_type: str | None = None,
    status: str | None = None,
    user_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """List paginated AIInteraction records exposing only safe allowlisted telemetry metadata."""
    filters = _build_ai_filters(
        q=q,
        provider=provider,
        model=model,
        interaction_type=interaction_type,
        status=status,
        user_id=user_id,
        date_from=date_from,
        date_to=date_to,
    )

    stmt = (
        select(AIInteraction)
        .options(joinedload(AIInteraction.user))
        .join(User, User.id == AIInteraction.user_id)
    )
    count_stmt = select(func.count(AIInteraction.id)).join(
        User, User.id == AIInteraction.user_id
    )

    for cond in filters:
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total_items = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    offset = (page - 1) * page_size

    rows = list(
        db.scalars(
            stmt.order_by(AIInteraction.created_at.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )

    items = []
    for row in rows:
        safe_meta = _extract_safe_ai_metadata(row.request_metadata)
        items.append(
            {
                "id": row.id,
                "user_id": row.user_id,
                "user_name": row.user.full_name if row.user else "Unknown",
                "user_email": row.user.email if row.user else "",
                "interaction_type": row.interaction_type,
                "provider": row.provider,
                "model": row.model,
                "status": row.status,
                "processing_duration_ms": _safe_int(safe_meta.get("processing_duration_ms")),
                "input_tokens": _safe_int(safe_meta.get("input_tokens")),
                "output_tokens": _safe_int(safe_meta.get("output_tokens")),
                "thought_tokens": _safe_int(safe_meta.get("thought_tokens")),
                "total_tokens": _safe_int(safe_meta.get("total_tokens")),
                "safe_metadata": safe_meta,
                "created_at": row.created_at,
            }
        )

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
