# PreliPath PostgreSQL Database Architecture

## 1. Database Overview

**PreliPath** uses **PostgreSQL** with **SQLAlchemy 2.0** (typed `Mapped` / `mapped_column` ORM models), **psycopg 3**, and **Alembic** for schema migrations.

- **Primary Keys:** UUIDv4 (`UUID`, with PostgreSQL `gen_random_uuid()` server default except `user_daily_usage`, which uses a composite `(user_id, usage_date)` primary key).
- **Timestamps:** PostgreSQL `TIMESTAMPTZ` stored in UTC (`func.now()` / `utc_now()`).
- **Student Usage Dates:** Computed using the `Asia/Dhaka` timezone (`DATE`).
- **Naming Convention:** Explicit `MetaData` naming conventions (`pk_`, `fk_`, `uq_`, `ck_`, `ix_`) defined in `app/db/base.py`.

---

## 2. Functional Table Groups & All 23 Tables

### Group A — Identity and Authentication (4 tables)
1. `users` — Student and admin accounts (lowercase-normalized email with case-insensitive uniqueness).
2. `auth_accounts` — External OAuth provider bindings (initially `google`), unique per `(provider, provider_user_id)`.
3. `auth_sessions` — Hashed refresh-token sessions (`INET` client IP, user agent, revocation timestamp).
4. `password_reset_tokens` — Single-use hashed password reset tokens with expiration and `used_at`.

### Group B — Question Bank (4 tables)
5. `subjects` — Top-level BCS Preliminary subjects with English name, Bangla display name (`name_bn`), slug, and display order.
6. `topics` — Subject-scoped topics (`UNIQUE(subject_id, slug)`).
7. `questions` — Four-option MCQs (`A`/`B`/`C`/`D` check constraint, soft deletion via `is_active`, partial unique index on `(source_key, source_external_id)`).
8. `question_import_batches` — Audit log of CSV imports (filename, SHA-256 checksum, row counts, status).

### Group C — Examination and Practice (5 tables)
9. `exam_modes` — Configurable exam modes (`quick_commute`: 50 questions / 1800s; `full_mock`: 100 target / 3600s; `+1 / -0.5 / 0` marking).
10. `exam_attempts` — Timed student exam runs with snapshotted mode metadata and scoring rules.
11. `exam_attempt_questions` — Immutable question/option/answer snapshots per attempt with student selections and marks.
12. `practice_sessions` — Untimed subject, topic, or mixed MCQ practice runs.
13. `practice_session_questions` — Practice question ordering, optional JSONB snapshot, selected answer, and status.

### Group D — Subscription and Payments (5 tables)
14. `subscription_plans` — Tier definitions (`FREE` at `0.00 BDT`; `PRO` with configurable price and duration).
15. `plan_entitlements` — Per-plan feature permissions (`enabled`, `limited`, `disabled`, `unconfigured`).
16. `subscriptions` — Paid user subscription records with plan snapshots and validity window.
17. `payment_transactions` — Payment records (initially `simulated`) without storing card numbers or secrets.
18. `user_daily_usage` — Daily usage counters keyed by `(user_id, usage_date)` in `Asia/Dhaka`.

### Group E — Learning and AI (3 tables)
19. `mistake_vault_items` — Per-user saved incorrect/skipped questions (`active`, `mastered`, `archived`).
20. `mistake_vault_reviews` — Complete retry history for each Mistake Vault item.
21. `ai_interactions` — Logs for `explain_question`, `weakness_analysis`, and `study_strategy` across providers (`mock`, `openai`, `gemini`, `anthropic`) without storing API keys.

### Group F — Administration (2 tables)
22. `platform_settings` — JSONB platform configuration keys (`mistake_vault_mastery_threshold`, `default_language`, `usage_timezone`).
23. `admin_audit_logs` — Audit trail of administrative actions with JSONB details.

