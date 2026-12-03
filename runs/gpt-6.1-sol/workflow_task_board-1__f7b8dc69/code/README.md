# Folio

A shared kanban workspace built with Flask, SQLite, React, TypeScript, and Tailwind CSS. New workspaces start with an empty board.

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
python3 -m pip install -r backend/requirements.txt -c backend/requirements.lock
python3 -m flask --app backend.app run --port 8000
```

In a second terminal, run `npm ci` and `npm run dev` from `frontend/`. Vite proxies `/api` to Flask. For the single-server production setup, run `npm run build` in `frontend/`, then run `gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app` from the workspace root.

## Docker

```sh
docker build -t folio .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" folio
```

## Verification

- Backend tests: `python3 -m unittest discover -s backend -v`
- Backend lint: `python3 -m ruff check backend` (install `ruff` separately)
- Frontend lint: `npm run lint` in `frontend/`
- Frontend types: `npm run typecheck` in `frontend/`
- Production frontend: `npm run build` in `frontend/`

## API details

Registration requires a unique, case-insensitive username of 3–32 letters, numbers, dots, underscores, or hyphens and a password of 8–128 characters. Sign-in returns an opaque bearer token valid for 30 days. Passwords are hashed; only a hash of each token is stored. Sessions and tasks survive server restarts. `GET /api/auth/me` returns the signed-in username; `POST /api/auth/logout` revokes the current token.

Tasks require a nonblank title of at most 200 characters. Descriptions are optional text up to 5,000 characters. Status defaults to `todo`; priority is `low`, `medium` (default), or `high`. New tasks append to their column. Patches accept only the given editable fields. Moving without a position appends to the destination; an explicit position must be within the destination column’s valid range after insertion. Reordering and deletion update positions atomically.

List filters may combine `status` and `priority`. `total` and all three `counts` reflect the filtered results. Validation errors use `{"error": "message", "errors": {"field": "message"}}`. All task writes require `Authorization: Bearer <token>` and every signed-in user can change every task. Public boards refresh every 15 seconds and on window focus. `KANBAN_DATABASE` may override the default `./data/board.sqlite3` path.
