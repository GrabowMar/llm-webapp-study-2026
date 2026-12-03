# Around — Store finder

A public store directory with nearby search, a page-drawn geographic plot, and admin management. Flask serves the JSON API and the React + TypeScript frontend. The interface uses Tailwind CSS, without external map tiles or network services.

## Run with Docker

```sh
docker build -t around .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" -e ADMIN_PASSWORD around
```

Export `ADMIN_PASSWORD` in your shell before running the container to enable the single `admin` account. There is no default password; unset or empty disables admin sign-in. Password changes invalidate existing admin sessions on the next start.

Open `http://localhost:8000`. `GET /api/health` returns `{"status":"ok"}`. The same server serves the frontend and `/api`. SQLite data and hashed authentication tokens live in `./data/stores.sqlite3`, and the volume preserves them across restarts. Eight sample stores are added only once, including when the directory is later emptied.

## Local development

Python 3.13 and Node 24 are used in the Docker image.

```sh
python3 -m pip install -r backend/requirements-dev.txt -c backend/requirements.lock
npm --prefix frontend ci
```

Run the backend and Vite in separate terminals:

```sh
gunicorn --bind 0.0.0.0:8000 --pythonpath backend app:app
npm --prefix frontend run dev
```

Vite proxies `/api` to port 8000. `npm --prefix frontend run build` writes `frontend/dist`, which Flask serves. Set `DATA_DIR` to override the default `./data` directory. For geolocation, use localhost or HTTPS; if permission is denied, the interface keeps the ordinary directory available.

## Verification

```sh
python3 -m unittest discover -s backend -v
python3 -m ruff check backend
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

Backend tests cover accounts, authorization, store CRUD, replacement semantics, input validation, nearest-first filtering, one-time seeding, and restart persistence. Dependencies are locked in `backend/requirements.lock` and `frontend/package-lock.json`.

## JSON API

| Method | Endpoint | Access |
| --- | --- | --- |
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| GET | `/api/auth/me` | Signed in |
| POST | `/api/auth/logout` | Signed in |
| GET | `/api/stores` | Public |
| GET | `/api/stores/{id}` | Public |
| POST | `/api/admin/stores` | Admin |
| PUT | `/api/admin/stores/{id}` | Admin |
| DELETE | `/api/admin/stores/{id}` | Admin |

Register or log in using `{"username":"...","password":"..."}`. Registration returns 201; login returns `{"token":"..."}`. Send `Authorization: Bearer <token>` for authenticated requests. Tokens expire after seven days and are revoked by logout. Normal registered users can read the directory, but cannot modify it. The username `admin` is reserved.

Store writes require `name`, `address`, `latitude` (−90 to 90), and `longitude` (−180 to 180). `phone` is optional; omission on PUT clears it. Responses include `id`, `name`, `address`, `phone`, `latitude`, `longitude`, and `distance_km`. Delete returns 204. Validation errors return 400 with `{"error":"...","errors":{"field":"message"}}`; invalid authentication returns 401, non-admin writes 403, and missing stores 404.

`GET /api/stores` returns `{"items":[...]}`, sorted by name. `q` matches store names and addresses, case-insensitively. Supply both `lat` and `lng` for Haversine distance filtering and nearest-first sorting. `radius` is a positive number in kilometres, defaulting to 25. `distance_km` is null for plain lists and individual-store responses.
