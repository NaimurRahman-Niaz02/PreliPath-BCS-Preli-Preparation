"""Practice session and per-question practice history ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now

if TYPE_CHECKING:
    from app.models.question_bank import Question, Subject, Topic
    from app.models.user import User


class PracticeSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Untimed subject, topic, or mixed MCQ practice session."""

    __tablename__ = "practice_sessions"
    __table_args__ = (
        CheckConstraint(
            "session_type IN ('subject', 'topic', 'mixed')", name="session_type"
        ),
        CheckConstraint(
            "status IN ('in_progress', 'completed', 'abandoned')", name="status"
        ),
        CheckConstraint("total_questions > 0", name="total_questions"),
        CheckConstraint(
            "answered_count >= 0 AND correct_count >= 0 AND incorrect_count >= 0",
            name="answer_counts",
        ),
        Index("ix_practice_sessions_user_id_started_at", "user_id", "started_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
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
    selected_filters: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB, nullable=True
    )
    session_type: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="in_progress", server_default="in_progress"
    )
    total_questions: Mapped[int] = mapped_column(Integer, nullable=False)
    answered_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    correct_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    incorrect_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    user: Mapped[User] = relationship(back_populates="practice_sessions")
    subject: Mapped[Subject | None] = relationship()
    topic: Mapped[Topic | None] = relationship()
    questions: Mapped[list[PracticeSessionQuestion]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PracticeSessionQuestion(UUIDPrimaryKeyMixin, Base):
    """Question entry inside a practice session with JSONB snapshot and check state."""

    __tablename__ = "practice_session_questions"
    __table_args__ = (
        UniqueConstraint("session_id", "position"),
        UniqueConstraint("session_id", "question_id"),
        CheckConstraint("position > 0", name="position"),
        CheckConstraint(
            "selected_answer IS NULL OR selected_answer IN ('A', 'B', 'C', 'D')",
            name="selected_answer",
        ),
        CheckConstraint(
            "result_status IS NULL OR result_status IN ('correct', 'incorrect', 'unanswered')",
            name="result_status",
        ),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("practice_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    question_snapshot: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB, nullable=True
    )
    selected_answer: Mapped[str | None] = mapped_column(CHAR(1), nullable=True)
    result_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    answered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    session: Mapped[PracticeSession] = relationship(back_populates="questions")
    question: Mapped[Question] = relationship(
        back_populates="practice_session_questions"
    )
