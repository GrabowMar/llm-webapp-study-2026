import hashlib
import os
import secrets
import sqlite3
from contextlib import closing
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from functools import wraps
from pathlib import Path

from flask import Flask, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
STATUSES = ("active", "past_due", "trial", "cancelled")
SUBSCRIPTION_FIELDS = {"customer_name", "plan", "monthly_amount", "renewal_date", "status"}


def now():
    return datetime.now(UTC).isoformat()


def database():
    if "db" not in g:
        g.db = sqlite3.connect(g.database_path, timeout=30)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def fail(message, status=400):
    error = HTTPException(description=message)
    error.code = status
    raise error


def body(allowed):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        fail("A JSON object is required.")
    if set(payload) - allowed:
        fail("Unknown fields: " + ", ".join(sorted(set(payload) - allowed)))
    return payload


def text(value, field, maximum=200):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > maximum:
        fail(f"{field} must be between 1 and {maximum} characters.")
    return value.strip()


def money(value, field):
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        fail(f"{field} must be a non-negative money amount.")
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or amount < 0 or amount > Decimal("999999999.99"):
            fail(f"{field} must be between 0 and 999999999.99.")
        return int(amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) * 100)
    except (InvalidOperation, ValueError):
        fail(f"{field} must be a valid money amount.")


def calendar_date(value, field):
    try:
        if not isinstance(value, str) or date.fromisoformat(value).isoformat() != value:
            raise ValueError
    except ValueError:
        fail(f"{field} must be a valid date in YYYY-MM-DD format.")
    return value


def subscription_json(row):
    result = dict(row)
    result["monthly_amount"] = result.pop("monthly_cents") / 100
    return result


def invoice_json(row):
    result = dict(row)
    result["amount_due"] = result.pop("amount_cents") / 100
    return result


def get_subscription(subscription_id):
    row = database().execute("SELECT * FROM subscriptions WHERE id = ?", (subscription_id,)).fetchone()
    if row is None:
        fail("Subscription not found.", 404)
    return row


