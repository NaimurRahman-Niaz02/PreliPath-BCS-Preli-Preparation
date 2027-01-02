"""AI Study Plan generation, strict schedule validation, persistence, and progress tracking."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
from typing import Any
import uuid

from pydantic import ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, selectinload

from app.core.rate_limit import PostgreSQLRateLimiter
from app.db.base import dhaka_today, utc_now
from app.models.examination import Exam, ExamMode
from app.models.learning import AIInteraction, StudyPlan, StudyPlanTask
from app.models.question_bank import Subject, Topic
from app.models.user import User
from app.schemas.ai import (
    StudyPlanCreateRequest,
    StudyPlanHistoryItem,
    StudyPlanHistoryResponse,
    StudyPlanProgressPublic,
    StudyPlanPublic,
    StudyPlanResponse,
    StudyPlanTaskPublic,
    StudyStrategyAIOutput,
    StudyStrategyTaskAIOutput,
    StudyTaskStatus,
    WeaknessStatisticsPayload,
)
from app.services.ai.ai_policy import (
    STUDY_STRATEGY_FEATURE_CODE,
    STUDY_STRATEGY_TYPE,
    WEAKNESS_ANALYSIS_TYPE,
    finalize_ai_interaction_failure,
    finalize_ai_interaction_success,
    reserve_ai_quota,
    verify_ai_feature_access,
)
from app.services.ai.context_builder import AIDomainError
from app.services.ai.prompt_templates import (
    STUDY_STRATEGY_PROMPT_VERSION,
    STUDY_STRATEGY_SYSTEM_INSTRUCTION,
    build_study_strategy_prompt,
)
from app.services.ai.providers import (
    AIProviderError,
    AIProviderRequest,
    QuestionExplainerProvider,
    get_ai_provider,
)
from app.services.ai.weakness_analysis_service import compute_weakness_statistics
from app.services.exams.exam_policy import evaluate_exam_access
from app.services.exams.exam_schedule import ExamDomainError, get_daily_schedule_config
from app.services.learning.mistake_vault_policy import (
    MistakeVaultDomainError,
    evaluate_mistake_vault_access,
)

EXAM_ACTIVITY_TO_MODE: dict[str, str] = {
    "quick_commute_exam": "quick_commute",
    "full_mock_exam": "full_mock",
}


@dataclass(frozen=True)
class _NormalizedTask:
    day_number: int
    task_date: date
    position: int
    title: str
    description: str
    activity_type: str
    priority: str
    subject_id: uuid.UUID | None
    topic_id: uuid.UUID | None
    exam_id: uuid.UUID | None
    subject_name_snapshot: str | None
    subject_slug_snapshot: str | None
    topic_name_snapshot: str | None
    exam_slug_snapshot: str | None
    exam_title_snapshot: str | None
    estimated_minutes: int


@dataclass
class _StudyPlanContext:
    plan_type: str
    start_date: date
    end_date: date
    valid_study_days: list[dict[str, Any]]
    day_number_to_date: dict[int, date]
    active_subjects: dict[uuid.UUID, Subject]
    active_topics: dict[uuid.UUID, Topic]
    accessible_exams: dict[uuid.UUID, Exam]
    mistake_vault_accessible: bool
    active_mistakes_count: int
    weakness_stats: WeaknessStatisticsPayload
    prompt_payload: dict[str, Any]
    fingerprint_inputs: dict[str, Any]


def _acquire_study_plan_lock(db: Session, user_id: uuid.UUID) -> None:
    lock_key = PostgreSQLRateLimiter.advisory_lock_key("study_plan_user", str(user_id))
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})


def _compute_progress(tasks: list[StudyPlanTask]) -> StudyPlanProgressPublic:
    total = len(tasks)
    completed = sum(1 for t in tasks if t.status == "completed")
    skipped = sum(1 for t in tasks if t.status == "skipped")
    pending = total - completed - skipped
    total_minutes = sum(t.estimated_minutes for t in tasks)
    completed_minutes = sum(t.estimated_minutes for t in tasks if t.status == "completed")
    completion_pct = round((completed / total) * 100.0, 1) if total > 0 else 0.0
    return StudyPlanProgressPublic(
        total_tasks=total,
        completed_tasks=completed,
        skipped_tasks=skipped,
        pending_tasks=pending,
        completion_percentage=completion_pct,
        total_planned_minutes=total_minutes,
        completed_minutes=completed_minutes,
    )


def _serialize_task(task: StudyPlanTask) -> StudyPlanTaskPublic:
    return StudyPlanTaskPublic(
        id=task.id,
        study_plan_id=task.study_plan_id,
        task_date=task.task_date,
        day_number=task.day_number,
        position=task.position,
        title=task.title,
        description=task.description,
        activity_type=task.activity_type,  # type: ignore[arg-type]
        priority=task.priority,  # type: ignore[arg-type]
        subject_id=task.subject_id,
        topic_id=task.topic_id,
        exam_id=task.exam_id,
        subject_name=task.subject_name_snapshot,
        subject_slug=task.subject_slug_snapshot,
        topic_name=task.topic_name_snapshot,
        exam_slug=task.exam_slug_snapshot,
        exam_title=task.exam_title_snapshot,
        estimated_minutes=task.estimated_minutes,
        status=task.status,  # type: ignore[arg-type]
        completed_at=task.completed_at,
    )


def _serialize_plan(plan: StudyPlan) -> StudyPlanPublic:
    ordered_tasks = sorted(
        plan.tasks,
        key=lambda t: (t.day_number, t.position, str(t.id)),
    )
    return StudyPlanPublic(
        id=plan.id,
        title=plan.title,
        plan_type=plan.plan_type,  # type: ignore[arg-type]
        summary=plan.summary,
        status=plan.status,  # type: ignore[arg-type]
        start_date=plan.start_date,
        end_date=plan.end_date,
        duration_days=plan.duration_days,
        available_minutes_per_day=plan.available_minutes_per_day,
        study_weekdays=list(plan.study_weekdays or []),
        intensity=plan.intensity,  # type: ignore[arg-type]
        language=plan.language,
        target_exam_date=plan.target_exam_date,
        ai_interaction_id=plan.ai_interaction_id,
        preferences_snapshot=dict(plan.preferences_snapshot or {}),
        created_at=plan.created_at,
        updated_at=plan.updated_at,
        progress=_compute_progress(ordered_tasks),
        tasks=[_serialize_task(task) for task in ordered_tasks],
    )


def _gather_study_plan_context(
    db: Session,
    user: User,
    request_payload: StudyPlanCreateRequest,
    *,
    reference_dhaka_date: date | None = None,
) -> _StudyPlanContext:
    start_date = reference_dhaka_date or dhaka_today()
    end_date = start_date + timedelta(days=request_payload.duration_days - 1)

    if (
        request_payload.target_exam_date is not None
        and request_payload.target_exam_date < start_date
    ):
        raise AIDomainError(
            "লক্ষ্য পরীক্ষার তারিখ আজকের তারিখের আগের হতে পারে না।",
            code="invalid_target_exam_date",
            status_code=422,
        )

    weekday_set = set(request_payload.study_weekdays)
    valid_study_days: list[dict[str, Any]] = []
    day_number_to_date: dict[int, date] = {}
    for offset in range(request_payload.duration_days):
        candidate_date = start_date + timedelta(days=offset)
        if candidate_date.weekday() in weekday_set:
            day_num = offset + 1
            valid_study_days.append(
                {
                    "day_number": day_num,
                    "date": candidate_date.isoformat(),
                    "weekday": candidate_date.weekday(),
                }
            )
            day_number_to_date[day_num] = candidate_date

    if not valid_study_days:
        raise AIDomainError(
            "নির্বাচিত সময়সীমায় কোনো সক্রিয় পড়াশোনার দিন পাওয়া যায়নি।",
            code="no_study_days_selected",
            status_code=422,
        )

    # 1. Load active Question Bank subjects & topics
    subjects_list = list(
        db.scalars(
            select(Subject)
            .where(Subject.is_active.is_(True))
            .order_by(Subject.display_order.asc(), Subject.name_bn.asc())
        ).all()
    )
    if not subjects_list:
        raise AIDomainError(
            "বর্তমানে কোনো সক্রিয় বিষয় পাওয়া যায়নি।",
            code="no_active_subjects",
            status_code=422,
        )
    active_subjects = {s.id: s for s in subjects_list}

    for fid in request_payload.focus_subject_ids:
        if fid not in active_subjects:
            raise AIDomainError(
                "নির্বাচিত ফোকাস বিষয়টি সক্রিয় প্রশ্নব্যাংকে পাওয়া যায়নি।",
                code="invalid_focus_subject",
                status_code=422,
            )

    topics_list = list(
        db.scalars(
            select(Topic)
            .where(
                Topic.is_active.is_(True),
                Topic.subject_id.in_(list(active_subjects.keys())),
            )
            .order_by(Topic.name_bn.asc().nullslast(), Topic.name.asc())
        ).all()
    )
    active_topics = {t.id: t for t in topics_list}

    # 2. Load real performance & Weakness Analysis metrics
    weakness_stats, freshness = compute_weakness_statistics(
        db,
        user.id,
        period="last_30_days",
        reference_dhaka_date=start_date,
    )
    has_perf_data = (
        weakness_stats.total_exams > 0
        or weakness_stats.mistake_vault_summary.total_tracked_items > 0
    )
    plan_type = "personalized" if has_perf_data else "starter"

    latest_weakness_row = db.scalar(
        select(AIInteraction)
        .where(
            AIInteraction.user_id == user.id,
            AIInteraction.interaction_type == WEAKNESS_ANALYSIS_TYPE,
            AIInteraction.status == "completed",
        )
        .order_by(AIInteraction.created_at.desc())
        .limit(1)
    )
    latest_weakness_id = str(latest_weakness_row.id) if latest_weakness_row else None

    # 3. Check Mistake Vault entitlement
    mistake_vault_accessible = True
    try:
        evaluate_mistake_vault_access(db, user.id)
    except MistakeVaultDomainError:
        mistake_vault_accessible = False

    # 4. Load published & accessible exams (respecting daily schedule setting)
    daily_cfg = get_daily_schedule_config(db)
    exams_list = list(
        db.scalars(
            select(Exam)
            .join(ExamMode, ExamMode.id == Exam.exam_mode_id)
            .options(selectinload(Exam.exam_mode))
            .where(
                Exam.status == "published",
                ExamMode.is_active.is_(True),
            )
            .order_by(Exam.published_at.desc().nullslast(), Exam.created_at.desc())
        ).all()
    )

    accessible_exams: dict[uuid.UUID, Exam] = {}
    prompt_exams: list[dict[str, Any]] = []
    for exam in exams_list:
        if exam.availability_type == "daily_scheduled" and not daily_cfg.enabled:
            continue
        is_accessible = True
        try:
            evaluate_exam_access(db, user.id, exam.exam_mode)
        except ExamDomainError:
            is_accessible = False
        if is_accessible:
            accessible_exams[exam.id] = exam
            prompt_exams.append(
                {
                    "exam_id": str(exam.id),
                    "slug": exam.slug,
                    "title": exam.title_bn or exam.title,
                    "mode_code": exam.exam_mode.code,
                    "availability_type": exam.availability_type,
                    "duration_minutes": max(1, exam.exam_mode.duration_seconds // 60),
                    "accessible": True,
                }
            )

    # Map subject/topic metrics into compact context entries
    subj_perf_map = {s.subject_id: s for s in weakness_stats.subjects}
    topic_perf_map = {t.topic_id: t for t in weakness_stats.topics}

    focus_set = set(request_payload.focus_subject_ids)
    prompt_subjects: list[dict[str, Any]] = []
    for s in subjects_list:
        sp = subj_perf_map.get(s.id)
        prompt_subjects.append(
            {
                "subject_id": str(s.id),
                "name": s.name_bn,
                "classification": sp.classification if sp else "insufficient_data",
                "accuracy": sp.accuracy if sp else None,
                "active_mistakes": sp.active_mistakes if sp else 0,
                "is_focus": s.id in focus_set,
            }
        )

    # Cap topics sent to prompt so Gemini payload stays focused & fast (~<=45 topics).
    def _topic_sort_key(t: Topic) -> tuple[int, int, int, str]:
        tp = topic_perf_map.get(t.id)
        is_focus = 0 if t.subject_id in focus_set else 1
        cls_rank = {"weak": 0, "moderate": 1, "insufficient_data": 2, "strong": 3}.get(
            tp.classification if tp else "insufficient_data", 2
        )
        mistakes = -(tp.active_mistakes if tp else 0)
        return (is_focus, cls_rank, mistakes, t.name_bn or t.name)

    sorted_topics = sorted(topics_list, key=_topic_sort_key)[:45]
    prompt_topics = [
        {
            "topic_id": str(t.id),
            "subject_id": str(t.subject_id),
            "name": t.name_bn or t.name,
            "classification": (
                topic_perf_map[t.id].classification
                if t.id in topic_perf_map
                else "insufficient_data"
            ),
            "active_mistakes": (
                topic_perf_map[t.id].active_mistakes if t.id in topic_perf_map else 0
            ),
        }
        for t in sorted_topics
    ]

    prompt_payload: dict[str, Any] = {
        "plan_type": plan_type,
        "preferences": {
            "duration_days": request_payload.duration_days,
            "available_minutes_per_day": request_payload.available_minutes_per_day,
            "study_weekdays": request_payload.study_weekdays,
            "intensity": request_payload.intensity,
            "focus_subject_ids": [str(fid) for fid in request_payload.focus_subject_ids],
            "target_exam_date": (
                request_payload.target_exam_date.isoformat()
                if request_payload.target_exam_date is not None
                else None
            ),
            "language": request_payload.language,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
        },
        "valid_study_days": valid_study_days,
        "weakness_overview": {
            "total_exams": weakness_stats.total_exams,
            "overall_accuracy": weakness_stats.accuracy,
            "overall_coverage": weakness_stats.coverage,
        },
        "mistake_vault": {
            "accessible": mistake_vault_accessible,
            "active_items": weakness_stats.mistake_vault_summary.active_items,
            "cumulative_wrong": weakness_stats.mistake_vault_summary.cumulative_wrong_count,
            "cumulative_skipped": weakness_stats.mistake_vault_summary.cumulative_skipped_count,
            "mastered_items": weakness_stats.mistake_vault_summary.mastered_items,
        },
        "subjects": prompt_subjects,
        "topics": prompt_topics,
        "exams": prompt_exams,
    }

    fingerprint_inputs = {
        "plan_type": plan_type,
        "preferences": prompt_payload["preferences"],
        "freshness": freshness,
        "latest_weakness_id": latest_weakness_id,
        "mistake_vault_accessible": mistake_vault_accessible,
        "accessible_exam_ids": sorted(str(eid) for eid in accessible_exams.keys()),
        "subject_ids": sorted(str(sid) for sid in active_subjects.keys()),
    }

    return _StudyPlanContext(
        plan_type=plan_type,
        start_date=start_date,
        end_date=end_date,
        valid_study_days=valid_study_days,
        day_number_to_date=day_number_to_date,
        active_subjects=active_subjects,
        active_topics=active_topics,
        accessible_exams=accessible_exams,
        mistake_vault_accessible=mistake_vault_accessible,
        active_mistakes_count=weakness_stats.mistake_vault_summary.active_items,
        weakness_stats=weakness_stats,
        prompt_payload=prompt_payload,
        fingerprint_inputs=fingerprint_inputs,
    )


def _compute_fingerprint(
    *,
    user_id: uuid.UUID,
    model_name: str,
    prompt_version: str,
    fingerprint_inputs: dict[str, Any],
) -> str:
    body = {
        "user_id": str(user_id),
        "model": model_name,
        "prompt_version": prompt_version,
        "inputs": fingerprint_inputs,
    }
    raw = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _validate_and_normalize_strategy_output(
    ai_output: StudyStrategyAIOutput,
    *,
    context: _StudyPlanContext,
    available_minutes_per_day: int,
) -> list[_NormalizedTask]:
    """Strictly enforce every business rule on AI-generated schedule tasks."""
    if not ai_output.tasks:
        raise AIDomainError(
            "AI স্টাডি প্ল্যানে কোনো কাজ পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
            code="ai_invalid_study_plan",
            status_code=502,
        )

    day_minutes: dict[int, int] = {}
    day_positions: dict[int, int] = {}
    normalized: list[_NormalizedTask] = []

    accessible_exam_modes = {
        exam.exam_mode.code for exam in context.accessible_exams.values()
    }

    for task in ai_output.tasks:
        if task.day_number not in context.day_number_to_date:
            raise AIDomainError(
                "AI স্টাডি প্ল্যানে অনুমোদিত দিনের বাইরের বা বিশ্রামের দিনের কাজ যুক্ত হয়েছে।",
                code="ai_invalid_study_plan",
                status_code=502,
            )

        day_minutes[task.day_number] = day_minutes.get(task.day_number, 0) + task.estimated_minutes
        if day_minutes[task.day_number] > available_minutes_per_day:
            raise AIDomainError(
                "AI স্টাডি প্ল্যানের দৈনিক সময়সীমা নির্ধারিত সময়ের চেয়ে বেশি হয়েছে।",
                code="ai_invalid_study_plan",
                status_code=502,
            )

        if task.activity_type == "mistake_vault_review":
            if not context.mistake_vault_accessible or context.active_mistakes_count <= 0:
                raise AIDomainError(
                    "ভুলের খাতা প্রযোজ্য না হওয়া সত্ত্বেও ভুলের খাতার কাজ যুক্ত করা হয়েছে।",
                    code="ai_invalid_study_plan",
                    status_code=502,
                )

        resolved_exam: Exam | None = None
        if task.activity_type in EXAM_ACTIVITY_TO_MODE:
            required_mode = EXAM_ACTIVITY_TO_MODE[task.activity_type]
            if required_mode not in accessible_exam_modes:
                raise AIDomainError(
                    "বর্তমানে অনুপলব্ধ বা অননুমোদিত পরীক্ষার কাজ স্টাডি প্ল্যানে যুক্ত করা হয়েছে।",
                    code="ai_invalid_study_plan",
                    status_code=502,
                )
            if task.exam_id is not None:
                candidate_exam = context.accessible_exams.get(task.exam_id)
                if candidate_exam is None or candidate_exam.exam_mode.code != required_mode:
                    raise AIDomainError(
                        "স্টাডি প্ল্যানের পরীক্ষার তথ্যটি সঠিক নয়।",
                        code="ai_invalid_study_plan",
                        status_code=502,
                    )
                resolved_exam = candidate_exam
        elif task.exam_id is not None:
            raise AIDomainError(
                "সাধারণ অনুশীলন কাজে পরীক্ষার আইডি যুক্ত করা যাবে না।",
                code="ai_invalid_study_plan",
                status_code=502,
            )

        resolved_topic: Topic | None = None
        if task.topic_id is not None:
            resolved_topic = context.active_topics.get(task.topic_id)
            if resolved_topic is None:
                raise AIDomainError(
                    "স্টাডি প্ল্যানে অকার্যকর টপিক উল্লেখ করা হয়েছে।",
                    code="ai_invalid_study_plan",
                    status_code=502,
                )

        resolved_subject: Subject | None = None
        if task.subject_id is not None:
            resolved_subject = context.active_subjects.get(task.subject_id)
            if resolved_subject is None:
                raise AIDomainError(
                    "স্টাডি প্ল্যানে অকার্যকর বিষয় উল্লেখ করা হয়েছে।",
                    code="ai_invalid_study_plan",
                    status_code=502,
                )

        if resolved_topic is not None:
            if resolved_subject is not None and resolved_topic.subject_id != resolved_subject.id:
                raise AIDomainError(
                    "স্টাডি প্ল্যানে বিষয় ও টপিকের সম্পর্ক সঠিক নয়।",
                    code="ai_invalid_study_plan",
                    status_code=502,
                )
            if resolved_subject is None:
                resolved_subject = context.active_subjects.get(resolved_topic.subject_id)

        next_pos = day_positions.get(task.day_number, 0) + 1
        day_positions[task.day_number] = next_pos

        normalized.append(
            _NormalizedTask(
                day_number=task.day_number,
                task_date=context.day_number_to_date[task.day_number],
                position=next_pos,
                title=task.title,
                description=task.description,
                activity_type=task.activity_type,
                priority=task.priority,
                subject_id=resolved_subject.id if resolved_subject else None,
                topic_id=resolved_topic.id if resolved_topic else None,
                exam_id=resolved_exam.id if resolved_exam else None,
                subject_name_snapshot=resolved_subject.name_bn if resolved_subject else None,
                subject_slug_snapshot=resolved_subject.slug if resolved_subject else None,
                topic_name_snapshot=(
                    (resolved_topic.name_bn or resolved_topic.name)
                    if resolved_topic
                    else None
                ),
                exam_slug_snapshot=resolved_exam.slug if resolved_exam else None,
                exam_title_snapshot=(
                    resolved_exam.title_bn or resolved_exam.title
                    if resolved_exam
                    else None
                ),
                estimated_minutes=task.estimated_minutes,
            )
        )

    return sorted(normalized, key=lambda t: (t.day_number, t.position))


def _load_plan_with_tasks(
    db: Session,
    *,
    user_id: uuid.UUID,
    plan_id: uuid.UUID | None = None,
    statuses: tuple[str, ...] | None = None,
) -> StudyPlan | None:
    stmt = (
        select(StudyPlan)
        .options(selectinload(StudyPlan.tasks))
        .where(StudyPlan.user_id == user_id)
    )
    if plan_id is not None:
        stmt = stmt.where(StudyPlan.id == plan_id)
    if statuses:
        stmt = stmt.where(StudyPlan.status.in_(statuses))
    stmt = stmt.order_by(StudyPlan.created_at.desc()).limit(1)
    return db.scalar(stmt)


def generate_or_get_study_plan(
    db: Session,
    user: User,
    request_payload: StudyPlanCreateRequest,
    *,
    provider: QuestionExplainerProvider | None = None,
    reference_dhaka_date: date | None = None,
) -> StudyPlanResponse:
    """Create a personalized or starter AI study plan, or return matching cached active plan."""
    verify_ai_feature_access(
        db,
        user_id=user.id,
        feature_code=STUDY_STRATEGY_FEATURE_CODE,
    )

    try:
        active_provider = provider if provider is not None else get_ai_provider()
    except AIProviderError as exc:
        raise AIDomainError(
            exc.message, code=exc.code, status_code=exc.status_code
        ) from exc

    context = _gather_study_plan_context(
        db,
        user,
        request_payload,
        reference_dhaka_date=reference_dhaka_date,
    )

    fingerprint = _compute_fingerprint(
        user_id=user.id,
        model_name=active_provider.model_name,
        prompt_version=STUDY_STRATEGY_PROMPT_VERSION,
        fingerprint_inputs=context.fingerprint_inputs,
    )

    if not request_payload.force_regenerate:
        existing_active = _load_plan_with_tasks(
            db, user_id=user.id, statuses=("active",)
        )
        if (
            existing_active is not None
            and (existing_active.preferences_snapshot or {}).get("fingerprint")
            == fingerprint
        ):
            serialized = _serialize_plan(existing_active)
            return StudyPlanResponse(
                has_active_plan=True,
                cached=True,
                data_status=serialized.plan_type,
                message="আগের সংরক্ষিত সক্রিয় স্টাডি প্ল্যানটি দেখানো হচ্ছে।",
                plan=serialized,
            )

    request_meta = {
        "fingerprint": fingerprint,
        "duration_days": request_payload.duration_days,
        "available_minutes_per_day": request_payload.available_minutes_per_day,
        "intensity": request_payload.intensity,
        "language": request_payload.language,
        "plan_type": context.plan_type,
        "prompt_version": STUDY_STRATEGY_PROMPT_VERSION,
    }

    reserved = reserve_ai_quota(
        db,
        user_id=user.id,
        feature_code=STUDY_STRATEGY_FEATURE_CODE,
        interaction_type=STUDY_STRATEGY_TYPE,
        question_id=None,
        provider_name=active_provider.provider_name,
        model_name=active_provider.model_name,
        request_metadata=request_meta,
    )

    prompt_text = build_study_strategy_prompt(context_payload=context.prompt_payload)
    provider_request = AIProviderRequest(
        system_instruction=STUDY_STRATEGY_SYSTEM_INSTRUCTION,
        prompt=prompt_text,
        language=request_payload.language,
        prompt_version=STUDY_STRATEGY_PROMPT_VERSION,
        context_summary=context.prompt_payload,
    )

    try:
        result = active_provider.generate_study_strategy(provider_request)
        validated_output = StudyStrategyAIOutput.model_validate(result.output)
        normalized_tasks = _validate_and_normalize_strategy_output(
            validated_output,
            context=context,
            available_minutes_per_day=request_payload.available_minutes_per_day,
        )
    except AIProviderError as exc:
        finalize_ai_interaction_failure(
            db,
            user_id=user.id,
            interaction_id=reserved.interaction_id,
            reserved_usage_date=reserved.reserved_usage_date,
            failure_category=exc.failure_category,
            duration_ms=0,
        )
        db.commit()
        raise AIDomainError(
            exc.message, code=exc.code, status_code=exc.status_code
        ) from exc
    except AIDomainError as exc:
        finalize_ai_interaction_failure(
            db,
            user_id=user.id,
            interaction_id=reserved.interaction_id,
            reserved_usage_date=reserved.reserved_usage_date,
            failure_category=exc.code,
            duration_ms=0,
        )
        db.commit()
        raise
    except (ValidationError, ValueError) as exc:
        finalize_ai_interaction_failure(
            db,
            user_id=user.id,
            interaction_id=reserved.interaction_id,
            reserved_usage_date=reserved.reserved_usage_date,
            failure_category="schema_validation_failed",
            duration_ms=0,
        )
        db.commit()
        raise AIDomainError(
            "AI স্টাডি প্ল্যানের তথ্য যাচাই করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
            code="ai_invalid_study_plan",
            status_code=502,
        ) from exc
    except Exception as exc:  # pragma: no cover
        finalize_ai_interaction_failure(
            db,
            user_id=user.id,
            interaction_id=reserved.interaction_id,
            reserved_usage_date=reserved.reserved_usage_date,
            failure_category="unexpected_provider_error",
            duration_ms=0,
        )
        db.commit()
        raise AIDomainError(
            "এই মুহূর্তে AI স্টাডি প্ল্যান তৈরি করা যাচ্ছে না। অনুগ্রহ করে পরে আবার চেষ্টা করুন।",
            code="provider_unavailable",
            status_code=503,
        ) from exc

    # Persist the newly validated plan atomically: archive previous active plan only now.
    _acquire_study_plan_lock(db, user.id)

    previous_active_plans = list(
        db.scalars(
            select(StudyPlan).where(
                StudyPlan.user_id == user.id,
                StudyPlan.status == "active",
            )
        ).all()
    )
    for old_plan in previous_active_plans:
        old_plan.status = "archived"
    if previous_active_plans:
        db.flush()

    snapshot_data = {
        "fingerprint": fingerprint,
        "focus_subject_ids": [str(fid) for fid in request_payload.focus_subject_ids],
        "plan_type": context.plan_type,
        "total_exams_analyzed": context.weakness_stats.total_exams,
        "active_mistakes_count": context.active_mistakes_count,
    }

    new_plan = StudyPlan(
        user_id=user.id,
        ai_interaction_id=reserved.interaction_id,
        title=validated_output.title,
        plan_type=context.plan_type,
        summary=validated_output.summary,
        status="active",
        start_date=context.start_date,
        end_date=context.end_date,
        duration_days=request_payload.duration_days,
        available_minutes_per_day=request_payload.available_minutes_per_day,
        study_weekdays=list(request_payload.study_weekdays),
        intensity=request_payload.intensity,
        language=request_payload.language,
        target_exam_date=request_payload.target_exam_date,
        preferences_snapshot=snapshot_data,
    )
    db.add(new_plan)
    db.flush()

    for task_spec in normalized_tasks:
        db.add(
            StudyPlanTask(
                study_plan_id=new_plan.id,
                task_date=task_spec.task_date,
                day_number=task_spec.day_number,
                position=task_spec.position,
                title=task_spec.title,
                description=task_spec.description,
                activity_type=task_spec.activity_type,
                priority=task_spec.priority,
                subject_id=task_spec.subject_id,
                topic_id=task_spec.topic_id,
                exam_id=task_spec.exam_id,
                subject_name_snapshot=task_spec.subject_name_snapshot,
                subject_slug_snapshot=task_spec.subject_slug_snapshot,
                topic_name_snapshot=task_spec.topic_name_snapshot,
                exam_slug_snapshot=task_spec.exam_slug_snapshot,
                exam_title_snapshot=task_spec.exam_title_snapshot,
                estimated_minutes=task_spec.estimated_minutes,
                status="pending",
                completed_at=None,
            )
        )

    telemetry: dict[str, Any] = {
        "model": result.model,
        "processing_duration_ms": result.duration_ms,
        "study_plan_id": str(new_plan.id),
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

    # Mark AIInteraction completed and commit StudyPlan + tasks atomically.
    finalize_ai_interaction_success(
        db,
        interaction_id=reserved.interaction_id,
        model_name=result.model,
        response_text=validated_output.model_dump_json(),
        telemetry_metadata=telemetry,
    )

    loaded_plan = _load_plan_with_tasks(db, user_id=user.id, plan_id=new_plan.id)
    assert loaded_plan is not None
    serialized = _serialize_plan(loaded_plan)
    return StudyPlanResponse(
        has_active_plan=True,
        cached=False,
        data_status=serialized.plan_type,
        message=(
            "এখনো পর্যাপ্ত পরীক্ষার ফলাফল না থাকায় একটি প্রারম্ভিক স্টাডি প্ল্যান তৈরি করা হয়েছে।"
            if serialized.plan_type == "starter"
            else "আপনার দুর্বলতা ও প্রস্তুতির তথ্যের ভিত্তিতে নতুন স্টাডি প্ল্যান তৈরি করা হয়েছে।"
        ),
        plan=serialized,
    )


def get_current_study_plan(db: Session, user: User) -> StudyPlanResponse:
    """Return the user's current active plan (or most recent completed plan if no active exists)."""
    verify_ai_feature_access(
        db,
        user_id=user.id,
        feature_code=STUDY_STRATEGY_FEATURE_CODE,
    )

    active_plan = _load_plan_with_tasks(db, user_id=user.id, statuses=("active",))
    if active_plan is not None:
        serialized = _serialize_plan(active_plan)
        return StudyPlanResponse(
            has_active_plan=True,
            cached=True,
            data_status=serialized.plan_type,
            message=None,
            plan=serialized,
        )

    completed_plan = _load_plan_with_tasks(db, user_id=user.id, statuses=("completed",))
    if completed_plan is not None:
        serialized = _serialize_plan(completed_plan)
        return StudyPlanResponse(
            has_active_plan=False,
            cached=True,
            data_status=serialized.plan_type,
            message="আপনার সর্বশেষ স্টাডি প্ল্যানটি সফলভাবে সম্পন্ন হয়েছে। চাইলে নতুন প্ল্যান তৈরি করতে পারেন।",
            plan=serialized,
        )

    return StudyPlanResponse(
        has_active_plan=False,
        cached=False,
        data_status="none",
        message="আপনার এখনো কোনো সক্রিয় স্টাডি প্ল্যান নেই। নিচের ফর্ম থেকে নতুন প্ল্যান তৈরি করুন।",
        plan=None,
    )


