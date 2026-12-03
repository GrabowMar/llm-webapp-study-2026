# Folio — Subscription billing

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
pip install -r backend/requirements.txt -c backend/requirements.lock
npm ci --prefix frontend
python3 -m flask --app backend.app run --port 8000
npm run dev --prefix frontend
```

Flask serves the production frontend after `npm run build --prefix frontend`. Vite proxies `/api` to Flask during development. The database is created automatically at `data/billing.sqlite3`; `DATABASE_PATH` can override its location. Mount `/app/data` as a persistent volume when running the image.

## Verification

```sh
python3 -m unittest backend.test_app -v
ruff check backend
npm run lint --prefix frontend
npm run typecheck --prefix frontend
npm run build --prefix frontend
```

Install `ruff` separately for development. API tests use isolated temporary databases and cover authentication, shared access, restart persistence, pagination, validation, MRR, and collection outcomes.

## Billing behavior

- Create subscriptions with `customer_name`, `plan`, `monthly_amount`, and `renewal_date` (`YYYY-MM-DD`). `status` defaults to `active`; valid statuses are `active`, `past_due`, `trial`, and `cancelled`.
- Issue invoices with `amount_due` and `due_date`. Invoices start `open` with `paid_at: null`.
- Failed collection runs leave all open invoices open, increase `failed_payment_count` once per run, and make the subscription past due. Successful runs mark all open invoices paid with a UTC timestamp, reset the failed count, and make the subscription active. Cancelled subscriptions remain cancelled in either case.
- Runs without open invoices return 409 without changing anything. Runs are recorded atomically in `collection_runs`. These endpoints record external payment outcomes; they do not charge a payment method.
- Money is stored as integer cents, rounded half-up on input, and returned as JSON numbers. MRR includes only active and past-due monthly amounts; invoices do not change it.
- Paging defaults to 10 items and supports up to 100 per page. `q` performs a literal case-insensitive customer-name search; `status` and `plan` match exactly. Results are newest first.
- Passwords are hashed. Random bearer tokens expire after 30 days; only token hashes are stored in SQLite, so sessions survive a restart. `/api/auth/me` restores the signed-in username and `/api/auth/logout` revokes the current token. `/api/plans` provides the signed-in plan filter options.
- Registration joins the shared workspace. Every account can manage every subscription. Only health and aggregate statistics are public.
