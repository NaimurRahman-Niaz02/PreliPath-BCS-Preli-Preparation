"""Examination ORM models: exam modes, attempts, and historical question snapshots."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin, utc_now

if TYPE_CHECKING:
    from app.models.learning import AIInteraction
    from app.models.question_bank import Question, Subject, Topic
    from app.models.user import User


class ExamMode(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable examination mode definition (e.g., quick_commute, full_mock)."""

    __tablename__ = "exam_modes"
    __table_args__ = (
        UniqueConstraint("code"),
        CheckConstraint("target_question_count > 0", name="target_question_count"),
        CheckConstraint("duration_seconds > 0", name="duration_seconds"),
        CheckConstraint(
            "pass_percentage IS NULL OR (pass_percentage >= 0 AND pass_percentage <= 100)",
            name="pass_percentage",
        ),
    )

    code: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    name_bn: Mapped[str] = mapped_column(String(100), nullable=False)
    target_question_count: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    correct_marks: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    incorrect_marks: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    unanswered_marks: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    pass_percentage: Mapped[Decimal | None] = mapped_column(
        Numeric(5, 2), nullable=True
    )
    entitlement_code: Mapped[str] = mapped_column(String(60), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )

    exam_attempts: Mapped[list[ExamAttempt]] = relationship(
        back_populates="exam_mode", passive_deletes=True
    )
    exams: Mapped[list[Exam]] = relationship(
        back_populates="exam_mode", passive_deletes=True
    )


