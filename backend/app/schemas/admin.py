"""Pydantic schemas for role-protected administrative overview endpoints."""

from pydantic import BaseModel

from app.schemas.auth import UserPublic


class AdminOverviewResponse(BaseModel):
    """Aggregate platform statistics returned to authenticated administrators."""

    total_users: int
    active_users: int
    student_count: int
    admin_count: int
    pending_registrations_count: int
    active_sessions_count: int
    total_subjects: int
    total_topics: int
    total_questions: int


class AdminUsersResponse(BaseModel):
    """Paginated/recent list of registered users for admin inspection."""

    users: list[UserPublic]
