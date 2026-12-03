# Signal — Incident Center

A shared incident workspace with a Flask JSON API, React frontend, and persistent SQLite storage. The public overview and status page expose aggregate figures only; incident endpoints require a bearer token.

## Run contract

- The app is built from `Dockerfile` in this directory and the container listens on port 8000.
- The API is served under `/api`. `GET /api/health` answers `{"status": "ok"}` once the app is ready.
- The backend also serves the frontend build at `/`.
- Persistent data lives in `./data` (relative to the working directory `/app`).

## Layout

- `backend/`: the Flask app (`backend/app.py`, served by gunicorn as `app:app`); dependencies in `backend/requirements.txt`.
- `frontend/`: a Vite project (React + TypeScript). `npm run build` writes `frontend/dist`, which the image copies next to the backend.

Dependencies are pinned: `backend/requirements.lock` holds the resolved versions and is installed as a pip constraints file. The frontend uses `frontend/package-lock.json` (`npm ci`). When you change dependencies, update the lock file as well (or remove it).

## Local development

```sh
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt -c backend/requirements.lock
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python backend/app.py
```

For frontend development, run `npm --prefix frontend run dev` in a second terminal; Vite proxies `/api` to port 8000.

## Verification

```sh
.venv/bin/python -m unittest discover -s backend -v
.venv/bin/ruff check backend
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

## Container

```sh
docker build -t signal .
docker run --rm -p 8000:8000 -v signal-data:/app/data signal
```

The database defaults to `./data/incidents.sqlite3`. Set `DATABASE_PATH` to override it. Accounts, hashed bearer sessions, incidents, and timeline events survive restarts. Sessions expire after 30 days; sign-out revokes the token.

## API conventions

- Register with a unique username (1–64 characters) and password (8–128 characters), then log in to obtain a token. Send `Authorization: Bearer <token>` for all incident requests.
- Incidents require `title`, `service`, and `severity`. `commander` and `impact_summary` are optional. Editable statuses are `investigating`, `identified`, `monitoring`, and `resolved`.
- Validation errors use `{"error": "...", "errors": {"field": "message"}}` with HTTP 400. Duplicate usernames return 409; unauthenticated requests return 401; missing incidents return 404.
- Lists default to page 1 and page size 20 (maximum 100). Search covers title, service, commander, and impact summary. `open=true` selects unresolved incidents; `open=false` selects resolved incidents; omit it for all incidents.
- Timeline posts accept `message` and an optional `type` (defaults to `note`). Timeline posts never change status, regardless of their type. Actual status changes append a `status_change` event automatically.
- Resolution targets follow the current severity and original opening time. Reopening clears `resolved_at`, increments `reopen_count`, and does not reset `opened_at`. Changing severity recalculates the target. Resolved-in-30-days counts currently resolved incidents.
- `GET /api/auth/me` restores the signed-in identity; `POST /api/auth/logout` revokes the current session.
