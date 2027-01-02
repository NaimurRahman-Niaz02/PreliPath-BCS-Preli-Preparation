"""Pydantic schemas for PreliPath exam scheduling, catalogue, and details."""

from datetime import datetime
import uuid

from pydantic import BaseModel, Field


class ExamModePublic(BaseModel):
    """Exam format configuration sourced directly from exam_modes."""

    id: uuid.UUID
    code: str
    name: str
    name_bn: str
    target_question_count: int
    duration_seconds: int
    duration_minutes: int
    correct_marks: float
    incorrect_marks: float
    unanswered_marks: float
    pass_percentage: float | None = None


class DailyScheduleConfigPublic(BaseModel):
    """Central recurring daily Quick Commute schedule settings."""

    enabled: bool
    exam_slug: str
    start_time: str
    timezone: str
    horizon_days: int


class DailyExamOccurrencePublic(BaseModel):
    """One dated occurrence of a scheduled exam (Quick Commute or scheduled Full Mock)."""

    exam_id: uuid.UUID
    code: str
    slug: str
    title: str
    title_bn: str
    description: str
    availability_type: str
    status: str
    occurrence_date: str
    occurrence_status: str
    occurrence_status_bn: str
    start_time_local: str
    timezone: str
    starts_at_utc: datetime
    ends_at_utc: datetime
    seconds_until_start: int
    seconds_until_end: int
    is_within_window: bool
    is_past_practice: bool = False
    exam_mode: ExamModePublic


class PastExamPublic(BaseModel):
    """Past exam or published practice exam entry open to all students."""

    id: uuid.UUID
    code: str
    slug: str
    title: str
    title_bn: str
    description: str
    availability_type: str
    availability_label_bn: str
    status: str
    published_at: datetime | None = None
    occurrence_date: str | None = None
    occurrence_status: str = "past"
    occurrence_status_bn: str = "পূর্ববর্তী পরীক্ষা"
    start_time_local: str | None = None
    timezone: str = "Asia/Dhaka"
    starts_at_utc: datetime | None = None
    ended_at_utc: datetime | None = None
    is_past_practice: bool = True
    exam_mode: ExamModePublic


class ExamPaginationPublic(BaseModel):
    """Pagination metadata for exam listing endpoints."""

    page: int
    page_size: int
    total_items: int
    total_pages: int
    has_prev: bool
    has_next: bool


class ExamOverviewResponse(BaseModel):
    """Summary counts and next upcoming daily occurrence for landing and /exams."""

    upcoming_count: int
    on_demand_count: int
    daily_schedule_enabled: bool
    schedule_config: DailyScheduleConfigPublic
    next_occurrence: DailyExamOccurrencePublic | None = None
    server_time_utc: datetime


class UpcomingExamsResponse(BaseModel):
    """Paginated chronological list of upcoming daily Quick Commute occurrences."""

    occurrences: list[DailyExamOccurrencePublic] = Field(default_factory=list)
    pagination: ExamPaginationPublic
    schedule_config: DailyScheduleConfigPublic
    query: str = ""
    server_time_utc: datetime


class PastExamsResponse(BaseModel):
    """Paginated list of published on-demand Full Mock exams."""

    exams: list[PastExamPublic] = Field(default_factory=list)
    pagination: ExamPaginationPublic
    query: str = ""
    server_time_utc: datetime


class ExamSearchResponse(BaseModel):
    """Combined search results across upcoming Quick Commute and Full Mock exams."""

    query: str
    upcoming: list[DailyExamOccurrencePublic] = Field(default_factory=list)
    past: list[PastExamPublic] = Field(default_factory=list)
    upcoming_total: int
    past_total: int
    server_time_utc: datetime


class ExamCatalogueSummaryPublic(BaseModel):
    """Core exam catalogue details rendered on the details page."""

    id: uuid.UUID
    code: str
    slug: str
    title: str
    title_bn: str
    description: str
    availability_type: str
    availability_label_bn: str
    status: str
    published_at: datetime | None = None
    exam_mode: ExamModePublic


