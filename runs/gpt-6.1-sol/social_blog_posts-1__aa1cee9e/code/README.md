# Commonplace

A multi-author journal built with Flask, SQLite, React, TypeScript, Vite, and Tailwind CSS. The database starts empty; create an account and publish the first story.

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
docker build -t commonplace .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" -e ADMIN_PASSWORD commonplace
```

Set `ADMIN_PASSWORD` in your shell before starting the container to enable the reserved `admin` account. There is no default password. Unsetting it disables admin login and revokes existing admin sessions; changing it also revokes admin sessions. Regular accounts and sessions survive restarts.

## Local development

```sh
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt -c backend/requirements.lock
.venv/bin/gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app
```

In a second terminal, run `npm ci` and `npm run dev` from `frontend/`. Vite proxies `/api` to port 8000. Run `npm run build` from `frontend/` to let Flask serve the production frontend.

## Verification

```sh
.venv/bin/python -m unittest backend.test_app -v
```

From `frontend/`:

```sh
npm run lint
npm run typecheck
npm run build
```

## API details

- Register with `POST /api/auth/register`; sign in with `POST /api/auth/login`. Send the returned token as `Authorization: Bearer <token>`. Tokens expire after 30 days and are stored hashed in SQLite. `GET /api/auth/me` returns the current account; `POST /api/auth/logout` revokes its token.
- Post bodies contain `title`, `content`, and an optional `tags` array. Titles have 1–200 characters, content has 1–100,000 characters, and posts accept at most 20 tags with 1–40 characters each. Tags are trimmed, lowercased, and deduplicated. PUT is a full replacement and clears omitted tags.
- Validation errors return `{"error": "message", "errors": {"field": "message"}}` with status 400. Duplicate or reserved usernames return 409. Usernames are case-insensitive and use 1–40 letters, numbers, dots, underscores, or hyphens. Passwords accept 1–256 characters; choose a strong password.
- `GET /api/posts` supports `q` (case-insensitive title/content search), `tag`, `author`, `page` (default 1), and `page_size` (default 9, maximum 100). It excludes taken-down posts even for the admin.
- `GET /api/filters` provides published tags and authors. Admin-only `GET /api/admin/posts` lists taken-down posts with the same filters and paging. Admin post responses additionally include `taken_down`.
- Authors can edit and delete only their own visible posts. The admin can take down or restore any post with `POST /api/admin/posts/{id}/toggle`, but cannot edit or delete another author's post.
