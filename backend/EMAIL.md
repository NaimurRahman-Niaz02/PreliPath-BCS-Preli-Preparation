# PreliPath Transactional Email Integration (AgentMail)

**AgentMail** is the sole transactional email delivery provider for **PreliPath**. All email dispatch happens exclusively inside the FastAPI backend via the official `agentmail` Python SDK—never from the React frontend.

---

## 1. AgentMail Setup & Environment Variables

1. Install backend dependencies inside `backend/.venv/`:
   ```fish
   cd backend
   source .venv/bin/activate.fish
   pip install -r requirements.txt
   ```
   *(In Bash/Zsh: `source .venv/bin/activate`)*
2. Configure the following variables locally in `backend/.env` (never commit `backend/.env` or expose `AGENTMAIL_API_KEY` to `frontend/`):

```env
EMAIL_PROVIDER=agentmail
AGENTMAIL_API_KEY=your_agentmail_api_key
AGENTMAIL_INBOX_ID=naim-programmer@agentmail.to
FRONTEND_URL=http://localhost:5173
EMAIL_VERIFICATION_EXPIRE_HOURS=24
EMAIL_RESEND_COOLDOWN_SECONDS=60
PASSWORD_RESET_EXPIRE_MINUTES=30
```

Safe placeholders are tracked in [backend/.env.example](file:///home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/backend/.env.example).

---

## 2. Verifying the Existing Inbox & Running the Manual Smoke Test

Before sending authentication emails, verify that your `AGENTMAIL_API_KEY` can access `AGENTMAIL_INBOX_ID`:

```fish
cd backend
source .venv/bin/activate.fish
python -m app.services.email.send_test_email --verify-only
```

If AgentMail uses an internal inbox ID that differs from the displayed email address, [agentmail_client.py](file:///home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/backend/app/services/email/agentmail_client.py) automatically resolves and caches the actual `inbox_id`.

To send one manual smoke-test email to an address you control:

```fish
python -m app.services.email.send_test_email --to your_email@example.com
```

---

## 3. Architecture & Modules

- [agentmail_client.py](file:///home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/backend/app/services/email/agentmail_client.py) — Thread-safe `AgentMail` SDK client wrapper (`client.inboxes.messages.send(...)`), inbox verification/resolution (`verify_inbox()`), strict provider/API key/recipient validation, `EmailDeliveryResult` / `EmailDeliveryError` handling, and `send_transactional_email_async()` via `anyio.to_thread.run_sync()`.
- [email_templates.py](file:///home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/backend/app/services/email/email_templates.py) — Mobile-friendly Bangla HTML + plain-text templates using PreliPath colors (`#4B1426`, `#17433F`, `#558467`, `#F8F9F5`, `#EFEABB`) and Hind Siliguri fallbacks.
- [email_service.py](file:///home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/backend/app/services/email/email_service.py) — Reusable `send_verification_email()` and `send_password_reset_email()` functions plus `EmailService`, logging only recipient domain and AgentMail `message_id` (never tokens, URLs, or API keys).

---

## 4. Email Workflows

### Registration Verification (`POST /api/v1/auth/register` & `/resend-verification`)
1. Validates input, normalizes email, checks existing `users` and `pending_registrations`.
2. Persists `pending_registrations` (Argon2id password hash + SHA-256 verification token hash) and **commits before calling AgentMail** so no DB transaction stays open during network I/O.
3. Sends `PreliPath অ্যাকাউন্ট যাচাই করুন` to the student's submitted email address with `FRONTEND_URL/verify-email?token=...`.
4. Updates `email_delivery_status` (`sent` or `failed`). On failure, preserves the pending row for retry (`503 email_delivery_failed`) without creating an account in `users`.

### Password Recovery (`POST /api/v1/auth/forgot-password` & `/reset-password`)
1. For active existing users, stores a single-use hashed token in `password_reset_tokens` (`PASSWORD_RESET_EXPIRE_MINUTES=30`) and commits before calling AgentMail.
2. Sends `PreliPath পাসওয়ার্ড পরিবর্তন করুন` to the requested account's email with `FRONTEND_URL/reset-password?token=...`.
3. Returns a generic `password_reset_email_sent` response regardless of account existence.
4. `POST /api/v1/auth/reset-password` verifies the single-use token, updates the Argon2id hash, revokes prior sessions, and automatically logs the user in.
