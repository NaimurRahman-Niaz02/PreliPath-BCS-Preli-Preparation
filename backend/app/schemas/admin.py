"""Pydantic request and response schemas for PreliPath Administration Portal."""

from datetime import date, datetime
from typing import Any, Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field


class AdminPaginationPublic(BaseModel):
    """Standard server pagination metadata."""

    page: int
    page_size: int
    total_items: int
    total_pages: int
    has_prev: bool
    has_next: bool


class AdminOverviewResponse(BaseModel):
    """Full platform statistics, charts, and recent activity (preserves legacy flat keys)."""

    period: Literal["7d", "30d", "90d", "all"] = "30d"
    timezone: str = "Asia/Dhaka"
    generated_at: datetime

    # Legacy flat keys preserved for backwards compatibility
    total_users: int
    active_users: int
    student_count: int
    admin_count: int
    pending_registrations_count: int
    active_sessions_count: int
    total_subjects: int
    total_topics: int
    total_questions: int

    user_stats: dict[str, Any]
    subscription_stats: dict[str, Any]
    question_bank_stats: dict[str, Any]
    exam_stats: dict[str, Any]
    ai_stats: dict[str, Any]
    charts: dict[str, Any]
    recent_activity: dict[str, Any]


class AdminUsersResponse(BaseModel):
    """Paginated/filtered list of safe user records."""

    users: list[dict[str, Any]]
    pagination: AdminPaginationPublic


class AdminUserStatusUpdateRequest(BaseModel):
    """Activate or deactivate user account."""

    model_config = ConfigDict(extra="forbid")

    is_active: bool
    reason: str | None = Field(default=None, max_length=250)


class AdminUserRoleUpdateRequest(BaseModel):
    """Change user role between 'student' and 'admin'."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["student", "admin"]
    reason: str | None = Field(default=None, max_length=250)


class AdminSubjectCreateRequest(BaseModel):
    """Create a Question Bank Subject."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    name_bn: str | None = Field(default=None, max_length=150)
    slug: str = Field(min_length=1, max_length=120)
    display_order: int = 0
    is_active: bool = True


class AdminSubjectUpdateRequest(BaseModel):
    """Update a Question Bank Subject."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=120)
    name_bn: str | None = Field(default=None, max_length=150)
    slug: str | None = Field(default=None, min_length=1, max_length=120)
    display_order: int | None = None
    is_active: bool | None = None


class AdminTopicCreateRequest(BaseModel):
    """Create a Topic inside a Subject."""

    model_config = ConfigDict(extra="forbid")

    subject_id: uuid.UUID
    name: str = Field(min_length=1, max_length=150)
    name_bn: str | None = Field(default=None, max_length=150)
    slug: str = Field(min_length=1, max_length=150)
    is_active: bool = True


class AdminTopicUpdateRequest(BaseModel):
    """Update a Topic."""

    model_config = ConfigDict(extra="forbid")

    subject_id: uuid.UUID | None = None
    name: str | None = Field(default=None, min_length=1, max_length=150)
    name_bn: str | None = Field(default=None, max_length=150)
    slug: str | None = Field(default=None, min_length=1, max_length=150)
    is_active: bool | None = None


class AdminQuestionCreateRequest(BaseModel):
    """Create a verified 4-option MCQ question."""

    model_config = ConfigDict(extra="forbid")

    subject_id: uuid.UUID
    topic_id: uuid.UUID
    question_number: int | None = None
    question_text: str = Field(min_length=1)
    option_a: str = Field(min_length=1)
    option_b: str = Field(min_length=1)
    option_c: str = Field(min_length=1)
    option_d: str = Field(min_length=1)
    correct_option: Literal["A", "B", "C", "D"]
    explanation: str | None = None
    language: str | None = Field(default=None, max_length=10)
    difficulty: str | None = Field(default=None, max_length=20)
    exam_name: str | None = Field(default=None, max_length=120)
    exam_year: int | None = Field(default=None, ge=1970, le=2100)
    is_active: bool = True


class AdminQuestionUpdateRequest(BaseModel):
    """Update an existing Question without mutating historical attempt/vault snapshots."""

    model_config = ConfigDict(extra="forbid")

    subject_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    question_number: int | None = None
    question_text: str | None = Field(default=None, min_length=1)
    option_a: str | None = Field(default=None, min_length=1)
    option_b: str | None = Field(default=None, min_length=1)
    option_c: str | None = Field(default=None, min_length=1)
    option_d: str | None = Field(default=None, min_length=1)
    correct_option: Literal["A", "B", "C", "D"] | None = None
    explanation: str | None = None
    language: str | None = Field(default=None, max_length=10)
    difficulty: str | None = Field(default=None, max_length=20)
    exam_name: str | None = Field(default=None, max_length=120)
    exam_year: int | None = Field(default=None, ge=1970, le=2100)
    is_active: bool | None = None


class AdminExamCreateRequest(BaseModel):
    """Create a draft exam offering."""

    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=1, max_length=80)
    slug: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=200)
    title_bn: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1)
    mode_code: str = Field(min_length=1, max_length=40)
    availability_type: Literal["daily_scheduled", "on_demand"] = "on_demand"
    question_count_override: int | None = Field(default=None, ge=1, le=500)
    duration_seconds_override: int | None = Field(default=None, ge=60, le=18000)
    scheduled_start_at: datetime | None = None


class AdminExamUpdateRequest(BaseModel):
    """Update exam metadata or lifecycle status."""

    model_config = ConfigDict(extra="forbid")

    slug: str | None = Field(default=None, min_length=1, max_length=120)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    title_bn: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, min_length=1)
    mode_code: str | None = Field(default=None, min_length=1, max_length=40)
    availability_type: Literal["daily_scheduled", "on_demand"] | None = None
    status: Literal["draft", "published", "cancelled", "archived"] | None = None
    question_count_override: int | None = None
    duration_seconds_override: int | None = None
    scheduled_start_at: datetime | None = None


class AdminExamPaperPrepareRequest(BaseModel):
    """Optional occurrence date for daily scheduled paper preparation."""

    model_config = ConfigDict(extra="forbid")

    occurrence_date: date | None = None


class AdminExamPaperQuestionsRequest(BaseModel):
    """Replace ordered question IDs for an exam paper."""

    model_config = ConfigDict(extra="forbid")

    question_ids: list[uuid.UUID] = Field(default_factory=list, max_length=300)
    occurrence_date: date | None = None


class AdminEntitlementUpdateRequest(BaseModel):
    """Update access mode and limits for an existing PlanEntitlement."""

    model_config = ConfigDict(extra="forbid")

    access_mode: Literal["enabled", "limited", "disabled", "unconfigured"]
    limit_value: int | None = None
    limit_period: Literal["day", "month", "lifetime", "none"] | None = "none"


class AdminSettingUpdateRequest(BaseModel):
    """Update value of an allowlisted runtime PlatformSetting."""

    model_config = ConfigDict(extra="forbid")

    setting_value: dict[str, Any]
