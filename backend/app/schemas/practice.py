"""Pydantic schemas for PreliPath Anushilon (stateless question-reading practice)."""

import uuid

from pydantic import BaseModel, Field

DEFAULT_QUESTIONS_PER_PAGE = 10


class PracticeOverviewPublic(BaseModel):
    """Real question-bank overview counts for the Anushilon statistics box."""

    total_questions: int
    total_subjects: int
    total_topics: int
    questions_per_page: int = DEFAULT_QUESTIONS_PER_PAGE


class PracticeSubjectPublic(BaseModel):
    """Active BCS subject with topic and active question counts."""

    id: uuid.UUID
    name: str
    name_bn: str | None = None
    slug: str
    display_order: int
    topic_count: int
    question_count: int


class PracticeSubjectsResponse(BaseModel):
    """List of active subjects available for reading practice."""

    subjects: list[PracticeSubjectPublic] = Field(default_factory=list)


class PracticeOptionPublic(BaseModel):
    """Single MCQ answer choice preserving exact option text."""

    key: str
    text: str


class PracticeQuestionPublic(BaseModel):
    """Public reading-view question payload without exposing answer or explanation."""

    id: uuid.UUID
    subject_id: uuid.UUID
    question_number: int
    question_text: str
    topic_id: uuid.UUID | None = None
    topic_name: str | None = None
    topic_name_bn: str | None = None
    difficulty: str | None = None
    exam_name: str | None = None
    exam_year: int | None = None
    options: list[PracticeOptionPublic] = Field(default_factory=list)


class PracticePaginationPublic(BaseModel):
    """Pagination metadata for a subject's 10-question reading pages."""

    page: int
    page_size: int
    total_questions: int
    total_pages: int
    has_prev: bool
    has_next: bool
    range_start: int
    range_end: int


class SubjectQuestionsResponse(BaseModel):
    """Paginated question page payload for a single subject."""

    subject: PracticeSubjectPublic
    questions: list[PracticeQuestionPublic] = Field(default_factory=list)
    pagination: PracticePaginationPublic
    target_question_number: int | None = None


class CheckQuestionAnswerRequest(BaseModel):
    """Request payload for instant stateless MCQ option checking."""

    selected_option: str = Field(..., min_length=1, max_length=4)
    subject_identifier: str | None = Field(default=None, max_length=120)


class CheckQuestionAnswerResponse(BaseModel):
    """Stateless evaluation response without revealing the answer prematurely."""

    question_id: uuid.UUID
    question_number: int
    selected_option: str
    is_correct: bool


class RevealQuestionAnswerResponse(BaseModel):
    """Explicitly requested correct option and optional explanation for one question."""

    question_id: uuid.UUID
    question_number: int
    correct_option: str
    correct_option_text: str
    explanation: str | None = None
