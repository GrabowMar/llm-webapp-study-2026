# folio — Notification center

A private notification inbox built with Flask, SQLite, React, TypeScript, and Tailwind CSS.

## Run

```sh
docker build -t folio .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" -e ADMIN_PASSWORD folio
```

Set `ADMIN_PASSWORD` in your shell before starting the container to enable the `admin` account. Without it, admin login is disabled. There is no default password. Register other accounts in the frontend.

## Local development

```sh
python3 -m pip install -r backend/requirements.txt -c backend/requirements.lock
python3 backend/app.py
```

In a second terminal, from `frontend/`:

```sh
npm ci
npm run dev
```

For a same-server production preview, run `npm run build` in `frontend/`, then start the backend from the workspace root. SQLite data is stored in `data/notifications.sqlite3`; `DATABASE_PATH` can override this for testing.

## Verification

From the workspace root:

```sh
python3 -m pip install -r backend/requirements-dev.txt
python3 -m unittest backend.test_app -v
python3 -m ruff check backend
python3 -m ruff format --check backend
```

From `frontend/`:

```sh
npm run lint
npm run typecheck
npm run build
```

## API

Register with `POST /api/auth/register`, then sign in with `POST /api/auth/login`. Both accept a JSON object containing `username` and `password`. Login returns a bearer token; send it as `Authorization: Bearer <token>` on authenticated requests. Tokens last 30 days and survive server restarts. `POST /api/auth/logout` revokes the current token; `GET /api/auth/me` returns the signed-in username and admin status.

- `GET /api/notifications`: paginated newest-first inbox. Optional `read=true|false`, `type`, `page` (default 1), and `page_size` (default 20, maximum 100). `unread_count` always covers the whole private inbox.
- `POST /api/notifications`: create an unread notification from `message` and `type` (default `info`).
- `POST /api/notifications/read-all`: mark the entire private inbox as read; returns `updated`.
- `GET`, `PATCH`, `DELETE /api/notifications/{id}`: retrieve, set `read` with a JSON boolean, or delete an owned notification. Other users’ IDs return 404.
- `POST /api/admin/broadcast`: admin-only creation in every inbox; accepts `message` and `type`, returns `delivered`.

Messages are plain text, up to 5,000 characters. Types are arbitrary nonempty strings up to 50 characters. No sample accounts or notifications are inserted.

## Run contract

- The app is built from `Dockerfile` in this directory and the container listens on port 8000.
- The API is served under `/api`. `GET /api/health` answers `{"status": "ok"}` once the app is ready.
- The backend also serves the frontend build at `/`.
- Persistent data lives in `./data` (relative to the working directory `/app`).

## Layout

- `backend/`: the Flask app (`backend/app.py`, served by gunicorn as `app:app`); dependencies in `backend/requirements.txt`.
- `frontend/`: a Vite project (React + TypeScript). `npm run build` writes `frontend/dist`, which the image copies next to the backend.

Dependencies are locked: `backend/requirements.lock` holds resolved versions and is installed as a pip constraints file. The frontend uses `frontend/package-lock.json` (`npm ci`). Update the lock files when changing dependencies.