def signed_in(function):
    @wraps(function)
    def wrapped(*args, **kwargs):
        scheme, _, token = request.headers.get("Authorization", "").partition(" ")
        if scheme.lower() != "bearer" or not token or len(token) > 200:
            fail("Sign in to access your team workspace.", 401)
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        user = database().execute(
            "SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id "
            "WHERE token_hash = ? AND expires_at > ?",
            (token_hash, now()),
        ).fetchone()
        if user is None:
            fail("Your session has expired. Please sign in again.", 401)
        g.user = dict(user)
        g.token_hash = token_hash
        return function(*args, **kwargs)

    return wrapped


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(DATABASE=os.environ.get("DATABASE_PATH", str(Path("data") / "billing.sqlite3")), MAX_CONTENT_LENGTH=65536)
    if config:
        app.config.update(config)
    db_path = Path(app.config["DATABASE"])
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(db_path, timeout=30)) as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id),
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS subscriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_name TEXT NOT NULL,
                plan TEXT NOT NULL,
                monthly_cents INTEGER NOT NULL CHECK (monthly_cents >= 0),
                renewal_date TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('active', 'past_due', 'trial', 'cancelled')),
                failed_payment_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS invoices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
                amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
                due_date TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid')),
                paid_at TEXT
            );
            CREATE TABLE IF NOT EXISTS collection_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
                user_id INTEGER NOT NULL REFERENCES users(id),
                outcome TEXT NOT NULL CHECK (outcome IN ('failed', 'succeeded')),
                invoice_count INTEGER NOT NULL,
                amount_cents INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS subscription_filters ON subscriptions(status, plan);
            CREATE INDEX IF NOT EXISTS subscription_invoices ON invoices(subscription_id, id DESC);
        """)

    @app.before_request
    def prepare_request():
        g.database_path = app.config["DATABASE"]

    @app.teardown_appcontext
    def close_database(_exception):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.errorhandler(HTTPException)
    def http_error(error):
        return {"error": error.description}, error.code or 500

    @app.after_request
    def response_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health():
        database().execute("SELECT 1")
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        payload = body({"username", "password"})
        username = text(payload.get("username"), "username", 80)
        password = payload.get("password")
        if not isinstance(password, str) or not 1 <= len(password) <= 256:
            fail("password must be between 1 and 256 characters.")
        db = database()
        try:
            with db:
                cursor = db.execute(
                    "INSERT INTO users(username, password_hash, created_at) VALUES (?, ?, ?)",
                    (username, generate_password_hash(password), now()),
                )
        except sqlite3.IntegrityError:
            fail("That username is already taken.", 409)
        return {"id": cursor.lastrowid, "username": username}, 201

    @app.post("/api/auth/login")
    def login():
        payload = body({"username", "password"})
        username = text(payload.get("username"), "username", 80)
        password = payload.get("password")
        if not isinstance(password, str) or not 1 <= len(password) <= 256:
            fail("Invalid username or password.", 401)
        db = database()
        user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        if user is None or not check_password_hash(user["password_hash"], password):
            fail("Invalid username or password.", 401)
        token = secrets.token_urlsafe(48)
        with db:
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now(),))
            db.execute(
                "INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (hashlib.sha256(token.encode()).hexdigest(), user["id"], (datetime.now(UTC) + timedelta(days=30)).isoformat()),
            )
        return {"token": token}

    @app.get("/api/auth/me")
    @signed_in
    def current_user():
        return g.user

    @app.post("/api/auth/logout")
    @signed_in
    def logout():
        db = database()
        with db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (g.token_hash,))
        return {"status": "ok"}

    def subscription_values(payload, partial=False):
        values = {}
        for field in SUBSCRIPTION_FIELDS:
            if partial and field not in payload:
                continue
            value = payload.get(field, "active" if field == "status" else None)
            if field in ("customer_name", "plan"):
                values[field] = text(value, field, 200 if field == "customer_name" else 80)
            elif field == "monthly_amount":
                values["monthly_cents"] = money(value, field)
            elif field == "renewal_date":
                values[field] = calendar_date(value, field)
            elif not isinstance(value, str) or value not in STATUSES:
                fail("status must be active, past_due, trial, or cancelled.")
            else:
                values[field] = value
        return values

    @app.post("/api/subscriptions")
    @signed_in
    def create_subscription():
        values = subscription_values(body(SUBSCRIPTION_FIELDS))
        values["created_at"] = now()
        db = database()
        with db:
            cursor = db.execute(
                f"INSERT INTO subscriptions ({', '.join(values)}) VALUES ({', '.join('?' for _ in values)})",
                tuple(values.values()),
            )
        return subscription_json(get_subscription(cursor.lastrowid)), 201

    @app.get("/api/subscriptions")
    @signed_in
    def list_subscriptions():
        def page_number(field, default, maximum=None):
            try:
                number = int(request.args.get(field, default))
                if number < 1 or (maximum and number > maximum):
                    raise ValueError
                return number
            except (ValueError, TypeError):
                fail(f"{field} must be a positive integer" + (f" no greater than {maximum}." if maximum else "."))

        page = page_number("page", 1)
        page_size = page_number("page_size", 10, 100)
        if page > 1000000000:
            fail("page is too large.")
        clauses, parameters = [], []
        search = request.args.get("q", "").strip()
        if search:
            clauses.append("customer_name LIKE ? ESCAPE '\\'")
            parameters.append("%" + search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%")
        status = request.args.get("status", "")
        if status:
            if status not in STATUSES:
                fail("Unknown subscription status.")
            clauses.append("status = ?")
            parameters.append(status)
        plan = request.args.get("plan", "").strip()
        if plan:
            clauses.append("plan = ?")
            parameters.append(plan)
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        db = database()
        total = db.execute("SELECT COUNT(*) FROM subscriptions" + where, parameters).fetchone()[0]
        rows = db.execute(
            "SELECT * FROM subscriptions" + where + " ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
            (*parameters, page_size, (page - 1) * page_size),
        ).fetchall()
        return {"items": [subscription_json(row) for row in rows], "total": total, "page": page, "page_size": page_size}

    @app.get("/api/plans")
    @signed_in
    def plans():
        return {"items": [row[0] for row in database().execute("SELECT DISTINCT plan FROM subscriptions ORDER BY plan COLLATE NOCASE")]}

    @app.get("/api/subscriptions/<int:subscription_id>")
    @signed_in
    def subscription(subscription_id):
        return subscription_json(get_subscription(subscription_id))

    @app.patch("/api/subscriptions/<int:subscription_id>")
    @signed_in
    def edit_subscription(subscription_id):
        get_subscription(subscription_id)
        values = subscription_values(body(SUBSCRIPTION_FIELDS), partial=True)
        if values:
            db = database()
            with db:
                db.execute(
                    f"UPDATE subscriptions SET {', '.join(field + ' = ?' for field in values)} WHERE id = ?",
                    (*values.values(), subscription_id),
                )
        return subscription_json(get_subscription(subscription_id))

    @app.get("/api/subscriptions/<int:subscription_id>/invoices")
    @signed_in
    def invoices(subscription_id):
        get_subscription(subscription_id)
        rows = database().execute("SELECT * FROM invoices WHERE subscription_id = ? ORDER BY id DESC", (subscription_id,)).fetchall()
        return {"items": [invoice_json(row) for row in rows]}

    @app.post("/api/subscriptions/<int:subscription_id>/invoices")
    @signed_in
    def issue_invoice(subscription_id):
        get_subscription(subscription_id)
        payload = body({"amount_due", "due_date"})
        amount = money(payload.get("amount_due"), "amount_due")
        due_date = calendar_date(payload.get("due_date"), "due_date")
        db = database()
        with db:
            cursor = db.execute("INSERT INTO invoices(subscription_id, amount_cents, due_date) VALUES (?, ?, ?)", (subscription_id, amount, due_date))
        row = db.execute("SELECT * FROM invoices WHERE id = ?", (cursor.lastrowid,)).fetchone()
        return invoice_json(row), 201

    @app.post("/api/subscriptions/<int:subscription_id>/collections")
    @signed_in
    def collect(subscription_id):
        payload = body({"outcome"})
        outcome = payload.get("outcome")
        if outcome not in ("failed", "succeeded"):
            fail("outcome must be failed or succeeded.")
        db = database()
        with db:
            db.execute("BEGIN IMMEDIATE")
            subscription = get_subscription(subscription_id)
            open_invoices = db.execute(
                "SELECT COUNT(*), COALESCE(SUM(amount_cents), 0) FROM invoices WHERE subscription_id = ? AND status = 'open'",
                (subscription_id,),
            ).fetchone()
            if not open_invoices[0]:
                fail("There are no open invoices to collect.", 409)
            timestamp = now()
            db.execute(
                "INSERT INTO collection_runs(subscription_id, user_id, outcome, invoice_count, amount_cents, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (subscription_id, g.user["id"], outcome, open_invoices[0], open_invoices[1], timestamp),
            )
            if outcome == "succeeded":
                db.execute("UPDATE invoices SET status = 'paid', paid_at = ? WHERE subscription_id = ? AND status = 'open'", (timestamp, subscription_id))
                db.execute("UPDATE subscriptions SET failed_payment_count = 0, status = ? WHERE id = ?", ("cancelled" if subscription["status"] == "cancelled" else "active", subscription_id))
            else:
                db.execute("UPDATE subscriptions SET failed_payment_count = failed_payment_count + 1, status = ? WHERE id = ?", ("cancelled" if subscription["status"] == "cancelled" else "past_due", subscription_id))
        return {"outcome": outcome, "invoice_count": open_invoices[0], "amount": open_invoices[1] / 100, "subscription": subscription_json(get_subscription(subscription_id))}

    @app.get("/api/public/stats")
    def stats():
        db = database()
        counts = dict.fromkeys(STATUSES, 0)
        for row in db.execute("SELECT status, COUNT(*) AS count FROM subscriptions GROUP BY status"):
            counts[row["status"]] = row["count"]
        mrr = db.execute("SELECT COALESCE(SUM(monthly_cents), 0) FROM subscriptions WHERE status IN ('active', 'past_due')").fetchone()[0]
        return {"mrr": mrr / 100, "counts": counts}

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            fail("API endpoint not found.", 404)
        candidate = (DIST / path).resolve()
        if candidate.is_relative_to(DIST) and candidate.is_file():
            return send_from_directory(DIST, path)
        if path.startswith("assets/"):
            fail("Asset not found.", 404)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
