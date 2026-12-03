# Sonora

A shared audio library built with Flask, SQLite, React, TypeScript, and Tailwind CSS. Audio plays directly in the browser from the original URL; the backend never retrieves or stores audio files.

## Run contract

- The app is built from `Dockerfile` in this directory and the container listens on port 8000.
- The API is served under `/api`. `GET /api/health` answers `{"status": "ok"}` once the app is ready.
- The backend also serves the frontend build at `/`.
- Persistent data lives in `./data` (relative to the working directory `/app`).

## Layout

- `backend/`: the Flask app (`backend/app.py`, served by gunicorn as `app:app`); dependencies in `backend/requirements.txt`.
- `frontend/`: a Vite project (React + TypeScript). `npm run build` writes `frontend/dist`, which the image copies next to the backend.

Dependencies are pinned: `backend/requirements.lock` holds the resolved versions and is installed as a pip constraints file. The frontend uses `frontend/package-lock.json` (`npm ci`). When you change dependencies, update the lock file as well (or remove it).

## Run

```sh
docker build -t sonora .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" sonora
```

For local development, install backend dependencies with `python3 -m pip install -r backend/requirements.txt -c backend/requirements.lock`, run `npm ci` and `npm run build` in `frontend/`, then start `python3 -m gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app` from the project root. Alternatively, `npm run dev` in `frontend/` proxies API requests to port 8000.

## API

- `POST /api/auth/register`: `{ "username": "listener", "password": "your-password" }`, returns the account with status 201.
- `POST /api/auth/login`: the same credentials, returns `{ "token": "…", "username": "listener" }`. Send `Authorization: Bearer <token>` on authenticated requests. Tokens expire after 30 days and survive server restarts.
- `GET /api/auth/me`: returns the signed-in account. `POST /api/auth/logout` revokes the current token.
- `GET /api/tracks?q=&page=1&page_size=10`: newest-first paged tracks. Optional `mine=true` requires authentication; `sort=popular` sorts by play count. Page sizes are 1–100.
- `POST /api/tracks`: authenticated; `{ "title": "Morning Light", "artist": "An Artist", "url": "https://example.com/audio.mp3", "duration": 215 }`. Duration is optional and measured in seconds.
- `GET /api/tracks/{id}`: one track. `DELETE /api/tracks/{id}`: owner only, returns 204.
- `POST /api/tracks/{id}/plays`: public; atomically increments play count and returns the track.
- `GET /api/stats`: public library totals. `GET /api/health`: `{ "status": "ok" }`.

Usernames use 3–32 letters, numbers, underscores, or hyphens and are case-insensitively unique. Passwords use 8–128 characters and are stored as salted scrypt hashes. Tokens are stored only as SHA-256 hashes in SQLite. Track title and artist are required, up to 200 characters each. Audio URLs must be absolute HTTP(S) addresses, up to 2048 characters. Errors return JSON with `error` and, for field validation, `errors`.

The library starts empty. Register to share your first track. Links must point to publicly playable audio, not a streaming service's web page; source availability, supported codecs, and browser mixed-content restrictions can affect playback. The player queue uses the currently displayed page and keeps playing while you search or browse.

## Checks

```sh
python3 -m unittest backend.test_app -v
```

In `frontend/`:

```sh
npm run lint
npm run typecheck
npm run build
```

Browser checks: install Chromium with `npx playwright install chromium`, then run `npm run test:e2e` in `frontend/`. Tests launch an isolated backend on port 8001 using a separate `data/browser-tests-*.sqlite3` database; playback uses an intercepted in-memory WAV fixture, never a backend audio file. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use an existing Chromium installation. For Python linting, install `backend/requirements-dev.txt` and run `python3 -m ruff check backend`.
