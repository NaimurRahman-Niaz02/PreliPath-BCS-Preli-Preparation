"""Central registry of all PreliPath SQLAlchemy ORM models."""

from app.models.administration import AdminAuditLog, PlatformSetting
from app.models.authentication import (
    AuthAccount,
    AuthRateLimitEvent,
    AuthRefreshToken,
    AuthSession,
    PasswordResetToken,
    PendingRegistration,
)
from app.models.examination import (
    Exam,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamMode,
    ExamQuestion,
)
from app.models.learning import AIInteraction, MistakeVaultItem, MistakeVaultReview
from app.models.practice import PracticeSession, PracticeSessionQuestion
from app.models.question_bank import Question, QuestionImportBatch, Subject, Topic
from app.models.subscription import (
    PaymentTransaction,
    PlanEntitlement,
    Subscription,
    SubscriptionPlan,
    UserDailyUsage,
)
from app.models.user import User

__all__ = [
    "AIInteraction",
    "AdminAuditLog",
    "AuthAccount",
    "AuthRateLimitEvent",
    "AuthRefreshToken",
    "AuthSession",
    "Exam",
    "ExamAttempt",
    "ExamAttemptQuestion",
    "ExamMode",
    "ExamQuestion",
    "MistakeVaultItem",
    "MistakeVaultReview",
    "PasswordResetToken",
    "PaymentTransaction",
    "PendingRegistration",
    "PlanEntitlement",
    "PlatformSetting",
    "PracticeSession",
    "PracticeSessionQuestion",
    "Question",
    "QuestionImportBatch",
    "Subject",
    "Subscription",
    "SubscriptionPlan",
    "Topic",
    "User",
    "UserDailyUsage",
]
