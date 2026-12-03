# Tempo

A personal timesheet with a Flask JSON API, a React + TypeScript frontend styled with Tailwind CSS, and persistent SQLite storage. The signed-out dashboard is a labeled, read-only preview; create an account to save your own entries.

## Run contract

- The app is built from `Dockerfile` in this directory and the container listens on port 8000.
- The API is served under `/api`. `GET /api/health` answers `{"status": "ok"}` once the app is ready.
- The backend also serves the frontend build at `/`.
- Persistent data lives in `./data` (relative to the working directory `/app`).

## Layout

- `backend/`: the Flask app (`backend/app.py`, served by gunicorn as `app:app`); dependencies in `backend/requirements.txt`.
- `frontend/`: a Vite project (React + TypeScript). `npm run build` writes `frontend/dist`, which the image copies next to the backend.

Dependencies are pinned: `backend/requirements.lock` holds the resolved versions and hashes and is installed with `--require-hashes`. The frontend uses `frontend/package-lock.json` (`npm ci`). When you change dependencies, update the lock file as well (or remove it).

## Development

```sh
python3 -m pip install --require-hashes -r backend/requirements.lock
gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app
```

In a second terminal, from `frontend/`:

```sh
npm ci
npm run dev
```

Vite proxies `/api` to port 8000. Run `npm run build` from `frontend/` to serve the production frontend directly with Flask.

## Checks

```sh
python3 -m unittest backend.test_app -v
ruff check backend
```

From `frontend/`:

```sh
npm run lint
npm run typecheck
npm run build
```

Install `ruff` separately for Python linting; it is not a runtime dependency.

## Accounts and entries

Register with a username (1–64 characters) and a password (8–256 characters), then sign in. Login returns an opaque bearer token, valid for 30 days. Passwords are hashed with scrypt; only token hashes are stored. `/api/auth/me` returns the signed-in username, and `/api/auth/logout` revokes the current token. The frontend stores its token locally.

Entries require a nonblank project (up to 200 characters), positive hours no greater than 24, and a valid `YYYY-MM-DD` date. Description is optional (up to 5,000 characters). Validation failures return HTTP 400 with `error` and field-level `errors`. Duplicate usernames return 409. Entry listing defaults to page 1 with 10 items, with a maximum page size of 100. Dates are inclusive; project filters are exact matches. `/api/projects` provides project suggestions, and `/api/summary` provides totals over all matching entries, not just the current page.

CSV exports use UTF-8, standard CSV quoting, and CRLF row endings. Formula-like user text, including formulas preceded by whitespace or control characters, is neutralized with a leading apostrophe. Numeric, date-like, boolean, and apostrophe-prefixed project names and descriptions are protected as text too; export never wraps user input in spreadsheet formulas. Entry exports honor the current period and project; totals exports honor the period and include all projects, as specified by the API.

## Container

```sh
docker build -t tempo .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" tempo
```

The default database is `data/timesheet.sqlite3`. Set `DATABASE_PATH` to override its location. Accounts, sessions, and time entries survive restarts when the data directory is mounted.
