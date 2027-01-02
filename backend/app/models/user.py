"""User account ORM model."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, Index, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.authentication import AuthAccount, AuthSession, PasswordResetToken
    from app.models.examination import ExamAttempt
    from app.models.learning import AIInteraction, MistakeVaultItem, StudyPlan
    from app.models.practice import PracticeSession
    from app.models.subscription import PaymentTransaction, Subscription, UserDailyUsage


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Registered PreliPath student or administrator account."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('student', 'admin')", name="role"),
        Index("ix_users_email", "email"),
        Index("uq_users_email_lower", func.lower(text("email")), unique=True),
    )

    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    password_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    role: Mapped[str] = mapped_column(
        String(20), nullable=False, default="student", server_default="student"
    )
    target_bcs_batch: Mapped[str | None] = mapped_column(String(50), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    email_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    auth_accounts: Mapped[list[AuthAccount]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    auth_sessions: Mapped[list[AuthSession]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    password_reset_tokens: Mapped[list[PasswordResetToken]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    subscriptions: Mapped[list[Subscription]] = relationship(
        back_populates="user", passive_deletes=True
    )
    payment_transactions: Mapped[list[PaymentTransaction]] = relationship(
        back_populates="user", passive_deletes=True
    )
    daily_usages: Mapped[list[UserDailyUsage]] = relationship(
        back_populates="user", passive_deletes=True
    )
    exam_attempts: Mapped[list[ExamAttempt]] = relationship(
        back_populates="user", passive_deletes=True
    )
    practice_sessions: Mapped[list[PracticeSession]] = relationship(
        back_populates="user", passive_deletes=True
    )
    mistake_vault_items: Mapped[list[MistakeVaultItem]] = relationship(
        back_populates="user", passive_deletes=True
    )
    ai_interactions: Mapped[list[AIInteraction]] = relationship(
        back_populates="user", passive_deletes=True
    )
    study_plans: Mapped[list[StudyPlan]] = relationship(
        back_populates="user", passive_deletes=True
    )

    @validates("email")
    def _normalize_email(self, _key: str, value: str) -> str:
        """Normalize user emails to lowercase without surrounding whitespace."""
        return value.strip().lower()

    @property
    def has_password(self) -> bool:
        """Return True if the account has a local password configured."""
        return bool(self.password_hash)

    @property
    def auth_providers(self) -> list[str]:
        """Return active authentication methods linked to this user identity."""
        providers: list[str] = []
        if self.password_hash:
            providers.append("email")
        for account in self.auth_accounts:
            if account.provider not in providers:
                providers.append(account.provider)
        return providers