class Exam(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Published or draft exam catalogue offering linked to an ExamMode format."""

    __tablename__ = "exams"
    __table_args__ = (
        UniqueConstraint("code"),
        UniqueConstraint("slug"),
        CheckConstraint(
            "availability_type IN ('daily_scheduled', 'on_demand')",
            name="availability_type",
        ),
        CheckConstraint(
            "status IN ('draft', 'published', 'cancelled', 'archived')",
            name="status",
        ),
        Index("ix_exams_slug", "slug"),
        Index(
            "ix_exams_availability_status_published",
            "availability_type",
            "status",
            "published_at",
        ),
    )

    code: Mapped[str] = mapped_column(String(80), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    title_bn: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    exam_mode_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("exam_modes.id", ondelete="RESTRICT"),
        nullable=False,
    )
    availability_type: Mapped[str] = mapped_column(String(30), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="draft", server_default="draft"
    )
    published_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    scheduled_start_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    question_count_override: Mapped[int | None] = mapped_column(
        Integer, nullable=True
    )
    duration_seconds_override: Mapped[int | None] = mapped_column(
        Integer, nullable=True
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    exam_mode: Mapped[ExamMode] = relationship(back_populates="exams")
    creator: Mapped[User | None] = relationship(foreign_keys=[created_by])
    exam_questions: Mapped[list[ExamQuestion]] = relationship(
        back_populates="exam",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    attempts: Mapped[list[ExamAttempt]] = relationship(
        back_populates="exam", passive_deletes=True
    )


class ExamQuestion(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Frozen ordered question-paper entry mapped to an Exam (and optional date)."""

    __tablename__ = "exam_questions"
    __table_args__ = (
        CheckConstraint("position > 0", name="position"),
        Index(
            "uq_exam_questions_dated_position",
            "exam_id",
            "occurrence_date",
            "position",
            unique=True,
            postgresql_where=text("occurrence_date IS NOT NULL"),
        ),
        Index(
            "uq_exam_questions_dated_question",
            "exam_id",
            "occurrence_date",
            "question_id",
            unique=True,
            postgresql_where=text("occurrence_date IS NOT NULL"),
        ),
        Index(
            "uq_exam_questions_undated_position",
            "exam_id",
            "position",
            unique=True,
            postgresql_where=text("occurrence_date IS NULL"),
        ),
        Index(
            "uq_exam_questions_undated_question",
            "exam_id",
            "question_id",
            unique=True,
            postgresql_where=text("occurrence_date IS NULL"),
        ),
        Index(
            "ix_exam_questions_exam_occ_pos",
            "exam_id",
            "occurrence_date",
            "position",
        ),
    )

    exam_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("exams.id", ondelete="CASCADE"),
        nullable=False,
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    occurrence_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    exam: Mapped[Exam] = relationship(back_populates="exam_questions")
    question: Mapped[Question] = relationship()


class ExamAttempt(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Timed student examination attempt with snapshotted scoring rules."""

    __tablename__ = "exam_attempts"
    __table_args__ = (
        CheckConstraint(
            "status IN ('in_progress', 'submitted', 'auto_submitted', 'cancelled')",
            name="status",
        ),
        CheckConstraint(
            "submission_type IS NULL OR submission_type IN ('manual', 'timeout')",
            name="submission_type",
        ),
        CheckConstraint("duration_seconds > 0", name="duration_seconds"),
        CheckConstraint("target_question_count > 0", name="target_question_count"),
        CheckConstraint("actual_question_count >= 0", name="actual_question_count"),
        CheckConstraint("max_marks >= 0", name="max_marks"),
        CheckConstraint(
            "correct_count >= 0 AND incorrect_count >= 0 AND unanswered_count >= 0",
            name="answer_counts",
        ),
        Index("ix_exam_attempts_user_id_created_at", "user_id", "created_at"),
        Index("ix_exam_attempts_user_id_status", "user_id", "status"),
        Index("ix_exam_attempts_exam_id_created_at", "exam_id", "created_at"),
        Index(
            "uq_exam_attempts_one_active_per_user",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'in_progress'"),
        ),
        Index(
            "uq_exam_attempts_one_per_daily_occurrence",
            "user_id",
            "exam_id",
            "occurrence_date",
            unique=True,
            postgresql_where=text(
                "occurrence_date IS NOT NULL AND status IN ('submitted', 'auto_submitted')"
            ),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    exam_mode_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("exam_modes.id", ondelete="RESTRICT"),
        nullable=False,
    )
    exam_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("exams.id", ondelete="RESTRICT"),
        nullable=True,
    )
    exam_title_snapshot: Mapped[str | None] = mapped_column(
        String(200), nullable=True
    )
    exam_title_bn_snapshot: Mapped[str | None] = mapped_column(
        String(200), nullable=True
    )
    occurrence_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    mode_code_snapshot: Mapped[str] = mapped_column(String(40), nullable=False)
    mode_name_snapshot: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(
        String(25), nullable=False, default="in_progress", server_default="in_progress"
    )
    target_question_count: Mapped[int] = mapped_column(Integer, nullable=False)
    actual_question_count: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    submission_type: Mapped[str | None] = mapped_column(String(20), nullable=True)
    correct_marks_snapshot: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False
    )
    incorrect_marks_snapshot: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False
    )
    unanswered_marks_snapshot: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False
    )
    max_marks: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    total_score: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    percentage: Mapped[Decimal | None] = mapped_column(Numeric(6, 2), nullable=True)
    correct_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    incorrect_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    unanswered_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    pass_percentage_snapshot: Mapped[Decimal | None] = mapped_column(
        Numeric(5, 2), nullable=True
    )
    passed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    user: Mapped[User] = relationship(back_populates="exam_attempts")
    exam_mode: Mapped[ExamMode] = relationship(back_populates="exam_attempts")
    exam: Mapped[Exam | None] = relationship(back_populates="attempts")
    questions: Mapped[list[ExamAttemptQuestion]] = relationship(
        back_populates="attempt",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    ai_interactions: Mapped[list[AIInteraction]] = relationship(
        back_populates="exam_attempt"
    )


class ExamAttemptQuestion(UUIDPrimaryKeyMixin, Base):
    """Immutable question snapshot and student answer for an exam attempt."""

    __tablename__ = "exam_attempt_questions"
    __table_args__ = (
        UniqueConstraint("attempt_id", "position"),
        UniqueConstraint("attempt_id", "question_id"),
        CheckConstraint("position > 0", name="position"),
        CheckConstraint(
            "correct_answer_snapshot IN ('A', 'B', 'C', 'D')",
            name="correct_answer",
        ),
        CheckConstraint(
            "selected_answer IS NULL OR selected_answer IN ('A', 'B', 'C', 'D')",
            name="selected_answer",
        ),
        CheckConstraint(
            "result_status IS NULL OR result_status IN ('correct', 'incorrect', 'unanswered')",
            name="result_status",
        ),
        Index("ix_exam_attempt_questions_attempt_id_position", "attempt_id", "position"),
    )

    attempt_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="RESTRICT"),
        nullable=False,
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
    subject_name_snapshot: Mapped[str] = mapped_column(String(150), nullable=False)
    topic_name_snapshot: Mapped[str] = mapped_column(String(150), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    question_text_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    option_a_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    option_b_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    option_c_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    option_d_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    correct_answer_snapshot: Mapped[str] = mapped_column(CHAR(1), nullable=False)
    explanation_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    selected_answer: Mapped[str | None] = mapped_column(CHAR(1), nullable=True)
    marked_for_review: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    answered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    result_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    awarded_marks: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)

    attempt: Mapped[ExamAttempt] = relationship(back_populates="questions")
    question: Mapped[Question] = relationship(back_populates="exam_attempt_questions")
    subject: Mapped[Subject | None] = relationship()
    topic: Mapped[Topic | None] = relationship()
