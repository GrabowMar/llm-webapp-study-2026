# Verification

- Backend tests: `python3 -m unittest discover -s backend -v`
- Backend lint: `python3 -m ruff check backend`
- Frontend lint: `npm --prefix frontend run lint`
- Frontend typecheck: `npm --prefix frontend run typecheck`
- Production build: `npm --prefix frontend run build`

# Conventions

- Use Flask and SQLite in `backend/`; use React, TypeScript, Vite, and Tailwind utilities in `frontend/`.
- Do not add hand-written CSS outside Tailwind's entry file.
- Keep dependency lock files in sync.
- Never add a default admin password or commit persistent data.
