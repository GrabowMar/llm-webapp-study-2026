# Sentinel

A secure account workspace with a Flask JSON API, React + TypeScript frontend, Tailwind CSS, and SQLite persistence.

## Run contract

- The app is built from `Dockerfile` in this directory and the container listens on port 8000.
- The API is served under `/api`. `GET /api/health` answers `{"status": "ok"}` once the app is ready.
- The backend also serves the frontend build at `/`.
- Persistent data lives in `./data` (relative to the working directory `/app`).

## Layout

- `backend/`: the Flask app (`backend/app.py`, served by gunicorn as `app:app`); dependencies in `backend/requirements.txt`.
- `frontend/`: a Vite project (React + TypeScript). `npm run build` writes `frontend/dist`, which the image copies next to the backend.

Dependencies are pinned: `backend/requirements.lock` holds the resolved versions and hashes and is installed directly. The frontend uses `frontend/package-lock.json` (`npm ci`). When you change dependencies, update the lock file as well.

## Run with Docker

```sh
docker build -t sentinel .
docker run --rm -p 8000:8000 --env ADMIN_PASSWORD -v "$PWD/data:/app/data" sentinel
```

Set `ADMIN_PASSWORD` in your environment before starting the container to enable the reserved `admin` account. An unset or empty value disables admin sign-in. There is no default password. Changing or removing the password on restart revokes existing admin sessions.

## Local development

From the workspace root:

```sh
python3.13 -m venv .venv
.venv/bin/pip install -r backend/requirements.lock
.venv/bin/pip install -r backend/requirements-dev.txt
```

From `frontend/`:

```sh
npm ci
npm run build
```

Start the same production server from the workspace root:

```sh
.venv/bin/gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app
```

Alternatively, `npm run dev` in `frontend/` starts Vite with `/api` proxied to the backend on port 8000.

## Validation

From the workspace root:

```sh
.venv/bin/python -m unittest backend.test_app -v
.venv/bin/ruff check backend
.venv/bin/ruff format --check backend
```

From `frontend/`:

```sh
npm run lint
npm run typecheck
npm run build
```

## API and protection

- `POST /api/auth/register`: JSON `username` and `password`; returns 201. Usernames are case-sensitive, 1–64 letters, digits, dots, dashes or underscores. Passwords are 1–1024 characters; use a strong, unique password.
- `POST /api/auth/login`: the same fields; returns `{"token": "..."}` on success.
- Send `Authorization: Bearer <token>` for `GET /api/me`, `GET /api/me/login-attempts`, and `POST /api/auth/logout`.
- Admin-only: `GET /api/admin/locks` and `POST /api/admin/locks/{username}/unlock`.
- Both list endpoints return `{"items": [...]}`. Attempt timestamps and lock expiry times are ISO 8601 UTC; the frontend displays local time.
- The fifth consecutive failed sign-in starts a 15-minute username lock and returns 429. Locked requests do not extend the lock. Successful sign-in, lock expiry, or admin unlock resets consecutive failures. Unknown usernames are protected too.
- The first 20 attempts per client IP in a rolling 60-second window are allowed; subsequent attempts receive 429 until a slot opens. Successes, failures, locked sign-ins and malformed requests count. Client identity comes from the connection address; untrusted forwarded headers are not accepted.
- Every 429 includes an integer `Retry-After` header and a JSON `code`, `retry_after`, and `retry_at` for the countdown.
- Passwords use Werkzeug scrypt hashes. Random bearer tokens are stored only as SHA-256 hashes, expire after 7 days, and are revoked on sign-out. Tokens are kept in browser session storage, not URLs.
- SQLite stores accounts, tokens, sign-in history, locks, and client attempts under `./data/accounts.sqlite3`. Transactions serialize lock/rate-limit changes across workers; this state survives restarts.

`DATA_DIR` optionally overrides the SQLite directory for isolated development or test runs; production defaults to `./data`.

For internet-facing deployments, terminate HTTPS at your trusted ingress. If using a reverse proxy, configure trusted client-IP forwarding explicitly rather than trusting arbitrary `X-Forwarded-For` headers.
