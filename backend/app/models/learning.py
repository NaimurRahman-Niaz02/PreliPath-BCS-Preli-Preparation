"""Learning and AI ORM models: Mistake Vault items, review history, and AI logs."""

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
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin, utc_now

if TYPE_CHECKING:
    from app.models.examination import ExamAttempt
    from app.models.question_bank import Question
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
