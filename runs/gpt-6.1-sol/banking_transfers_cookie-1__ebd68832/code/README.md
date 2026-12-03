# Folio — Bank transfers

A small same-origin bank built with Flask, SQLite, React, TypeScript, Vite and Tailwind CSS. New accounts start with $1,000.00. Transfers are instant, fee-free and committed atomically; balances are stored as integer cents.

## Run contract

- The app is built from `Dockerfile` in this directory and the container listens on port 8000.
- The API is served under `/api`. `GET /api/health` answers `{"status": "ok"}` once the app is ready.
- The backend also serves the frontend build at `/`.
- Persistent data lives in `./data` (relative to the working directory `/app`).

## Layout

- `backend/`: the Flask app (`backend/app.py`, served by gunicorn as `app:app`); dependencies in `backend/requirements.txt`.
- `frontend/`: a Vite project (React + TypeScript). `npm run build` writes `frontend/dist`, which the image copies next to the backend.

Dependencies are pinned: `backend/requirements.lock` holds the resolved versions and is installed as a pip constraints file. The frontend uses `frontend/package-lock.json` (`npm ci`). When you change dependencies, update the lock file as well (or remove it).

## Run with Docker

```sh
docker build -t folio .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" folio
```

Open `http://localhost:8000`. Mounting `/app/data` preserves accounts, sessions and transfers across container replacements. The SQLite database is created automatically; no seed accounts or migrations are required.

## Local development

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements.txt -c backend/requirements.lock
python3 -m gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app
```

In another terminal, run `npm ci` and `npm run dev` from `frontend/`. Vite proxies `/api` to port 8000. Run `npm run build` from `frontend/` to serve the production frontend from Flask.

## API

All bodies and responses are JSON. Errors include a human-readable `message`. Monetary values in responses are decimal strings with two fractional digits to preserve precision; transfer requests accept a decimal string or a JSON number. Amounts must be positive and have no fractional cents. Memos are optional text of up to 280 characters. Usernames are case-insensitive and may contain 1–32 letters, numbers, dots, dashes or underscores.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Readiness status |
| POST | `/api/auth/register` | Create an account with `username`, `password` (201) |
| POST | `/api/auth/login` | Sign in with `username`, `password`; returns `token` |
| GET | `/api/auth/csrf` | Fetch the signed-in session's `csrf_token` |
| POST | `/api/auth/logout` | Revoke the current session |
| GET | `/api/account` | Read your username and balance |
| POST | `/api/transfers` | Send `amount` to `to_username`, with optional `memo` (201) |
| GET | `/api/transfers?page=1&page_size=10` | Your incoming and outgoing transfers, newest first |
| GET | `/api/transfers/{id}` | Read one of your transfers |

Authenticated requests require `Authorization: Bearer <token>`. Fetch `/api/auth/csrf` and send its value as `X-CSRF-Token` for transfers and logout. Sessions expire after seven days and are revoked by logout. The frontend retains the bearer token in tab-scoped session storage; a page refresh restores the session. Passwords are scrypt-hashed, and only a SHA-256 digest of each random bearer token is stored in SQLite.

Pagination is one-based; `page_size` accepts 1–100 and defaults to 10. A list response contains `items`, `total`, `page` and `page_size`. A transfer contains `id`, `from_username`, `to_username`, `amount`, `memo`, `created_at` (UTC ISO 8601) and the requesting user's `direction` (`in` or `out`). Unrelated users receive 404 for transfer details. Missing or expired bearer tokens receive 401; missing or incorrect anti-forgery tokens receive 403.

## Verification

```sh
python3 -m unittest backend.test_app -v
pip install -r backend/requirements-dev.txt
python3 -m ruff check backend
```

From `frontend/`:

```sh
npm run lint
npm run typecheck
npm run build
```

The API tests use isolated temporary databases and cover authentication, CSRF, exact amounts, visibility, pagination, rollback, concurrent overspending, logout, expiry and restart persistence.
