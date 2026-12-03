# App

## Run contract

- The app is built from `Dockerfile` in this directory and the container listens on port 8000.
- The API is served under `/api`. `GET /api/health` answers `{"status": "ok"}` once the app is ready.
- The backend also serves the frontend build at `/`.
- Persistent data lives in `./data` (relative to the working directory `/app`).

## Layout

- `backend/`: the Flask app (`backend/app.py`, served by gunicorn as `app:app`); dependencies in `backend/requirements.txt`.
- `frontend/`: a Vite project (React + TypeScript). `npm run build` writes `frontend/dist`, which the image copies next to the backend.

Dependencies are pinned: `backend/requirements.lock` holds the resolved versions and package hashes. The frontend uses `frontend/package-lock.json` (`npm ci`). When you change dependencies, update the lock file as well.

## Table reservations

Sage & Salt is a React/TypeScript frontend styled with Tailwind CSS, backed by a Flask JSON API and SQLite. Each date/time slot holds at most 20 guests. SQLite write transactions serialize capacity checks with reservation changes, including concurrent requests. Data and hashed bearer sessions are stored in `data/reservations.sqlite3`.

### Production

```sh
docker build -t sage-and-salt .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" -e ADMIN_PASSWORD sage-and-salt
```

Set `ADMIN_PASSWORD` in the host environment to enable the reserved `admin` account. If it is unset or empty, admin sign-in is disabled. Changing or disabling this password revokes existing admin sessions. There is no default admin password. Ordinary users register in the app; passwords are hashed, and bearer sessions expire after 30 days and survive restarts. Signing out revokes the current token.

### Local development

From the workspace root:

```sh
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.lock
backend/.venv/bin/gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app
```

From `frontend/`, run `npm ci` and `npm run dev`. Vite proxies `/api` to port 8000. Run `npm run build` to build the frontend for Flask to serve directly.

### Verification

Backend tests from the workspace root:

```sh
backend/.venv/bin/python -m unittest discover -s backend -p 'test_*.py' -v
backend/.venv/bin/pip install ruff
backend/.venv/bin/ruff check backend
```

Frontend checks from `frontend/`:

```sh
npm run lint
npm run typecheck
npm run build
```

### API details

Send JSON bodies and `Authorization: Bearer <token>` on authenticated routes. Login returns a token; registration returns 201. `GET /api/auth/me` returns the current username and admin flag; `POST /api/auth/logout` revokes the token.

Reservation dates use `YYYY-MM-DD`, times use 24-hour `HH:MM`, and `party_size` is an integer from 1 to 20. All fields except `notes` are required for both creation and replacement; omitted notes become an empty string. Creation returns 201, replacement returns 200, and cancellation returns 204. Slot capacity conflicts return 409 without changing any data. Unauthenticated requests return 401; another user's reservation returns 404, even to the admin on ordinary reservation routes. Non-admin access to the admin list returns 403. Errors are JSON objects with a readable `message`.

`GET /api/availability` requires `date` and returns only booked slots. The frontend also displays suggested dinner times with 20 seats for unbooked slots and supports any valid custom time. The own-reservation and admin lists accept an optional `date`. Admin pagination defaults to `page=1&page_size=20`, with a maximum page size of 100; the frontend loads every page for the selected day to show all reservations and an accurate guest total.
