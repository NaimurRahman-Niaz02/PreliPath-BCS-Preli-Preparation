# PreliPath — BCS Preliminary Preparation Platform

## 1. Project Overview

**PreliPath** (`বিসিএস প্রস্তুতির সঠিক পথ`) is a Bangladesh Civil Service (BCS) Preliminary examination preparation platform.

This repository contains the clean full-stack foundation connecting a React + Vite frontend with a FastAPI backend over HTTP, verified via automated tests and live health-check integration.

---

## 2. Technology Stack

### Frontend
- **React** (`react`, `react-dom`)
- **Vite** (`vite`, `@vitejs/plugin-react`)
- **JavaScript** (ES modules, JSX)
- **Tailwind CSS v4** (`tailwindcss`, `@tailwindcss/vite`)
- **React Router** (`react-router-dom`)
- **Lucide React** (`lucide-react`)
- **Hind Siliguri** (`@fontsource/hind-siliguri`)

### Backend
- **Python 3**
- **FastAPI** (`fastapi[standard]`)
- **Uvicorn** (bundled via `fastapi[standard]`)
- **python-dotenv**
- **Pytest** & **HTTPX** (testing)

---

## 3. Repository Structure

```text
PreliPath-BCS-Preli-Preparation/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   │   └── prelipath-logo.png
│   │   ├── components/
│   │   │   ├── common/
│   │   │   │   └── BackendStatusIndicator.jsx
│   │   │   └── layout/
│   │   ├── pages/
│   │   │   └── SetupStatusPage.jsx
│   │   ├── layouts/
│   │   ├── hooks/
│   │   ├── services/
│   │   │   └── api/
│   │   │       ├── apiClient.js
│   │   │       └── healthService.js
│   │   ├── routes/
│   │   ├── styles/
│   │   │   └── index.css
│   │   ├── utils/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── .gitignore
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── backend/
│   ├── .venv/                  # Local virtual environment (gitignored)
│   ├── app/
│   │   ├── api/
│   │   │   ├── routes/
│   │   │   │   ├── __init__.py
│   │   │   │   └── health.py
│   │   │   ├── __init__.py
│   │   │   └── router.py
│   │   ├── core/
│   │   │   ├── __init__.py
│   │   │   └── config.py
│   │   ├── models/
│   │   │   └── __init__.py
│   │   ├── schemas/
│   │   │   └── __init__.py
│   │   ├── services/
│   │   │   └── __init__.py
│   │   ├── __init__.py
│   │   └── main.py
│   ├── tests/
│   │   ├── __init__.py
│   │   └── test_health.py
│   ├── .env.example
│   └── requirements.txt
├── .editorconfig
├── .gitignore
└── README.md
```

---

## 4. Prerequisites (Linux)

- **Git**
- **Node.js** and **npm**
- **Python 3** (with `venv` support)

---

## 5. Frontend Installation

```bash
cd frontend
npm install
```

---

## 6. Backend Installation

Create the virtual environment inside `backend/.venv/`, activate it, and install Python dependencies:

```bash
cd backend
python3 -m venv .venv
```

After activating the virtual environment (see Section 7), install dependencies:

```bash
pip install -r requirements.txt
```

---

## 7. Virtual Environment Activation (Linux)

From inside the `backend/` directory:

**Fish shell:**
```fish
source .venv/bin/activate.fish
```

**Bash / Zsh:**
```bash
source .venv/bin/activate
```

---

## 8. How to Start the Backend

With `backend/.venv` activated inside `backend/`:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

---

## 9. How to Start the Frontend

From inside `frontend/`:

```bash
npm run dev -- --host 127.0.0.1
```

To create a production build:

```bash
npm run build
```

---

## 10. Development URLs

| Service | URL |
| --- | --- |
| Frontend (Vite) | `http://127.0.0.1:5173` |
| Backend API Root | `http://127.0.0.1:8000/` |
| Backend API Base (`/api/v1`) | `http://127.0.0.1:8000/api/v1` |
| FastAPI Swagger Docs | `http://127.0.0.1:8000/docs` |
| FastAPI ReDoc | `http://127.0.0.1:8000/redoc` |

---

## 11. Health-Check Endpoint

- **Method & Path:** `GET /api/v1/health`
- **Full Local URL:** `http://127.0.0.1:8000/api/v1/health`
- **Expected Response (`200 OK`):**

```json
{
  "status": "ok",
  "service": "prelipath-backend",
  "message": "PreliPath backend is running"
}
```

---

## 12. How Frontend Communicates with Backend

1. `frontend/src/services/api/apiClient.js` reads `VITE_API_BASE_URL` (falling back to `http://127.0.0.1:8000/api/v1`) and wraps `fetch` with consistent handling for network errors, non-2xx HTTP statuses, and invalid JSON payloads.
2. `frontend/src/services/api/healthService.js` exposes `checkBackendHealth()`, which calls `GET /health` against the configured API base URL.
3. `frontend/src/components/common/BackendStatusIndicator.jsx` renders live connection states in Bangla:
   - Checking: `সংযোগ পরীক্ষা করা হচ্ছে...`
   - Connected: `ব্যাকএন্ড সংযুক্ত`
   - Disconnected: `ব্যাকএন্ডের সাথে সংযোগ করা যাচ্ছে না।`
4. `backend/app/main.py` configures FastAPI `CORSMiddleware` using `CORS_ORIGINS` from `backend/app/core/config.py`, allowing `http://127.0.0.1:5173` and `http://localhost:5173` during local development.

---

## 13. Environment Variable Setup

### Frontend (`frontend/.env`)
Copy the example file if you want to customize the API base URL locally:

```bash
cp frontend/.env.example frontend/.env
```

Default value in `frontend/.env.example`:
```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

### Backend (`backend/.env`)
Copy the example file to configure local backend environment variables:

```bash
cp backend/.env.example backend/.env
```

Default values in `backend/.env.example`:
```env
APP_NAME="PreliPath API"
APP_ENV=development
APP_DEBUG=true
API_V1_PREFIX=/api/v1
CORS_ORIGINS=http://127.0.0.1:5173,http://localhost:5173
```

---

## 14. Testing Instructions

### Backend Automated Tests
From inside `backend/` with `.venv` activated:

```bash
pytest -q
```

### Manual Endpoint Check
With the backend running:

```bash
curl -s http://127.0.0.1:8000/api/v1/health
```