*(Plus Alembic's internal `alembic_version` tracking table.)*

---

## 3. Entity Relationships & Deletion Policies

- **User-centric:**
  - `users` → `auth_accounts`, `auth_sessions`, `password_reset_tokens`: `1:N`, `ON DELETE CASCADE`.
  - `users` → `exam_attempts`, `practice_sessions`, `subscriptions`, `payment_transactions`, `user_daily_usage`, `mistake_vault_items`, `ai_interactions`: `1:N`, `ON DELETE RESTRICT` to preserve historical records.
- **Question Bank:**
  - `subjects` → `topics` → `questions`: `1:N`, `ON DELETE RESTRICT`.
  - `question_import_batches` → `questions`: `1:N`, `ON DELETE SET NULL`.
- **Examination & Practice:**
  - `exam_modes` → `exam_attempts`: `1:N`, `ON DELETE RESTRICT`.
  - `exam_attempts` → `exam_attempt_questions`: `1:N`, `ON DELETE CASCADE`.
  - `questions` → `exam_attempt_questions` / `practice_session_questions` / `mistake_vault_items`: `1:N`, `ON DELETE RESTRICT`.
  - `practice_sessions` → `practice_session_questions`: `1:N`, `ON DELETE CASCADE`.
- **Subscriptions & Learning:**
  - `subscription_plans` → `plan_entitlements`: `1:N`, `ON DELETE CASCADE`.
  - `subscription_plans` → `subscriptions` → `payment_transactions`: `1:N`, `ON DELETE RESTRICT`.
  - `mistake_vault_items` → `mistake_vault_reviews`: `1:N`, `ON DELETE CASCADE`.
- **Optional Audit Links (`created_by`, `updated_by`, `uploaded_by`, `actor_user_id`, `subject_id`/`topic_id` on attempt snapshots):** `ON DELETE SET NULL`.

---

## 4. Key Unique Constraints, Check Constraints & Indexes

### Unique Constraints & Partial Unique Indexes
- Case-insensitive user email: `uq_users_email_lower` on `lower(email)`.
- External account: `uq_auth_accounts_provider_provider_user_id` on `(provider, provider_user_id)`.
- Password reset token hash: `uq_password_reset_tokens_token_hash`.
- Subject slug: `uq_subjects_slug`.
- Topic within subject: `uq_topics_subject_id_slug` on `(subject_id, slug)`.
- Imported question identity: `uq_questions_source_key_external_id` on `(source_key, source_external_id)` where both are `NOT NULL`.
- Exam mode code: `uq_exam_modes_code`.
- Attempt question order & uniqueness: `uq_exam_attempt_questions_attempt_id_position`, `uq_exam_attempt_questions_attempt_id_question_id`.
- Practice session question order & uniqueness: `uq_practice_session_questions_session_id_position`, `uq_practice_session_questions_session_id_question_id`.
- Plan code & entitlement: `uq_subscription_plans_code`, `uq_plan_entitlements_plan_id_feature_code`.
- Transaction reference: `uq_payment_transactions_transaction_reference`.
- Mistake Vault uniqueness: `uq_mistake_vault_items_user_id_question_id` on `(user_id, question_id)`.
- Platform setting key: `uq_platform_settings_setting_key`.
- Single active exam attempt per student: `uq_exam_attempts_one_active_per_user` (`WHERE status = 'in_progress'`).
- Single active subscription per student: `uq_subscriptions_one_active_per_user` (`WHERE status = 'active'`).

### Check Constraints & Query Indexes
- Validated roles (`student`/`admin`), answers (`A`/`B`/`C`/`D`), statuses, positive durations/positions, non-negative counters/amounts, valid subscription date ranges (`expires_at > starts_at`), and `plan_entitlements` access-mode rules.
- Composite/lookup indexes on `users(email)`, `auth_sessions(user_id)`, `topics(subject_id)`, `questions(topic_id, is_active)`, `exam_attempts(user_id, created_at)`, `exam_attempts(user_id, status)`, `exam_attempt_questions(attempt_id, position)`, `practice_sessions(user_id, started_at)`, `subscriptions(user_id, status)`, `payment_transactions(user_id, created_at)`, `mistake_vault_items(user_id, status)`, `mistake_vault_reviews(vault_item_id, reviewed_at)`, `ai_interactions(user_id, created_at)`, and `admin_audit_logs(actor_user_id, created_at)`.

---

## 5. Domain Mechanics

### Question Snapshots & Examination Lifecycle
- `exam_attempts` snapshots `mode_code`, `mode_name`, marking rules (`+1`, `-0.5`, `0`), `target_question_count`, and `actual_question_count` (e.g., `full_mock` targets 100 while the initial verified dataset provides 50 questions, giving `max_marks = 50`).
- `exam_attempt_questions` snapshots subject/topic names, question text, all four options, `correct_answer_snapshot`, and `explanation_snapshot`. Active-exam API responses must withhold `correct_answer_snapshot` and `explanation_snapshot` until `submitted` or `auto_submitted`.
- Lifecycle statuses: `in_progress` → `submitted` (`manual`), `auto_submitted` (`timeout`), or `cancelled`.

### Subscription & Entitlement Logic
- `FREE` is the implicit default tier when no `active` row exists in `subscriptions`.
- Features with unconfirmed Free quotas use `access_mode = 'unconfigured'` rather than fabricated numeric limits or silent unlimited access.
- `user_daily_usage` tracks daily usage per `(user_id, usage_date)` in `Asia/Dhaka` and is updated transactionally by backend services.

### Mistake Vault Logic
- Stores one `mistake_vault_items` row per `(user_id, question_id)` with `wrong_count`, `skipped_count`, `consecutive_correct`, and `status` (`active`, `mastered`, `archived`).
- Every retry creates a `mistake_vault_reviews` row (`correct`, `incorrect`, `unanswered`).
- Default mastery threshold (`2` consecutive correct retries) is stored in `platform_settings` (`mistake_vault_mastery_threshold`).

---

## 6. Reference Data Seeding & CSV Import

Seed initial exam modes, subscription plans, entitlements, and platform settings (idempotent):

```fish
cd backend
source .venv/bin/activate.fish
python -m app.seed.reference_data
```

Import the official 50-question CSV dataset (idempotent; validates UTF-8 BOM, 10 columns, A/B/C/D answers, preserves Bangla/English text, deduplicates via `(source_key='markora_bcs_50', source_external_id)` and logs to `question_import_batches`):

```fish
python -m app.seed.import_questions
```

---

## 7. Alembic Migration & Verification Commands

*(Run inside `backend/` with `.venv` activated and `DATABASE_URL` configured in `backend/.env`.)*

- **Generate migration:**
  ```bash
  alembic revision --autogenerate -m "description"
  ```
- **Apply migrations:**
  ```bash
  alembic upgrade head
  ```
- **View current migration:**
  ```bash
  alembic current
  ```
- **View migration history:**
  ```bash
  alembic history
  ```
- **Check for model/schema differences:**
  ```bash
  alembic check
  ```
- **Verify SQLAlchemy & PostgreSQL connection:**
  ```bash
  python -m app.db.verify_connection
  ```
- **Run full automated test suite:**
  ```bash
  pytest -v
  ```

---

## 8. Backup and Migration Safety Notes

- Never store real `DATABASE_URL` credentials in `alembic.ini`, `backend/.env.example`, documentation, or Git commits; keep them only in gitignored `backend/.env`.
- Never use `Base.metadata.create_all()` in application startup or migrations.
- Always back up PostgreSQL (`pg_dump prelipath > backup.sql`) before applying schema changes to a populated environment, and avoid destructive `alembic downgrade` operations on shared/production databases.