class UserExamContextPublic(BaseModel):
    """Authenticated viewer's active/prior attempt context on an exam details view."""

    active_attempt_id: uuid.UUID | None = None
    active_attempt_same_exam: bool = False
    completed_occurrence_attempt_id: uuid.UUID | None = None
    completed_attempt_id: uuid.UUID | None = None


class ExamDetailResponse(BaseModel):
    """Complete details-only payload for either a daily or on-demand exam."""

    exam: ExamCatalogueSummaryPublic
    occurrence: DailyExamOccurrencePublic | None = None
    schedule_config: DailyScheduleConfigPublic | None = None
    paper_ready: bool = False
    actual_question_count: int = 0
    user_context: UserExamContextPublic | None = None
    instructions_bn: list[str] = Field(default_factory=list)
    participation_notice_bn: str
    server_time_utc: datetime


class ExamScheduleOccurrenceResponse(BaseModel):
    """Dedicated schedule occurrence lookup response."""

    occurrence: DailyExamOccurrencePublic
    schedule_config: DailyScheduleConfigPublic
    server_time_utc: datetime


class StartExamAttemptRequest(BaseModel):
    """Optional occurrence date when starting a daily scheduled exam."""

    occurrence_date: str | None = Field(default=None, max_length=20)


class ExamOptionPublic(BaseModel):
    """Single MCQ option snapshot."""

    key: str
    text: str


class ExamAttemptQuestionPublic(BaseModel):
    """Active exam question snapshot without exposing correct_answer or explanation."""

    id: uuid.UUID
    position: int
    subject_name: str
    topic_name: str
    question_text: str
    options: list[ExamOptionPublic] = Field(default_factory=list)
    selected_answer: str | None = None
    marked_for_review: bool = False
    answered_at: datetime | None = None


class ExamPaletteItemPublic(BaseModel):
    """Compact palette entry reflecting server-persisted answer/review state."""

    id: uuid.UUID
    position: int
    is_answered: bool
    marked_for_review: bool


class ExamAttemptModeSummaryPublic(BaseModel):
    """Snapshotted mode & marking rule summary for an attempt."""

    code: str
    name: str
    target_question_count: int
    actual_question_count: int
    duration_seconds: int
    duration_minutes: int
    correct_marks: float
    incorrect_marks: float
    unanswered_marks: float
    pass_percentage: float | None = None


class ExamAttemptMetadataPublic(BaseModel):
    """Authoritative exam attempt metadata, deadline timing, and palette."""

    attempt_id: uuid.UUID
    exam_id: uuid.UUID | None = None
    exam_slug: str | None = None
    exam_title: str
    exam_title_bn: str
    availability_type: str
    occurrence_date: str | None = None
    status: str
    submission_type: str | None = None
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None = None
    server_now: datetime
    remaining_seconds: int
    duration_seconds: int
    target_question_count: int
    actual_question_count: int
    total_pages: int
    page_size: int
    answered_count: int
    unanswered_count: int
    marked_for_review_count: int
    resumed: bool = False
    exam_mode: ExamAttemptModeSummaryPublic
    palette: list[ExamPaletteItemPublic] = Field(default_factory=list)


class ExamAttemptQuestionsPageResponse(BaseModel):
    """Paginated slice of 10 snapshotted active questions."""

    attempt_id: uuid.UUID
    questions: list[ExamAttemptQuestionPublic] = Field(default_factory=list)
    pagination: ExamPaginationPublic
    range_start: int
    range_end: int


class StartExamAttemptResponse(BaseModel):
    """Response returned when starting or resuming an active attempt."""

    attempt: ExamAttemptMetadataPublic
    first_page: ExamAttemptQuestionsPageResponse


class UpdateAttemptAnswerRequest(BaseModel):
    """Idempotent answer save or clear payload."""

    selected_answer: str | None = Field(default=None, max_length=4)