def get_study_plan_by_id(
    db: Session,
    user: User,
    *,
    plan_id: uuid.UUID,
) -> StudyPlanResponse:
    """Fetch a specific study plan belonging to the authenticated user."""
    verify_ai_feature_access(
        db,
        user_id=user.id,
        feature_code=STUDY_STRATEGY_FEATURE_CODE,
    )

    plan = _load_plan_with_tasks(db, user_id=user.id, plan_id=plan_id)
    if plan is None:
        raise AIDomainError(
            "স্টাডি প্ল্যানটি পাওয়া যায়নি।",
            code="study_plan_not_found",
            status_code=404,
        )

    serialized = _serialize_plan(plan)
    return StudyPlanResponse(
        has_active_plan=(plan.status == "active"),
        cached=True,
        data_status=serialized.plan_type,
        message=None,
        plan=serialized,
    )


def update_study_plan_task_status(
    db: Session,
    user: User,
    *,
    plan_id: uuid.UUID,
    task_id: uuid.UUID,
    new_status: StudyTaskStatus,
) -> StudyPlanResponse:
    """Update a study plan task status and keep plan completion status synchronized."""
    verify_ai_feature_access(
        db,
        user_id=user.id,
        feature_code=STUDY_STRATEGY_FEATURE_CODE,
    )

    _acquire_study_plan_lock(db, user.id)

    plan = _load_plan_with_tasks(db, user_id=user.id, plan_id=plan_id)
    if plan is None:
        raise AIDomainError(
            "স্টাডি প্ল্যানটি পাওয়া যায়নি।",
            code="study_plan_not_found",
            status_code=404,
        )

    if plan.status == "archived":
        raise AIDomainError(
            "সংরক্ষিত (Archived) স্টাডি প্ল্যানের কাজ পরিবর্তন করা যায় না।",
            code="study_plan_archived",
            status_code=409,
        )

    target_task = next((t for t in plan.tasks if t.id == task_id), None)
    if target_task is None:
        raise AIDomainError(
            "স্টাডি প্ল্যানের নির্ধারিত কাজটি পাওয়া যায়নি।",
            code="study_plan_task_not_found",
            status_code=404,
        )

    if new_status == "pending" and plan.status == "completed":
        other_active = db.scalar(
            select(StudyPlan.id)
            .where(
                StudyPlan.user_id == user.id,
                StudyPlan.status == "active",
                StudyPlan.id != plan.id,
            )
            .limit(1)
        )
        if other_active is not None:
            raise AIDomainError(
                "ইতিমধ্যে অন্য একটি সক্রিয় স্টাডি প্ল্যান চালু থাকায় এই প্ল্যানটি পুনরায় সক্রিয় করা যাচ্ছে না।",
                code="active_plan_conflict",
                status_code=409,
            )

    target_task.status = new_status
    target_task.completed_at = utc_now() if new_status == "completed" else None

    progress = _compute_progress(list(plan.tasks))
    if progress.pending_tasks == 0 and progress.completed_tasks > 0:
        plan.status = "completed"
    elif progress.pending_tasks > 0 and plan.status == "completed":
        plan.status = "active"

    db.commit()

    refreshed = _load_plan_with_tasks(db, user_id=user.id, plan_id=plan.id)
    assert refreshed is not None
    serialized = _serialize_plan(refreshed)
    return StudyPlanResponse(
        has_active_plan=(refreshed.status == "active"),
        cached=True,
        data_status=serialized.plan_type,
        message=None,
        plan=serialized,
    )


