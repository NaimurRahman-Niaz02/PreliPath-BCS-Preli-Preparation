"""PostgreSQL-first weakness analysis aggregation, trend math, caching, and AI validation."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import time
from typing import Any, Literal
import uuid

from pydantic import ValidationError
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.db.base import DHAKA_TIMEZONE, dhaka_today
from app.models.examination import ExamAttempt, ExamAttemptQuestion
from app.models.learning import AIInteraction, MistakeVaultItem, MistakeVaultReview
from app.models.question_bank import Question, Subject, Topic
from app.models.user import User
from app.schemas.ai import (
    AnalysisPeriod,
    ClassificationType,
    LatestWeaknessAnalysisResponse,
    MistakeVaultAnalyticsSummary,
    SubjectWeaknessStats,
    TopicWeaknessStats,
    TrendStatusType,
    WeaknessAnalysisAIOutput,
    WeaknessAnalysisRequest,
    WeaknessAnalysisResponse,
    WeaknessStatisticsPayload,
)
from app.services.ai.ai_policy import (
    WEAKNESS_ANALYSIS_FEATURE_CODE,
    WEAKNESS_ANALYSIS_TYPE,
    finalize_ai_interaction_failure,
    finalize_ai_interaction_success,
    reserve_ai_quota,
    verify_ai_feature_access,
)
from app.services.ai.context_builder import AIDomainError
from app.services.ai.prompt_templates import (
    WEAKNESS_ANALYSIS_SYSTEM_INSTRUCTION,
    WEAKNESS_PROMPT_VERSION,
    build_weakness_analysis_prompt,
)
from app.services.ai.providers import (
    AIProviderError,
    AIProviderRequest,
    QuestionExplainerProvider,
    get_ai_provider,
)

FINAL_EXAM_STATUSES: tuple[str, str] = ("submitted", "auto_submitted")
DEFAULT_MIN_SAMPLE_SIZE = 5
TREND_DELTA_THRESHOLD_PP = 5.0
PERIOD_DAYS_MAP: dict[str, int] = {
    "last_7_days": 7,
    "last_30_days": 30,
    "last_90_days": 90,
}


@dataclass(frozen=True)
class PeriodWindows:
    """UTC window boundaries derived strictly from Asia/Dhaka local calendar dates."""

    period: AnalysisPeriod
    current_start_utc: datetime | None
    current_end_utc: datetime | None
    previous_start_utc: datetime | None
    previous_end_utc: datetime | None


def _dhaka_day_start_utc(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, 0, 0, 0, tzinfo=DHAKA_TIMEZONE).astimezone(
        timezone.utc
    )


def resolve_period_windows(
    period: AnalysisPeriod,
    *,
    reference_dhaka_date: date | None = None,
) -> PeriodWindows:
    """Resolve current and previous non-overlapping UTC windows using Asia/Dhaka days."""
    if period == "all_time":
        return PeriodWindows(
            period="all_time",
            current_start_utc=None,
            current_end_utc=None,
            previous_start_utc=None,
            previous_end_utc=None,
        )

    days = PERIOD_DAYS_MAP[period]
    today_local = reference_dhaka_date or dhaka_today()
    tomorrow_local = today_local + timedelta(days=1)
    current_start_local = today_local - timedelta(days=days - 1)
    previous_start_local = current_start_local - timedelta(days=days)

    current_start_utc = _dhaka_day_start_utc(current_start_local)
    current_end_utc = _dhaka_day_start_utc(tomorrow_local)
    previous_start_utc = _dhaka_day_start_utc(previous_start_local)
    return PeriodWindows(
        period=period,
        current_start_utc=current_start_utc,
        current_end_utc=current_end_utc,
        previous_start_utc=previous_start_utc,
        previous_end_utc=current_start_utc,
    )


def _compute_ratios(
    correct: int,
    incorrect: int,
    unanswered: int,
) -> tuple[float | None, float | None, float | None, float | None]:
    """Compute zero-safe raw accuracy, rounded accuracy, coverage, and unanswered_rate."""
    answered = correct + incorrect
    total = answered + unanswered

    raw_accuracy = (correct / answered) * 100.0 if answered > 0 else None
    accuracy = round(raw_accuracy, 2) if raw_accuracy is not None else None
    coverage = round((answered / total) * 100.0, 2) if total > 0 else None
    unanswered_rate = round((unanswered / total) * 100.0, 2) if total > 0 else None
    return raw_accuracy, accuracy, coverage, unanswered_rate


def _classify_performance(
    *,
    accuracy: float | None,
    coverage: float | None,
    answered: int,
    min_sample_size: int,
) -> ClassificationType:
    if answered < min_sample_size or accuracy is None or coverage is None:
        return "insufficient_data"
    if accuracy >= 75.0 and coverage >= 60.0:
        return "strong"
    if accuracy < 55.0:
        return "weak"
    return "moderate"


def _compute_trend(
    *,
    current_raw_accuracy: float | None,
    current_answered: int,
    previous_raw_accuracy: float | None,
    previous_answered: int,
    min_sample_size: int,
) -> tuple[float | None, float | None, TrendStatusType]:
    prev_acc_rounded = (
        round(previous_raw_accuracy, 2) if previous_raw_accuracy is not None else None
    )
    if (
        current_raw_accuracy is None
        or previous_raw_accuracy is None
        or current_answered < min_sample_size
        or previous_answered < min_sample_size
    ):
        return prev_acc_rounded, None, "insufficient_history"

    delta_pp = round(current_raw_accuracy - previous_raw_accuracy, 2)
    if delta_pp >= TREND_DELTA_THRESHOLD_PP:
        return prev_acc_rounded, delta_pp, "improving"
    if delta_pp <= -TREND_DELTA_THRESHOLD_PP:
        return prev_acc_rounded, delta_pp, "declining"
    return prev_acc_rounded, delta_pp, "stable"


def _filtered_attempt_ids(
    db: Session,
    user_id: uuid.UUID,
    *,
    start_utc: datetime | None,
    end_utc: datetime | None,
) -> list[uuid.UUID]:
    stmt = (
        select(ExamAttempt.id)
        .where(
            ExamAttempt.user_id == user_id,
            ExamAttempt.status.in_(FINAL_EXAM_STATUSES),
            ExamAttempt.submitted_at.is_not(None),
        )
        .order_by(ExamAttempt.submitted_at.asc(), ExamAttempt.id.asc())
    )
    if start_utc is not None:
        stmt = stmt.where(ExamAttempt.submitted_at >= start_utc)
    if end_utc is not None:
        stmt = stmt.where(ExamAttempt.submitted_at < end_utc)
    return list(db.scalars(stmt).all())


def _aggregate_attempt_questions(
    db: Session,
    attempt_ids: list[uuid.UUID],
) -> tuple[
    tuple[int, int, int],
    dict[uuid.UUID, dict[str, Any]],
    dict[uuid.UUID, dict[str, Any]],
]:
    """SQL-aggregate ExamAttemptQuestion outcomes without touching MistakeVault."""
    if not attempt_ids:
        return (0, 0, 0), {}, {}

    eff_subject_id = func.coalesce(ExamAttemptQuestion.subject_id, Question.subject_id)
    eff_topic_id = func.coalesce(ExamAttemptQuestion.topic_id, Question.topic_id)
    eff_subject_name = func.coalesce(
        func.nullif(ExamAttemptQuestion.subject_name_snapshot, ""),
        Subject.name_bn,
        Subject.name,
        "অনির্ধারিত বিষয়",
    )
    eff_topic_name = func.coalesce(
        func.nullif(ExamAttemptQuestion.topic_name_snapshot, ""),
        Topic.name_bn,
        Topic.name,
        "অনির্ধারিত টপিক",
    )

    correct_expr = func.coalesce(
        func.sum(case((ExamAttemptQuestion.result_status == "correct", 1), else_=0)), 0
    )
    incorrect_expr = func.coalesce(
        func.sum(case((ExamAttemptQuestion.result_status == "incorrect", 1), else_=0)),
        0,
    )
    unanswered_expr = func.coalesce(
        func.sum(
            case(
                (
                    ExamAttemptQuestion.result_status.in_(("unanswered", None)),
                    1,
                ),
                else_=case(
                    (
                        ~ExamAttemptQuestion.result_status.in_(
                            ("correct", "incorrect")
                        ),
                        1,
                    ),
                    else_=0,
                ),
            )
        ),
        0,
    )

    rows = db.execute(
        select(
            eff_subject_id.label("subject_id"),
            eff_topic_id.label("topic_id"),
            func.max(eff_subject_name).label("subject_name"),
            func.max(Subject.slug).label("subject_slug"),
            func.max(eff_topic_name).label("topic_name"),
            correct_expr.label("correct"),
            incorrect_expr.label("incorrect"),
            unanswered_expr.label("unanswered"),
        )
        .select_from(ExamAttemptQuestion)
        .join(Question, Question.id == ExamAttemptQuestion.question_id)
        .outerjoin(Subject, Subject.id == eff_subject_id)
        .outerjoin(Topic, Topic.id == eff_topic_id)
        .where(ExamAttemptQuestion.attempt_id.in_(attempt_ids))
        .group_by(eff_subject_id, eff_topic_id)
    ).all()

    total_correct = 0
    total_incorrect = 0
    total_unanswered = 0
    subjects_map: dict[uuid.UUID, dict[str, Any]] = {}
    topics_map: dict[uuid.UUID, dict[str, Any]] = {}

    for row in rows:
        c = int(row.correct or 0)
        i = int(row.incorrect or 0)
        u = int(row.unanswered or 0)
        total_correct += c
        total_incorrect += i
        total_unanswered += u

        sid = row.subject_id
        tid = row.topic_id
        s_name = str(row.subject_name or "অনির্ধারিত বিষয়")
        t_name = str(row.topic_name or "অনির্ধারিত টপিক")

        if sid is not None:
            s_entry = subjects_map.setdefault(
                sid,
                {
                    "subject_id": sid,
                    "subject_name": s_name,
                    "subject_slug": row.subject_slug,
                    "correct": 0,
                    "incorrect": 0,
                    "unanswered": 0,
                },
            )
            s_entry["correct"] += c
            s_entry["incorrect"] += i
            s_entry["unanswered"] += u
            if not s_entry["subject_slug"] and row.subject_slug:
                s_entry["subject_slug"] = row.subject_slug

        if tid is not None and sid is not None:
            t_entry = topics_map.setdefault(
                tid,
                {
                    "topic_id": tid,
                    "subject_id": sid,
                    "subject_name": s_name,
                    "subject_slug": row.subject_slug,
                    "topic_name": t_name,
                    "correct": 0,
                    "incorrect": 0,
                    "unanswered": 0,
                },
            )
            t_entry["correct"] += c
            t_entry["incorrect"] += i
            t_entry["unanswered"] += u

    return (total_correct, total_incorrect, total_unanswered), subjects_map, topics_map


def _aggregate_mistake_vault_signals(
    db: Session,
    user_id: uuid.UUID,
    *,
    start_utc: datetime | None,
    end_utc: datetime | None,
) -> tuple[
    MistakeVaultAnalyticsSummary,
    dict[uuid.UUID, dict[str, int]],
    dict[uuid.UUID, dict[str, int]],
    dict[str, Any],
]:
    """Aggregate Mistake Vault recurrence & revision metrics separately from exam attempts."""
    eff_subject_id = func.coalesce(MistakeVaultItem.subject_id_snapshot, Question.subject_id)
    eff_topic_id = func.coalesce(MistakeVaultItem.topic_id_snapshot, Question.topic_id)

    item_summary_row = db.execute(
        select(
            func.coalesce(
                func.sum(case((MistakeVaultItem.status == "active", 1), else_=0)), 0
            ).label("active_items"),
            func.coalesce(
                func.sum(case((MistakeVaultItem.status == "mastered", 1), else_=0)), 0
            ).label("mastered_items"),
            func.coalesce(
                func.sum(case((MistakeVaultItem.status == "archived", 1), else_=0)), 0
            ).label("archived_items"),
            func.count(MistakeVaultItem.id).label("total_tracked_items"),
            func.coalesce(func.sum(MistakeVaultItem.wrong_count), 0).label(
                "cumulative_wrong_count"
            ),
            func.coalesce(func.sum(MistakeVaultItem.skipped_count), 0).label(
                "cumulative_skipped_count"
            ),
            func.coalesce(
                func.sum(
                    case(
                        (
                            (MistakeVaultItem.wrong_count + MistakeVaultItem.skipped_count)
                            >= 2,
                            1,
                        ),
                        else_=0,
                    )
                ),
                0,
            ).label("multi_retry_items"),
            func.max(MistakeVaultItem.updated_at).label("max_item_updated_at"),
        ).where(MistakeVaultItem.user_id == user_id)
    ).one()

    review_stmt = (
        select(
            func.count(MistakeVaultReview.id).label("reviews_in_period"),
            func.coalesce(
                func.sum(case((MistakeVaultReview.result_status == "correct", 1), else_=0)),
                0,
            ).label("correct_retries"),
            func.coalesce(
                func.sum(
                    case((MistakeVaultReview.result_status == "incorrect", 1), else_=0)
                ),
                0,
            ).label("incorrect_retries"),
            func.coalesce(
                func.sum(
                    case((MistakeVaultReview.result_status == "unanswered", 1), else_=0)
                ),
                0,
            ).label("skipped_retries"),
            func.max(MistakeVaultReview.reviewed_at).label("max_reviewed_at"),
        )
        .select_from(MistakeVaultReview)
        .join(MistakeVaultItem, MistakeVaultItem.id == MistakeVaultReview.vault_item_id)
        .where(MistakeVaultItem.user_id == user_id)
    )
    if start_utc is not None:
        review_stmt = review_stmt.where(MistakeVaultReview.reviewed_at >= start_utc)
    if end_utc is not None:
        review_stmt = review_stmt.where(MistakeVaultReview.reviewed_at < end_utc)
    review_row = db.execute(review_stmt).one()

    grouped_vault_rows = db.execute(
        select(
            eff_subject_id.label("subject_id"),
            eff_topic_id.label("topic_id"),
            func.count(MistakeVaultItem.id).label("item_count"),
            func.coalesce(
                func.sum(case((MistakeVaultItem.status == "active", 1), else_=0)), 0
            ).label("active_mistakes"),
            func.coalesce(
                func.sum(case((MistakeVaultItem.status == "mastered", 1), else_=0)), 0
            ).label("mastered_mistakes"),
            func.coalesce(func.sum(MistakeVaultItem.wrong_count), 0).label(
                "wrong_count"
            ),
            func.coalesce(func.sum(MistakeVaultItem.skipped_count), 0).label(
                "skipped_count"
            ),
        )
        .select_from(MistakeVaultItem)
        .join(Question, Question.id == MistakeVaultItem.question_id)
        .where(MistakeVaultItem.user_id == user_id)
        .group_by(eff_subject_id, eff_topic_id)
    ).all()

    vault_by_subject: dict[uuid.UUID, dict[str, int]] = {}
    vault_by_topic: dict[uuid.UUID, dict[str, int]] = {}

    for row in grouped_vault_rows:
        sid = row.subject_id
        tid = row.topic_id
        active_m = int(row.active_mistakes or 0)
        mastered_m = int(row.mastered_mistakes or 0)
        wrong_m = int(row.wrong_count or 0)
        skip_m = int(row.skipped_count or 0)
        item_cnt = int(row.item_count or 0)

        if sid is not None:
            s_v = vault_by_subject.setdefault(
                sid,
                {
                    "active_mistakes": 0,
                    "mastered_mistakes": 0,
                    "recurring_wrong_count": 0,
                    "recurring_skipped_count": 0,
                },
            )
            s_v["active_mistakes"] += active_m
            s_v["mastered_mistakes"] += mastered_m
            s_v["recurring_wrong_count"] += wrong_m
            s_v["recurring_skipped_count"] += skip_m

        if tid is not None:
            t_v = vault_by_topic.setdefault(
                tid,
                {
                    "recurring_mistakes": 0,
                    "active_mistakes": 0,
                    "mastered_mistakes": 0,
                    "recurring_wrong_count": 0,
                    "recurring_skipped_count": 0,
                },
            )
            t_v["recurring_mistakes"] += item_cnt
            t_v["active_mistakes"] += active_m
            t_v["mastered_mistakes"] += mastered_m
            t_v["recurring_wrong_count"] += wrong_m
            t_v["recurring_skipped_count"] += skip_m

    vault_summary = MistakeVaultAnalyticsSummary(
        active_items=int(item_summary_row.active_items or 0),
        mastered_items=int(item_summary_row.mastered_items or 0),
        archived_items=int(item_summary_row.archived_items or 0),
        total_tracked_items=int(item_summary_row.total_tracked_items or 0),
        cumulative_wrong_count=int(item_summary_row.cumulative_wrong_count or 0),
        cumulative_skipped_count=int(item_summary_row.cumulative_skipped_count or 0),
        multi_retry_items=int(item_summary_row.multi_retry_items or 0),
        reviews_in_period=int(review_row.reviews_in_period or 0),
        correct_retries_in_period=int(review_row.correct_retries or 0),
        incorrect_retries_in_period=int(review_row.incorrect_retries or 0),
        skipped_retries_in_period=int(review_row.skipped_retries or 0),
    )
    freshness_markers = {
        "max_item_updated_at": (
            item_summary_row.max_item_updated_at.isoformat()
            if item_summary_row.max_item_updated_at is not None
            else None
        ),
        "max_reviewed_at": (
            review_row.max_reviewed_at.isoformat()
            if review_row.max_reviewed_at is not None
            else None
        ),
    }
    return vault_summary, vault_by_subject, vault_by_topic, freshness_markers


def compute_weakness_statistics(
    db: Session,
    user_id: uuid.UUID,
    *,
    period: AnalysisPeriod,
    min_sample_size: int = DEFAULT_MIN_SAMPLE_SIZE,
    reference_dhaka_date: date | None = None,
) -> tuple[WeaknessStatisticsPayload, dict[str, Any]]:
    """Compute authoritative PostgreSQL exam stats, trends, and separate Mistake Vault signals."""
    windows = resolve_period_windows(
        period, reference_dhaka_date=reference_dhaka_date
    )

    current_attempt_ids = _filtered_attempt_ids(
        db,
        user_id,
        start_utc=windows.current_start_utc,
        end_utc=windows.current_end_utc,
    )

    if period == "all_time":
        if len(current_attempt_ids) >= 2:
            midpoint = len(current_attempt_ids) // 2
            trend_prev_ids = current_attempt_ids[:midpoint]
            trend_curr_ids = current_attempt_ids[midpoint:]
        else:
            trend_prev_ids = []
            trend_curr_ids = current_attempt_ids
    else:
        trend_prev_ids = _filtered_attempt_ids(
            db,
            user_id,
            start_utc=windows.previous_start_utc,
            end_utc=windows.previous_end_utc,
        )
        trend_curr_ids = current_attempt_ids

    (curr_c, curr_i, curr_u), curr_subj_map, curr_topic_map = (
        _aggregate_attempt_questions(db, current_attempt_ids)
    )
    if trend_curr_ids == current_attempt_ids:
        trend_curr_totals = (curr_c, curr_i, curr_u)
        trend_curr_subj_map = curr_subj_map
        trend_curr_topic_map = curr_topic_map
    else:
        trend_curr_totals, trend_curr_subj_map, trend_curr_topic_map = (
            _aggregate_attempt_questions(db, trend_curr_ids)
        )

    (prev_c, prev_i, prev_u), prev_subj_map, prev_topic_map = (
        _aggregate_attempt_questions(db, trend_prev_ids)
    )

    vault_summary, vault_by_subject, vault_by_topic, vault_markers = (
        _aggregate_mistake_vault_signals(
            db,
            user_id,
            start_utc=windows.current_start_utc,
            end_utc=windows.current_end_utc,
        )
    )

    curr_raw_acc, overall_acc, overall_cov, overall_unans = _compute_ratios(
        curr_c, curr_i, curr_u
    )
    trend_curr_raw_acc, _, _, _ = _compute_ratios(*trend_curr_totals)
    prev_raw_acc, _, _, _ = _compute_ratios(prev_c, prev_i, prev_u)

    overall_prev_acc, overall_delta_pp, overall_trend = _compute_trend(
        current_raw_accuracy=trend_curr_raw_acc,
        current_answered=trend_curr_totals[0] + trend_curr_totals[1],
        previous_raw_accuracy=prev_raw_acc,
        previous_answered=prev_c + prev_i,
        min_sample_size=min_sample_size,
    )

    subjects_out: list[SubjectWeaknessStats] = []
    for sid, sdata in curr_subj_map.items():
        c, i, u = sdata["correct"], sdata["incorrect"], sdata["unanswered"]
        answered = c + i
        total = answered + u
        raw_acc, acc, cov, unans = _compute_ratios(c, i, u)
        sample_ok = answered >= min_sample_size
        classification = _classify_performance(
            accuracy=acc,
            coverage=cov,
            answered=answered,
            min_sample_size=min_sample_size,
        )

        t_curr = trend_curr_subj_map.get(sid, {"correct": 0, "incorrect": 0, "unanswered": 0})
        t_curr_raw_acc, _, _, _ = _compute_ratios(
            t_curr["correct"], t_curr["incorrect"], t_curr["unanswered"]
        )
        p_s = prev_subj_map.get(sid, {"correct": 0, "incorrect": 0, "unanswered": 0})
        p_raw_acc, _, _, _ = _compute_ratios(
            p_s["correct"], p_s["incorrect"], p_s["unanswered"]
        )
        prev_s_acc, s_delta_pp, s_trend = _compute_trend(
            current_raw_accuracy=t_curr_raw_acc,
            current_answered=t_curr["correct"] + t_curr["incorrect"],
            previous_raw_accuracy=p_raw_acc,
            previous_answered=p_s["correct"] + p_s["incorrect"],
            min_sample_size=min_sample_size,
        )

        v_s = vault_by_subject.get(sid, {})
        subjects_out.append(
            SubjectWeaknessStats(
                subject_id=sid,
                subject_name=sdata["subject_name"],
                subject_slug=sdata["subject_slug"],
                total_questions=total,
                answered_questions=answered,
                correct=c,
                incorrect=i,
                unanswered=u,
                accuracy=acc,
                coverage=cov,
                unanswered_rate=unans,
                sample_sufficient=sample_ok,
                classification=classification,
                previous_accuracy=prev_s_acc,
                accuracy_delta_pp=s_delta_pp,
                trend_status=s_trend,
                active_mistakes=v_s.get("active_mistakes", 0),
                mastered_mistakes=v_s.get("mastered_mistakes", 0),
                recurring_wrong_count=v_s.get("recurring_wrong_count", 0),
                recurring_skipped_count=v_s.get("recurring_skipped_count", 0),
            )
        )

    # Sort weak subjects first, then by lowest accuracy
    classification_rank = {
        "weak": 0,
        "moderate": 1,
        "strong": 2,
        "insufficient_data": 3,
    }
    subjects_out.sort(
        key=lambda item: (
            classification_rank[item.classification],
            item.accuracy if item.accuracy is not None else 101.0,
            -item.total_questions,
            item.subject_name,
        )
    )

    topics_out: list[TopicWeaknessStats] = []
    for tid, tdata in curr_topic_map.items():
        c, i, u = tdata["correct"], tdata["incorrect"], tdata["unanswered"]
        answered = c + i
        total = answered + u
        raw_acc, acc, cov, unans = _compute_ratios(c, i, u)
        sample_ok = answered >= min_sample_size
        classification = _classify_performance(
            accuracy=acc,
            coverage=cov,
            answered=answered,
            min_sample_size=min_sample_size,
        )

        t_curr = trend_curr_topic_map.get(tid, {"correct": 0, "incorrect": 0, "unanswered": 0})
        t_curr_raw_acc, _, _, _ = _compute_ratios(
            t_curr["correct"], t_curr["incorrect"], t_curr["unanswered"]
        )
        p_t = prev_topic_map.get(tid, {"correct": 0, "incorrect": 0, "unanswered": 0})
        p_raw_acc, _, _, _ = _compute_ratios(
            p_t["correct"], p_t["incorrect"], p_t["unanswered"]
        )
        prev_t_acc, t_delta_pp, t_trend = _compute_trend(
            current_raw_accuracy=t_curr_raw_acc,
            current_answered=t_curr["correct"] + t_curr["incorrect"],
            previous_raw_accuracy=p_raw_acc,
            previous_answered=p_t["correct"] + p_t["incorrect"],
            min_sample_size=min_sample_size,
        )

        v_t = vault_by_topic.get(tid, {})
        topics_out.append(
            TopicWeaknessStats(
                topic_id=tid,
                subject_id=tdata["subject_id"],
                subject_name=tdata["subject_name"],
                subject_slug=tdata["subject_slug"],
                topic_name=tdata["topic_name"],
                total_questions=total,
                answered_questions=answered,
                correct=c,
                incorrect=i,
                unanswered=u,
                accuracy=acc,
                coverage=cov,
                unanswered_rate=unans,
                sample_sufficient=sample_ok,
                classification=classification,
                previous_accuracy=prev_t_acc,
                accuracy_delta_pp=t_delta_pp,
                trend_status=t_trend,
                recurring_mistakes=v_t.get("recurring_mistakes", 0),
                active_mistakes=v_t.get("active_mistakes", 0),
                mastered_mistakes=v_t.get("mastered_mistakes", 0),
                recurring_wrong_count=v_t.get("recurring_wrong_count", 0),
                recurring_skipped_count=v_t.get("recurring_skipped_count", 0),
            )
        )

    topics_out.sort(
        key=lambda item: (
            classification_rank[item.classification],
            item.accuracy if item.accuracy is not None else 101.0,
            -item.recurring_mistakes,
            -item.total_questions,
            item.topic_name,
        )
    )

    stats = WeaknessStatisticsPayload(
        period=period,
        timezone="Asia/Dhaka",
        min_sample_size=min_sample_size,
        total_exams=len(current_attempt_ids),
        total_questions=curr_c + curr_i + curr_u,
        answered_questions=curr_c + curr_i,
        correct=curr_c,
        incorrect=curr_i,
        unanswered=curr_u,
        accuracy=overall_acc,
        coverage=overall_cov,
        unanswered_rate=overall_unans,
        previous_accuracy=overall_prev_acc,
        accuracy_delta_pp=overall_delta_pp,
        trend_status=overall_trend,
        mistake_vault_summary=vault_summary,
        subjects=subjects_out,
        topics=topics_out,
    )

    latest_exam_at = db.scalar(
        select(func.max(ExamAttempt.submitted_at)).where(
            ExamAttempt.user_id == user_id,
            ExamAttempt.status.in_(FINAL_EXAM_STATUSES),
        )
    )
    freshness = {
        "latest_exam_submitted_at": (
            latest_exam_at.isoformat() if latest_exam_at is not None else None
        ),
        "attempt_ids": [str(aid) for aid in current_attempt_ids],
        **vault_markers,
    }
    return stats, freshness


def _compute_analysis_fingerprint(
    *,
    user_id: uuid.UUID,
    period: AnalysisPeriod,
    language: Literal["bn", "en"],
    prompt_version: str,
    model_name: str,
    statistics: WeaknessStatisticsPayload,
    freshness: dict[str, Any],
) -> str:
    payload = {
        "user_id": str(user_id),
        "period": period,
        "language": language,
        "prompt_version": prompt_version,
        "model_name": model_name,
        "statistics": statistics.model_dump(mode="json"),
        "freshness": freshness,
    }
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _validate_ai_references(
    output: WeaknessAnalysisAIOutput,
    statistics: WeaknessStatisticsPayload,
) -> WeaknessAnalysisAIOutput:
    """Reject hallucinated subject/topic UUIDs and enforce insufficient-data classification guard."""
    allowed_subjects = {s.subject_id for s in statistics.subjects}
    subject_sample_ok = {s.subject_id: s.sample_sufficient for s in statistics.subjects}
    topic_to_subject = {t.topic_id: t.subject_id for t in statistics.topics}

    for subj in output.subject_analyses:
        if subj.subject_id not in allowed_subjects:
            raise AIProviderError(
                "AI বিশ্লেষণে অজানা বিষয়ের তথ্য পাওয়া গেছে। অনুগ্রহ করে আবার চেষ্টা করুন।",
                code="provider_invalid_response",
                status_code=502,
                failure_category="invalid_subject_reference",
            )
        if not subject_sample_ok.get(subj.subject_id, False):
            subj.classification = "insufficient_data"

        for wt in subj.weak_topics:
            parent_sid = topic_to_subject.get(wt.topic_id)
            if parent_sid is None or parent_sid != subj.subject_id:
                raise AIProviderError(
                    "AI বিশ্লেষণে অজানা টপিকের তথ্য পাওয়া গেছে। অনুগ্রহ করে আবার চেষ্টা করুন।",
                    code="provider_invalid_response",
                    status_code=502,
                    failure_category="invalid_topic_reference",
                )

    for pat in output.recurring_patterns:
        if pat.subject_id is not None and pat.subject_id not in allowed_subjects:
            raise AIProviderError(
                "AI বিশ্লেষণে অজানা বিষয়ের প্যাটার্ন পাওয়া গেছে।",
                code="provider_invalid_response",
                status_code=502,
                failure_category="invalid_subject_reference",
            )
        if pat.topic_id is not None:
            parent_sid = topic_to_subject.get(pat.topic_id)
            if parent_sid is None or (
                pat.subject_id is not None and parent_sid != pat.subject_id
            ):
                raise AIProviderError(
                    "AI বিশ্লেষণে অজানা টপিকের প্যাটার্ন পাওয়া গেছে।",
                    code="provider_invalid_response",
                    status_code=502,
                    failure_category="invalid_topic_reference",
                )

    for rec in output.recommendations:
        if rec.subject_id not in allowed_subjects:
            raise AIProviderError(
                "AI পরামর্শে অজানা বিষয়ের তথ্য পাওয়া গেছে।",
                code="provider_invalid_response",
                status_code=502,
                failure_category="invalid_subject_reference",
            )
        if rec.topic_id is not None:
            parent_sid = topic_to_subject.get(rec.topic_id)
            if parent_sid is None or parent_sid != rec.subject_id:
                raise AIProviderError(
                    "AI পরামর্শে অজানা টপিকের তথ্য পাওয়া গেছে।",
                    code="provider_invalid_response",
                    status_code=502,
                    failure_category="invalid_topic_reference",
                )

    return output


def _resolve_data_status(
    statistics: WeaknessStatisticsPayload,
) -> tuple[bool, Literal["ready", "partial_data", "no_completed_exams"], str | None]:
    if statistics.total_exams == 0 or statistics.total_questions == 0:
        return (
            False,
            "no_completed_exams",
            "এই সময়সীমায় আপনার কোনো সম্পন্ন পরীক্ষা পাওয়া যায়নি। দুর্বলতার বিশ্লেষণ পেতে প্রথমে একটি পরীক্ষা সম্পন্ন করুন।",
        )
    has_confident_subject = any(s.sample_sufficient for s in statistics.subjects)
    has_confident_topic = any(t.sample_sufficient for t in statistics.topics)
    if not has_confident_subject and not has_confident_topic:
        return (
            True,
            "partial_data",
            "পর্যাপ্ত সংখ্যক উত্তর দেওয়া প্রশ্ন না থাকায় প্রাথমিক পরিসংখ্যান দেখানো হচ্ছে।",
        )
    return True, "ready", None


def _find_cached_interaction(
    db: Session,
    *,
    user_id: uuid.UUID,
    period: AnalysisPeriod,
    fingerprint: str | None = None,
) -> AIInteraction | None:
    stmt = (
        select(AIInteraction)
        .where(
            AIInteraction.user_id == user_id,
            AIInteraction.interaction_type == WEAKNESS_ANALYSIS_TYPE,
            AIInteraction.status == "completed",
            AIInteraction.request_metadata["period"].astext == period,
        )
        .order_by(AIInteraction.created_at.desc())
        .limit(1)
    )
    if fingerprint is not None:
        stmt = stmt.where(
            AIInteraction.request_metadata["fingerprint"].astext == fingerprint
        )
    return db.scalar(stmt)


def _parse_saved_analysis(interaction: AIInteraction) -> WeaknessAnalysisAIOutput | None:
    if not interaction.response_text:
        return None
    try:
        return WeaknessAnalysisAIOutput.model_validate_json(interaction.response_text)
    except (ValidationError, json.JSONDecodeError, ValueError):
        return None


def generate_or_get_weakness_analysis(
    db: Session,
    user: User,
    request_payload: WeaknessAnalysisRequest,
    *,
    provider: QuestionExplainerProvider | None = None,
    min_sample_size: int = DEFAULT_MIN_SAMPLE_SIZE,
    reference_dhaka_date: date | None = None,
) -> WeaknessAnalysisResponse:
    """Compute PostgreSQL stats, return valid cached AI analysis, or generate a new one."""
    # Verify plan access before returning any cached or fresh analysis
    verify_ai_feature_access(
        db,
        user_id=user.id,
        feature_code=WEAKNESS_ANALYSIS_FEATURE_CODE,
    )

    try:
        active_provider = provider if provider is not None else get_ai_provider()
    except AIProviderError as exc:
        raise AIDomainError(
            exc.message, code=exc.code, status_code=exc.status_code
        ) from exc

    statistics, freshness = compute_weakness_statistics(
        db,
        user.id,
        period=request_payload.period,
        min_sample_size=min_sample_size,
        reference_dhaka_date=reference_dhaka_date,
    )
    has_data, data_status, status_msg = _resolve_data_status(statistics)

    if not has_data:
        return WeaknessAnalysisResponse(
            interaction_id=None,
            period=request_payload.period,
            generated_at=None,
            cached=False,
            is_stale=False,
            has_sufficient_data=False,
            data_status=data_status,
            message=status_msg,
            statistics=statistics,
            analysis=None,
        )

    fingerprint = _compute_analysis_fingerprint(
        user_id=user.id,
        period=request_payload.period,
        language=request_payload.language,
        prompt_version=WEAKNESS_PROMPT_VERSION,
        model_name=active_provider.model_name,
        statistics=statistics,
        freshness=freshness,
    )

    if not request_payload.force_refresh:
        cached_row = _find_cached_interaction(
            db,
            user_id=user.id,
            period=request_payload.period,
            fingerprint=fingerprint,
        )
        if cached_row is not None:
            parsed_cached = _parse_saved_analysis(cached_row)
            if parsed_cached is not None:
                return WeaknessAnalysisResponse(
                    interaction_id=cached_row.id,
                    period=request_payload.period,
                    generated_at=cached_row.created_at,
                    cached=True,
                    is_stale=False,
                    has_sufficient_data=True,
                    data_status=data_status,
                    message=status_msg,
                    statistics=statistics,
                    analysis=parsed_cached,
                )

    initial_meta: dict[str, Any] = {
        "period": request_payload.period,
        "language": request_payload.language,
        "model": active_provider.model_name,
        "prompt_version": WEAKNESS_PROMPT_VERSION,
        "fingerprint": fingerprint,
        "total_exams": statistics.total_exams,
        "total_questions": statistics.total_questions,
    }

    reserved = reserve_ai_quota(
        db,
        user_id=user.id,
        feature_code=WEAKNESS_ANALYSIS_FEATURE_CODE,
        interaction_type=WEAKNESS_ANALYSIS_TYPE,
        question_id=None,
        provider_name=active_provider.provider_name,
        model_name=active_provider.model_name,
        request_metadata=initial_meta,
    )

    prompt = build_weakness_analysis_prompt(
        statistics, language=request_payload.language
    )
    provider_request = AIProviderRequest(
        system_instruction=WEAKNESS_ANALYSIS_SYSTEM_INSTRUCTION,
        prompt=prompt,
        language=request_payload.language,
        prompt_version=WEAKNESS_PROMPT_VERSION,
        context_summary={
            "statistics": statistics.model_dump(mode="json"),
        },
    )

    started_monotonic = time.monotonic()
    try:
        result = active_provider.generate_weakness_analysis(provider_request)
        validated_analysis = _validate_ai_references(result.output, statistics)
    except AIProviderError as exc:
        duration_ms = max(0, int((time.monotonic() - started_monotonic) * 1000))
        finalize_ai_interaction_failure(
            db,
            user_id=user.id,
            interaction_id=reserved.interaction_id,
            reserved_usage_date=reserved.reserved_usage_date,
            failure_category=exc.failure_category,
            duration_ms=duration_ms,
        )
        raise AIDomainError(
            exc.message, code=exc.code, status_code=exc.status_code
        ) from exc
    except Exception as exc:
        duration_ms = max(0, int((time.monotonic() - started_monotonic) * 1000))
        finalize_ai_interaction_failure(
            db,
            user_id=user.id,
            interaction_id=reserved.interaction_id,
            reserved_usage_date=reserved.reserved_usage_date,
            failure_category="unexpected_error",
            duration_ms=duration_ms,
        )
        raise AIDomainError(
            "এই মুহূর্তে AI বিশ্লেষণ তৈরি করা যাচ্ছে না। অনুগ্রহ করে পরে আবার চেষ্টা করুন।",
            code="provider_unavailable",
            status_code=503,
        ) from exc

    telemetry: dict[str, Any] = {
        "model": result.model,
        "processing_duration_ms": result.duration_ms,
    }
    if result.input_tokens is not None:
        telemetry["input_tokens"] = result.input_tokens
    if result.output_tokens is not None:
        telemetry["output_tokens"] = result.output_tokens
    if result.thought_tokens is not None:
        telemetry["thought_tokens"] = result.thought_tokens
    if result.total_tokens is not None:
        telemetry["total_tokens"] = result.total_tokens
    if result.provider_request_id:
        telemetry["provider_request_id"] = result.provider_request_id

    finalize_ai_interaction_success(
        db,
        interaction_id=reserved.interaction_id,
        model_name=result.model,
        response_text=validated_analysis.model_dump_json(),
        telemetry_metadata=telemetry,
    )

    saved_row = db.get(AIInteraction, reserved.interaction_id)
    generated_at = (
        saved_row.created_at if saved_row is not None else datetime.now(timezone.utc)
    )

    return WeaknessAnalysisResponse(
        interaction_id=reserved.interaction_id,
        period=request_payload.period,
        generated_at=generated_at,
        cached=False,
        is_stale=False,
        has_sufficient_data=True,
        data_status=data_status,
        message=status_msg,
        statistics=statistics,
        analysis=validated_analysis,
    )


def get_latest_weakness_analysis(
    db: Session,
    user: User,
    *,
    period: AnalysisPeriod = "last_30_days",
    language: Literal["bn", "en"] = "bn",
    provider: QuestionExplainerProvider | None = None,
    min_sample_size: int = DEFAULT_MIN_SAMPLE_SIZE,
    reference_dhaka_date: date | None = None,
) -> LatestWeaknessAnalysisResponse:
    """Return latest saved analysis (never calling Gemini) paired with live PostgreSQL stats."""
    verify_ai_feature_access(
        db,
        user_id=user.id,
        feature_code=WEAKNESS_ANALYSIS_FEATURE_CODE,
    )

    statistics, freshness = compute_weakness_statistics(
        db,
        user.id,
        period=period,
        min_sample_size=min_sample_size,
        reference_dhaka_date=reference_dhaka_date,
    )
    has_data, data_status, status_msg = _resolve_data_status(statistics)

    latest_row = _find_cached_interaction(
        db,
        user_id=user.id,
        period=period,
    )
    if latest_row is None:
        return LatestWeaknessAnalysisResponse(
            has_saved_analysis=False,
            interaction_id=None,
            period=period,
            generated_at=None,
            cached=False,
            is_stale=False,
            has_sufficient_data=has_data,
            data_status=data_status,
            message=status_msg,
            statistics=statistics,
            analysis=None,
        )

    parsed_analysis = _parse_saved_analysis(latest_row)
    if parsed_analysis is None:
        return LatestWeaknessAnalysisResponse(
            has_saved_analysis=False,
            interaction_id=None,
            period=period,
            generated_at=None,
            cached=False,
            is_stale=False,
            has_sufficient_data=has_data,
            data_status=data_status,
            message=status_msg,
            statistics=statistics,
            analysis=None,
        )

    try:
        active_provider = provider if provider is not None else get_ai_provider()
        active_model = active_provider.model_name
    except AIProviderError:
        active_model = latest_row.model or ""

    expected_fingerprint = _compute_analysis_fingerprint(
        user_id=user.id,
        period=period,
        language=language,
        prompt_version=WEAKNESS_PROMPT_VERSION,
        model_name=active_model,
        statistics=statistics,
        freshness=freshness,
    )
    saved_fingerprint = (latest_row.request_metadata or {}).get("fingerprint")
    is_stale = saved_fingerprint != expected_fingerprint

    return LatestWeaknessAnalysisResponse(
        has_saved_analysis=True,
        interaction_id=latest_row.id,
        period=period,
        generated_at=latest_row.created_at,
        cached=True,
        is_stale=is_stale,
        has_sufficient_data=has_data,
        data_status=data_status,
        message=status_msg,
        statistics=statistics,
        analysis=parsed_analysis,
    )