class UpdateAttemptAnswerResponse(BaseModel):
    """Confirmed server answer save state."""

    attempt_id: uuid.UUID
    attempt_question_id: uuid.UUID
    position: int
    selected_answer: str | None = None
    marked_for_review: bool
    answered_at: datetime | None = None
    answered_count: int
    unanswered_count: int
    marked_for_review_count: int
    server_now: datetime


class UpdateAttemptReviewRequest(BaseModel):
    """Toggle/set Mark for Review flag."""

    marked_for_review: bool


class UpdateAttemptReviewResponse(BaseModel):
    """Confirmed server Mark for Review state."""

    attempt_id: uuid.UUID
    attempt_question_id: uuid.UUID
    position: int
    selected_answer: str | None = None
    marked_for_review: bool
    answered_count: int
    unanswered_count: int
    marked_for_review_count: int
    server_now: datetime


class SubmitExamAttemptResponse(BaseModel):
    """Finalized attempt score summary."""

    attempt_id: uuid.UUID
    status: str
    submission_type: str | None = None
    submitted_at: datetime
    total_score: float
    max_marks: float
    percentage: float
    correct_count: int
    incorrect_count: int
    unanswered_count: int
    passed: bool | None = None


class SubjectBreakdownPublic(BaseModel):
    """Subject-wise snapshot breakdown on result page."""

    subject_id: uuid.UUID | None = None
    name: str
    total_questions: int
    correct_count: int
    incorrect_count: int
    unanswered_count: int
    marks_obtained: float


class TopicBreakdownPublic(BaseModel):
    """Topic-wise snapshot breakdown on result page."""

    topic_id: uuid.UUID | None = None
    name: str
    subject_name: str
    total_questions: int
    correct_count: int
    incorrect_count: int
    unanswered_count: int
    marks_obtained: float


class ExamResultQuestionReviewPublic(BaseModel):
    """Submitted answer review item with revealed correct answer and explanation."""

    id: uuid.UUID
    question_id: uuid.UUID
    position: int
    subject_name: str
    topic_name: str
    question_text: str
    options: list[ExamOptionPublic] = Field(default_factory=list)
    selected_answer: str | None = None
    correct_answer: str
    result_status: str
    awarded_marks: float
    marked_for_review: bool
    explanation: str | None = None


class ExamAttemptResultResponse(BaseModel):
    """Complete result & answer review payload."""

    attempt_id: uuid.UUID
    exam_id: uuid.UUID | None = None
    exam_slug: str | None = None
    exam_title: str
    exam_title_bn: str
    availability_type: str
    occurrence_date: str | None = None
    status: str
    submission_type: str | None = None
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime
    time_used_seconds: int
    actual_question_count: int
    answered_count: int
    correct_count: int
    incorrect_count: int
    unanswered_count: int
    total_score: float
    max_marks: float
    percentage: float
    passed: bool | None = None
    retake_allowed: bool = False
    exam_mode: ExamAttemptModeSummaryPublic
    subject_breakdown: list[SubjectBreakdownPublic] = Field(default_factory=list)
    topic_breakdown: list[TopicBreakdownPublic] = Field(default_factory=list)
    questions: list[ExamResultQuestionReviewPublic] = Field(default_factory=list)


class ExamHistoryItemPublic(BaseModel):
    """Single item in the authenticated user's exam history."""

    attempt_id: uuid.UUID
    exam_id: uuid.UUID | None = None
    exam_slug: str | None = None
    exam_title: str
    exam_title_bn: str
    mode_code: str
    mode_name: str
    occurrence_date: str | None = None
    status: str
    submission_type: str | None = None
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None = None
    actual_question_count: int
    correct_count: int
    incorrect_count: int
    unanswered_count: int
    total_score: float | None = None
    max_marks: float
    percentage: float | None = None
    passed: bool | None = None


class ExamHistoryResponse(BaseModel):
    """Paginated private examination history response."""

    items: list[ExamHistoryItemPublic] = Field(default_factory=list)
    pagination: ExamPaginationPublic
    server_now: datetime
