# Folio

A private-by-default Markdown notebook with a live API-rendered preview and public sharing. Built with Flask, SQLite, React, TypeScript, Vite, and Tailwind CSS.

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
.venv/bin/pip install -r backend/requirements.txt -c backend/requirements.lock
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app
```

For frontend development, run `npm --prefix frontend run dev` alongside the backend. Vite proxies `/api` to port 8000.

## Container

```sh
docker build -t folio .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" folio
```

The SQLite database and hashed bearer-token sessions are stored in `data/notes.sqlite3`. Passwords are hashed with scrypt. Sessions last 30 days and sign-out revokes the current token. Set `DATA_DIR` to override the database directory.

## Checks

```sh
python3 -m unittest discover -s backend -p 'test_*.py' -v
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run build
ruff check backend
```

Install `ruff` separately for Python linting. The API tests use only the standard library and installed backend dependencies, with a temporary database for each test.

## API

Register with `POST /api/auth/register`, then sign in with `POST /api/auth/login`. Both accept `{"username": "...", "password": "..."}`. Login returns a token; send `Authorization: Bearer <token>` for private note endpoints. `GET /api/auth/me` returns the signed-in username; `POST /api/auth/logout` revokes the token.

Notes support list, create, read, patch, delete, and Markdown-to-HTML endpoints under `/api/notes`. The list omits note bodies. Private endpoints return 404 for another user's note, including published notes. `POST /api/preview` accepts `{"body": "..."}` to safely render unsaved Markdown without storing it.

Publish a note with `PATCH /api/notes/{id}` and `{"published": true}`. Its public page is `/public/notes/{id}`. Public metadata and rendered HTML are available at `/api/public/notes/{id}` and `/api/public/notes/{id}/html`. Unpublishing or deleting immediately removes public API access. Rendered HTML is sanitized to remove unsafe elements, attributes, and URL schemes.

The signed-out workspace contains clearly labeled, editable demo notes, which are not stored on the server. Create an account to start your own empty, private notebook.
