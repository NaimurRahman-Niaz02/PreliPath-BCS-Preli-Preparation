"""Modular administrative services for PreliPath Admin Dashboard."""

from app.services.admin.ai_usage_service import (
    get_ai_usage_overview,
    list_ai_interactions,
)
from app.services.admin.audit_service import (
    AdminDomainError,
    list_audit_logs,
    record_admin_audit,
    sanitize_audit_details,
)
from app.services.admin.exam_service import (
    create_admin_exam,
    get_admin_exam_detail,
    list_admin_exams,
    prepare_admin_exam_paper,
    update_admin_exam,
    update_admin_exam_paper_questions,
)
from app.services.admin.overview_service import get_admin_overview
from app.services.admin.question_bank_service import (
    create_question,
    create_subject,
    create_topic,
    get_question_bank_overview,
    get_question_detail,
    list_import_batches,
    list_questions,
    list_subjects,
    list_topics,
    run_admin_csv_import,
    update_question,
    update_subject,
    update_topic,
)
from app.services.admin.settings_service import (
    list_admin_settings,
    update_admin_setting,
)
from app.services.admin.subscription_service import (
    list_admin_plan_entitlements,
    list_admin_subscriptions,
    list_admin_transactions,
    update_admin_entitlement,
)
from app.services.admin.user_service import (
    get_admin_user_details,
    list_admin_users,
    revoke_admin_user_session,
    update_admin_user_role,
    update_admin_user_status,
)

__all__ = [
    "AdminDomainError",
    "create_admin_exam",
    "create_question",
    "create_subject",
    "create_topic",
    "get_admin_exam_detail",
    "get_admin_overview",
    "get_admin_user_details",
    "get_ai_usage_overview",
    "get_question_bank_overview",
    "get_question_detail",
    "list_admin_exams",
    "list_admin_plan_entitlements",
    "list_admin_settings",
    "list_admin_subscriptions",
    "list_admin_transactions",
    "list_admin_users",
    "list_ai_interactions",
    "list_audit_logs",
    "list_import_batches",
    "list_questions",
    "list_subjects",
    "list_topics",
    "prepare_admin_exam_paper",
    "record_admin_audit",
    "revoke_admin_user_session",
    "run_admin_csv_import",
    "sanitize_audit_details",
    "update_admin_entitlement",
    "update_admin_exam",
    "update_admin_exam_paper_questions",
    "update_admin_setting",
    "update_admin_user_role",
    "update_admin_user_status",
]