def list_study_plan_history(
    db: Session,
    user: User,
    *,
    limit: int = 20,
    offset: int = 0,
) -> StudyPlanHistoryResponse:
    """List the student's current and past study plans with task completion summaries."""
    verify_ai_feature_access(
        db,
        user_id=user.id,
        feature_code=STUDY_STRATEGY_FEATURE_CODE,
    )

    total = int(
        db.scalar(
            select(func.count(StudyPlan.id)).where(StudyPlan.user_id == user.id)
        )
        or 0
    )

    plans = list(
        db.scalars(
            select(StudyPlan)
            .options(selectinload(StudyPlan.tasks))
            .where(StudyPlan.user_id == user.id)
            .order_by(StudyPlan.created_at.desc())
            .offset(offset)
            .limit(limit)
        ).all()
    )

    items = [
        StudyPlanHistoryItem(
            id=plan.id,
            title=plan.title,
            plan_type=plan.plan_type,  # type: ignore[arg-type]
            status=plan.status,  # type: ignore[arg-type]
            start_date=plan.start_date,
            end_date=plan.end_date,
            duration_days=plan.duration_days,
            available_minutes_per_day=plan.available_minutes_per_day,
            intensity=plan.intensity,  # type: ignore[arg-type]
            created_at=plan.created_at,
            progress=_compute_progress(list(plan.tasks)),
        )
        for plan in plans
    ]
    return StudyPlanHistoryResponse(items=items, total=total)
