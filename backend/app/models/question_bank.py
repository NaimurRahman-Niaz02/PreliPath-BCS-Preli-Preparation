"""Question bank ORM models: subjects, topics, questions, and CSV import batches."""

from __future__ import annotations

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CHAR,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.examination import ExamAttemptQuestion
    from app.models.learning import AIInteraction, MistakeVaultItem
    from app.models.practice import PracticeSessionQuestion
    from app.models.user import User


class Subject(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Top-level BCS Preliminary examination subject."""

    __tablename__ = "subjects"
    __table_args__ = (UniqueConstraint("slug"),)

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    name_bn: Mapped[str | None] = mapped_column(String(150), nullable=True)
    slug: Mapped[str] = mapped_column(String(150), nullable=False)
    display_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )

    topics: Mapped[list[Topic]] = relationship(
        back_populates="subject", passive_deletes=True
    )
    questions: Mapped[list[Question]] = relationship(
        back_populates="subject", passive_deletes=True
    )


class Topic(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Subject-scoped topic grouping MCQ questions."""

    __tablename__ = "topics"
    __table_args__ = (
        UniqueConstraint("subject_id", "slug"),
        Index("ix_topics_subject_id", "subject_id"),
    )

    subject_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("subjects.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    name_bn: Mapped[str | None] = mapped_column(String(150), nullable=True)
    slug: Mapped[str] = mapped_column(String(150), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )

    subject: Mapped[Subject] = relationship(back_populates="topics")
    questions: Mapped[list[Question]] = relationship(
        back_populates="topic", passive_deletes=True
    )


class QuestionImportBatch(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Audit record for CSV question dataset imports."""

    __tablename__ = "question_import_batches"
    __table_args__ = (
        CheckConstraint(
            "total_rows >= 0 AND inserted_rows >= 0 AND updated_rows >= 0 "
            "AND skipped_rows >= 0 AND failed_rows >= 0",
            name="row_counts",
        ),
        CheckConstraint(
            "status IN ('pending', 'completed', 'partial', 'failed')",
            name="status",
        ),
    )

    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_checksum: Mapped[str] = mapped_column(String(128), nullable=False)
    source_key: Mapped[str] = mapped_column(String(100), nullable=False)
    total_rows: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    inserted_rows: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    updated_rows: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    skipped_rows: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    failed_rows: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    questions: Mapped[list[Question]] = relationship(back_populates="import_batch")
    uploader: Mapped[User | None] = relationship(foreign_keys=[uploaded_by])


class Question(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Verified four-option MCQ question item."""

    __tablename__ = "questions"
    __table_args__ = (
        CheckConstraint(
            "correct_option IN ('A', 'B', 'C', 'D')",
            name="correct_option",
        ),
        CheckConstraint("question_number > 0", name="question_number_positive"),
        UniqueConstraint(
            "subject_id",
            "question_number",
            name="uq_questions_subject_id_question_number",
        ),
        Index(
            "uq_questions_source_key_external_id",
            "source_key",
            "source_external_id",
            unique=True,
            postgresql_where=text(
                "source_key IS NOT NULL AND source_external_id IS NOT NULL"
            ),
        ),
        Index("ix_questions_topic_id_is_active", "topic_id", "is_active"),
        Index(
            "ix_questions_subject_id_active_number",
            "subject_id",
            "is_active",
            "question_number",
        ),
        Index("ix_questions_content_hash", "content_hash"),
        Index("ix_questions_exam_name_exam_year", "exam_name", "exam_year"),
        Index("ix_questions_is_active_difficulty", "is_active", "difficulty"),
    )

    subject_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("subjects.id", ondelete="RESTRICT"),
        nullable=False,
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("topics.id", ondelete="RESTRICT"),
        nullable=False,
    )
    question_number: Mapped[int] = mapped_column(Integer, nullable=False)
    source_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    source_external_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    import_batch_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("question_import_batches.id", ondelete="SET NULL"),
        nullable=True,
    )
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    option_a: Mapped[str] = mapped_column(Text, nullable=False)
    option_b: Mapped[str] = mapped_column(Text, nullable=False)
    option_c: Mapped[str] = mapped_column(Text, nullable=False)
    option_d: Mapped[str] = mapped_column(Text, nullable=False)
    correct_option: Mapped[str] = mapped_column(CHAR(1), nullable=False)
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    language: Mapped[str | None] = mapped_column(String(10), nullable=True)
    difficulty: Mapped[str | None] = mapped_column(String(20), nullable=True)
    exam_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    exam_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    question_type: Mapped[str | None] = mapped_column(
        String(30), nullable=True, default="mcq", server_default="mcq"
    )
    content_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    subject: Mapped[Subject] = relationship(back_populates="questions")
    topic: Mapped[Topic] = relationship(back_populates="questions")
    import_batch: Mapped[QuestionImportBatch | None] = relationship(
        back_populates="questions"
    )
    creator: Mapped[User | None] = relationship(foreign_keys=[created_by])
    updater: Mapped[User | None] = relationship(foreign_keys=[updated_by])
    exam_attempt_questions: Mapped[list[ExamAttemptQuestion]] = relationship(
        back_populates="question", passive_deletes=True
    )
    practice_session_questions: Mapped[list[PracticeSessionQuestion]] = relationship(
        back_populates="question", passive_deletes=True
    )
    mistake_vault_items: Mapped[list[MistakeVaultItem]] = relationship(
        back_populates="question", passive_deletes=True
    )
    ai_interactions: Mapped[list[AIInteraction]] = relationship(
        back_populates="question"
    )
