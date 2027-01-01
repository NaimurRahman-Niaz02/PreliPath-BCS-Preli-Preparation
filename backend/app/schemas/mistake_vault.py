"""Pydantic schemas for PreliPath Mistake Vault overview, items, retries, and history."""

from datetime import datetime
import uuid

from pydantic import BaseModel, Field


class MistakeVaultOverviewPublic(BaseModel):
    """Real DB statistics overview for the user's Mistake Vault."""

    active_count: int
    mastered_count: int
    archived_count: int
    total_wrong_count: int
    total_skipped_count: int
    mastery_threshold: int


class MistakeVaultTopicFilterPublic(BaseModel):
    """Active topic filter option scoped under a subject."""

    id: uuid.UUID
    subject_id: uuid.UUID
    name: str
    name_bn: str | None = None
    slug: str


class MistakeVaultSubjectFilterPublic(BaseModel):
    """Active subject filter option with nested active topics and user count."""

    id: uuid.UUID
    name: str
    name_bn: str | None = None
    slug: str
    item_count: int
    topics: list[MistakeVaultTopicFilterPublic] = Field(default_factory=list)


class MistakeVaultSubjectsResponse(BaseModel):
    """Filterable subject/topic metadata response."""

    subjects: list[MistakeVaultSubjectFilterPublic] = Field(default_factory=list)


class MistakeVaultOptionPublic(BaseModel):
    """Single MCQ option without exposing correctness before submission."""

    key: str
    text: str


class MistakeVaultQuestionPublic(BaseModel):
    """Original question-bank item attached to a Mistake Vault record."""

    id: uuid.UUID
    question_number: int
    question_text: str
    subject_id: uuid.UUID
    subject_name: str
    subject_name_bn: str | None = None
    topic_id: uuid.UUID
    topic_name: str
    topic_name_bn: str | None = None
    difficulty: str | None = None
    exam_name: str | None = None
    exam_year: int | None = None
    options: list[MistakeVaultOptionPublic] = Field(default_factory=list)


class MistakeVaultItemPublic(BaseModel):
    """Owned Mistake Vault card/item payload (never exposes answer before retry)."""

    id: uuid.UUID
    question_id: uuid.UUID
    status: str
    wrong_count: int
    skipped_count: int
    consecutive_correct: int
    mastery_threshold: int
    first_added_at: datetime
    last_attempted_at: datetime
    last_reviewed_at: datetime | None = None
    mastered_at: datetime | None = None
    question_is_active: bool
    question: MistakeVaultQuestionPublic


class MistakeVaultPaginationPublic(BaseModel):
    """Pagination metadata for Mistake Vault listings."""

    page: int
    page_size: int
    total_items: int
    total_pages: int
    has_prev: bool
    has_next: bool


class MistakeVaultItemsResponse(BaseModel):
    """Paginated Mistake Vault items plus refreshed counts overview."""

    items: list[MistakeVaultItemPublic] = Field(default_factory=list)
    pagination: MistakeVaultPaginationPublic
    overview: MistakeVaultOverviewPublic


class MistakeVaultReviewPublic(BaseModel):
    """One recorded deliberate retry against a Mistake Vault item."""

    id: uuid.UUID
    vault_item_id: uuid.UUID
    selected_answer: str | None = None
    result_status: str
    reviewed_at: datetime


class MistakeVaultQueueContextPublic(BaseModel):
    """Server-computed queue position and neighbor links across paginated active items."""

    position: int | None = None
    total_active: int = 0
    prev_item_id: uuid.UUID | None = None
    next_item_id: uuid.UUID | None = None


class MistakeVaultItemDetailResponse(BaseModel):
    """Detailed retry view for one owned Mistake Vault item, paginated history, and queue neighbors."""

    item: MistakeVaultItemPublic
    reviews: list[MistakeVaultReviewPublic] = Field(default_factory=list)
    reviews_pagination: MistakeVaultPaginationPublic | None = None
    queue: MistakeVaultQueueContextPublic | None = None


class MistakeVaultReviewsResponse(BaseModel):
    """Paginated review history for a single Mistake Vault item."""

    item_id: uuid.UUID
    reviews: list[MistakeVaultReviewPublic] = Field(default_factory=list)
    pagination: MistakeVaultPaginationPublic


class SubmitMistakeVaultReviewRequest(BaseModel):
    """Deliberate retry or skip payload."""

    selected_answer: str | None = Field(default=None, max_length=4)
    idempotency_key: str | None = Field(default=None, max_length=80)


class SubmitMistakeVaultReviewResponse(BaseModel):
    """Full feedback, revealed explanation, and updated mastery state after retry."""

    item_id: uuid.UUID
    review_id: uuid.UUID
    result_status: str
    selected_answer: str | None = None
    correct_answer: str
    correct_option_text: str
    explanation: str | None = None
    wrong_count: int
    skipped_count: int
    consecutive_correct: int
    mastery_threshold: int
    status: str
    last_attempted_at: datetime
    last_reviewed_at: datetime | None = None
    mastered_at: datetime | None = None
    reviewed_at: datetime


class UpdateMistakeVaultStatusRequest(BaseModel):
    """Archive or restore-to-active status mutation."""

    status: str = Field(..., max_length=20)


class UpdateMistakeVaultStatusResponse(BaseModel):
    """Updated item after archive or restore."""

    item: MistakeVaultItemPublic
