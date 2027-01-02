"""Learning and AI ORM models: Mistake Vault items, review history, and AI logs."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin, utc_now

if TYPE_CHECKING:
    from app.models.examination import Exam, ExamAttempt
    from app.models.question_bank import Question, Subject, Topic
    from app.models.user import User


class MistakeVaultItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Per-user tracked incorrect/skipped question for spaced retry mastery."""

    __tablename__ = "mistake_vault_items"
    __table_args__ = (
        UniqueConstraint("user_id", "question_id"),
        CheckConstraint(
            "status IN ('active', 'mastered', 'archived')", name="status"
        ),
        CheckConstraint(
            "wrong_count >= 0 AND skipped_count >= 0 AND consecutive_correct >= 0",
            name="counters_non_negative",
        ),
        CheckConstraint(
            "correct_answer_snapshot IS NULL OR correct_answer_snapshot IN ('A', 'B', 'C', 'D')",
            name="correct_answer_snapshot",
        ),
        Index("ix_mistake_vault_items_user_id_status", "user_id", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="active", server_default="active"
    )
    wrong_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    skipped_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    consecutive_correct: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    first_added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
    last_attempted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
    last_reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    mastered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    subject_id_snapshot: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True
    )
    topic_id_snapshot: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True
    )
    subject_name_snapshot: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    topic_name_snapshot: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    question_number_snapshot: Mapped[int | None] = mapped_column(
        Integer, nullable=True
    )
    question_text_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    option_a_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    option_b_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    option_c_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    option_d_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    correct_answer_snapshot: Mapped[str | None] = mapped_column(CHAR(1), nullable=True)
    explanation_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)

    user: Mapped[User] = relationship(back_populates="mistake_vault_items")
    question: Mapped[Question] = relationship(back_populates="mistake_vault_items")
    reviews: Mapped[list[MistakeVaultReview]] = relationship(
        back_populates="vault_item",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class MistakeVaultReview(UUIDPrimaryKeyMixin, Base):
    """Individual retry attempt recorded against a Mistake Vault item."""

    __tablename__ = "mistake_vault_reviews"
    __table_args__ = (
        CheckConstraint(
            "selected_answer IS NULL OR selected_answer IN ('A', 'B', 'C', 'D')",
            name="selected_answer",
        ),
        CheckConstraint(
            "result_status IN ('correct', 'incorrect', 'unanswered')",
            name="result_status",
        ),
        Index(
            "ix_mistake_vault_reviews_vault_item_id_reviewed_at",
            "vault_item_id",
            "reviewed_at",
        ),
        Index(
            "uq_mistake_vault_reviews_item_idempotency",
            "vault_item_id",
            "idempotency_key",
            unique=True,
            postgresql_where=text("idempotency_key IS NOT NULL"),
        ),
    )

    vault_item_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("mistake_vault_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    selected_answer: Mapped[str | None] = mapped_column(CHAR(1), nullable=True)
    result_status: Mapped[str] = mapped_column(String(20), nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(String(80), nullable=True)
    reviewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )

    vault_item: Mapped[MistakeVaultItem] = relationship(back_populates="reviews")


class AIInteraction(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Log of AI explanation, weakness analysis, and study strategy requests."""

    __tablename__ = "ai_interactions"
    __table_args__ = (
        CheckConstraint(
            "interaction_type IN ('explain_question', 'weakness_analysis', 'study_strategy')",
            name="interaction_type",
        ),
        CheckConstraint(
            "provider IN ('mock', 'openai', 'gemini', 'anthropic')",
            name="provider",
        ),
        CheckConstraint(
            "status IN ('pending', 'completed', 'failed')", name="status"
        ),
        Index("ix_ai_interactions_user_id_created_at", "user_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    question_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="SET NULL"),
        nullable=True,
    )
    exam_attempt_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("exam_attempts.id", ondelete="SET NULL"),
        nullable=True,
    )
    interaction_type: Mapped[str] = mapped_column(String(40), nullable=False)
    provider: Mapped[str] = mapped_column(String(30), nullable=False)
    model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    request_metadata: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    response_text: Mapped[str | None] = mapped_column(Text, nullable=True)

    user: Mapped[User] = relationship(back_populates="ai_interactions")
    question: Mapped[Question | None] = relationship(back_populates="ai_interactions")
    exam_attempt: Mapped[ExamAttempt | None] = relationship(
        back_populates="ai_interactions"
    )


class StudyPlan(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Persistent AI-generated BCS Preliminary study plan owned by one user."""

    __tablename__ = "study_plans"
    __table_args__ = (
        CheckConstraint(
            "status IN ('active', 'completed', 'archived')",
            name="status",
        ),
        CheckConstraint(
            "plan_type IN ('starter', 'personalized')",
            name="plan_type",
        ),
        CheckConstraint(
            "duration_days IN (7, 14, 30)",
            name="duration_days",
        ),
        CheckConstraint(
            "available_minutes_per_day >= 15 AND available_minutes_per_day <= 720",
            name="available_minutes_per_day",
        ),
        CheckConstraint(
            "intensity IN ('relaxed', 'balanced', 'intensive')",
            name="intensity",
        ),
        CheckConstraint(
            "end_date >= start_date",
            name="dates_valid",
        ),
        CheckConstraint(
            "target_exam_date IS NULL OR target_exam_date >= start_date",
            name="target_exam_date_valid",
        ),
        Index("ix_study_plans_user_id_created_at", "user_id", "created_at"),
        Index("ix_study_plans_user_id_status", "user_id", "status"),
        Index(
            "uq_study_plans_one_active_per_user",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    ai_interaction_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("ai_interactions.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(250), nullable=False)
    plan_type: Mapped[str] = mapped_column(
        String(30), nullable=False, default="personalized", server_default="personalized"
    )
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="active", server_default="active"
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False)
    available_minutes_per_day: Mapped[int] = mapped_column(Integer, nullable=False)
    study_weekdays: Mapped[list[int]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    intensity: Mapped[str] = mapped_column(
        String(20), nullable=False, default="balanced", server_default="balanced"
    )
    language: Mapped[str] = mapped_column(
        String(10), nullable=False, default="bn", server_default="bn"
    )
    target_exam_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    preferences_snapshot: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )

    user: Mapped[User] = relationship(back_populates="study_plans")
    ai_interaction: Mapped[AIInteraction | None] = relationship()
    tasks: Mapped[list[StudyPlanTask]] = relationship(
        back_populates="study_plan",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="StudyPlanTask.day_number, StudyPlanTask.position",
    )


class StudyPlanTask(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Individual scheduled study task inside a StudyPlan."""

    __tablename__ = "study_plan_tasks"
    __table_args__ = (
        UniqueConstraint("study_plan_id", "day_number", "position"),
        CheckConstraint("day_number >= 1", name="day_number_positive"),
        CheckConstraint("position >= 1", name="position_positive"),
        CheckConstraint(
            "estimated_minutes > 0 AND estimated_minutes <= 720",
            name="estimated_minutes_valid",
        ),
        CheckConstraint(
            "activity_type IN ('topic_revision', 'anushilon_practice', "
            "'mistake_vault_review', 'quick_commute_exam', 'full_mock_exam', "
            "'weekly_revision')",
            name="activity_type",
        ),
        CheckConstraint(
            "priority IN ('high', 'medium', 'low')",
            name="priority",
        ),
        CheckConstraint(
            "status IN ('pending', 'completed', 'skipped')",
            name="status",
        ),
        Index(
            "ix_study_plan_tasks_plan_id_date_pos",
            "study_plan_id",
            "task_date",
            "position",
        ),
        Index(
            "ix_study_plan_tasks_plan_id_status",
            "study_plan_id",
            "status",
        ),
    )

    study_plan_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("study_plans.id", ondelete="CASCADE"),
        nullable=False,
    )
    task_date: Mapped[date] = mapped_column(Date, nullable=False)
    day_number: Mapped[int] = mapped_column(Integer, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(250), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    activity_type: Mapped[str] = mapped_column(String(40), nullable=False)
    priority: Mapped[str] = mapped_column(
        String(20), nullable=False, default="medium", server_default="medium"
    )
    subject_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("subjects.id", ondelete="SET NULL"),
        nullable=True,
    )
    topic_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("topics.id", ondelete="SET NULL"),
        nullable=True,
    )
    exam_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("exams.id", ondelete="SET NULL"),
        nullable=True,
    )
    subject_name_snapshot: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    subject_slug_snapshot: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    topic_name_snapshot: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    exam_slug_snapshot: Mapped[str | None] = mapped_column(
        String(120), nullable=True
    )
    exam_title_snapshot: Mapped[str | None] = mapped_column(
        String(200), nullable=True
    )
    estimated_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending", server_default="pending"
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    study_plan: Mapped[StudyPlan] = relationship(back_populates="tasks")
    subject: Mapped[Subject | None] = relationship()
    topic: Mapped[Topic | None] = relationship()
    exam: Mapped[Exam | None] = relationship()
