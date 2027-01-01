# PreliPath Backend

FastAPI + SQLAlchemy 2.0 + PostgreSQL + Alembic backend for the **PreliPath** BCS Preliminary preparation platform.

---

## 1. Installation (Linux)

Create and activate the virtual environment inside `backend/.venv/`, then install dependencies (including the official `agentmail` Python SDK):

**Fish shell:**
```fish
cd backend
python3 -m venv .venv
source .venv/bin/activate.fish
pip install -r requirements.txt
```

**Bash / Zsh:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

---

## 2. Environment Variables & AgentMail Inbox Setup

Copy [backend/.env.example](file:///home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/backend/.env.example) to `backend/.env` and configure your local secrets (never commit `backend/.env`):

```env
DATABASE_URL=postgresql+psycopg://USERNAME:PASSWORD@127.0.0.1:5432/prelipath
JWT_SECRET_KEY=REPLACE_WITH_STRONG_RANDOM_SECRET
JWT_ISSUER=prelipath-api
JWT_AUDIENCE=prelipath-web
FRONTEND_URL=http://localhost:5173

EMAIL_PROVIDER=agentmail
AGENTMAIL_API_KEY=your_agentmail_api_key
AGENTMAIL_INBOX_ID=naim-programmer@agentmail.to
EMAIL_VERIFICATION_EXPIRE_HOURS=24
EMAIL_RESEND_COOLDOWN_SECONDS=60
PASSWORD_RESET_EXPIRE_MINUTES=30
```

- `AGENTMAIL_INBOX_ID` identifies the AgentMail sender inbox (`naim-programmer@agentmail.to`).
- `AGENTMAIL_API_KEY` must remain strictly in `backend/.env` and never be exposed to `frontend/`.

---

## 3. Running Migrations, Server & Manual Email Smoke Test

Apply Alembic migrations:
```fish
alembic upgrade head
```

Verify AgentMail inbox connectivity (read-only) and send one manual smoke-test email to an address you control:
```fish
python -m app.services.email.send_test_email --verify-only
python -m app.services.email.send_test_email --to your_email@example.com
```

Start the FastAPI development server:
```fish
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

---

## 4. Transactional Email Flows (AgentMail)

- **Registration verification (`POST /api/v1/auth/register`, `POST /api/v1/auth/resend-verification`):**
  Creates a temporary `pending_registrations` row (Argon2id password hash + SHA-256 verification token hash) and sends a verification email through AgentMail to the student's submitted address (`FRONTEND_URL/verify-email?token=...`). Only after `POST /api/v1/auth/verify-email` verifies the token does FastAPI create the `users` row and issue an authenticated session.
- **Password reset (`POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`):**
  Stores a single-use SHA-256 token hash in `password_reset_tokens` for active users, sends the reset link (`FRONTEND_URL/reset-password?token=...`) via AgentMail, returns a generic response regardless of account existence, and automatically logs the user in upon successful reset.

See [DATABASE.md](file:///home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/backend/DATABASE.md) and [EMAIL.md](file:///home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/backend/EMAIL.md) for detailed schema and email architecture docs.

---

## 5. Automated Testing

All automated tests mock AgentMail so no external emails are sent:
```fish
pytest -v
```
