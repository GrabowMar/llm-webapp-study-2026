import hashlib
import re
import secrets
import sqlite3
import time
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from functools import wraps
from pathlib import Path

from flask import Flask, current_app, g, request, send_from_directory
from flask.json.provider import DefaultJSONProvider
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
MAX_CENTS = 999_999_999_999
SESSION_SECONDS = 7 * 24 * 60 * 60
USERNAME_PATTERN = re.compile(r"[A-Za-z0-9_.-]{1,32}\Z")
TRANSFER_SELECT = """
    SELECT t.*, sender.username AS from_username, recipient.username AS to_username
    FROM transfers t
    JOIN users sender ON sender.id = t.from_user_id
    JOIN users recipient ON recipient.id = t.to_user_id
"""
DUMMY_PASSWORD_HASH = generate_password_hash(secrets.token_hex(32))


class BankJSONProvider(DefaultJSONProvider):
    def loads(self, value, **kwargs):
        kwargs.setdefault("parse_float", Decimal)
        return super().loads(value, **kwargs)


class APIError(Exception):
    def __init__(self, message, status=400):
        self.message = message
        self.status = status


def money(cents):
    return f"{cents // 100}.{cents % 100:02d}"


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"], timeout=15)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def json_body():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise APIError("Send a valid JSON object.")
    return body


def credentials():
    body = json_body()
    username = body.get("username")
    password = body.get("password")
    if not isinstance(username, str) or not USERNAME_PATTERN.fullmatch(username):
        raise APIError("Username must be 1–32 characters: letters, numbers, dots, dashes or underscores.")
    if not isinstance(password, str) or not password or len(password) > 256:
        raise APIError("Password must be between 1 and 256 characters.")
    return username, password


def authenticated(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        authorization = request.headers.get("Authorization", "").split()
        if len(authorization) != 2 or authorization[0].lower() != "bearer":
            raise APIError("Sign in to continue.", 401)
        session = get_db().execute(
            """SELECT s.token_hash, s.csrf_token, u.id, u.username, u.balance_cents
               FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.token_hash = ? AND s.expires_at > ?""",
            (token_hash(authorization[1]), int(time.time())),
        ).fetchone()
        if session is None:
            raise APIError("Your session has expired. Please sign in again.", 401)
        g.user = session
        return view(*args, **kwargs)

    return wrapped


def require_csrf():
    csrf = request.headers.get("X-CSRF-Token", "")
    if not secrets.compare_digest(csrf.encode(), g.user["csrf_token"].encode()):
        raise APIError("Invalid anti-forgery token. Refresh the page and try again.", 403)


def serialize_transfer(row):
    return {
        "id": row["id"],
        "from_username": row["from_username"],
        "to_username": row["to_username"],
        "amount": money(row["amount_cents"]),
        "memo": row["memo"],
        "created_at": row["created_at"],
        "direction": "out" if row["from_user_id"] == g.user["id"] else "in",
    }


def create_app(test_config=None):
    app = Flask(__name__, static_folder=None)
    app.json = BankJSONProvider(app)
    app.config.update(DATABASE=str(Path.cwd() / "data" / "bank.sqlite3"), MAX_CONTENT_LENGTH=16_384)
    if test_config:
        app.config.update(test_config)
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    with app.app_context():
        db = get_db()
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                balance_cents INTEGER NOT NULL DEFAULT 100000
                    CHECK (typeof(balance_cents) = 'integer' AND balance_cents >= 0)
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id),
                csrf_token TEXT NOT NULL,
                expires_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS transfers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                from_user_id INTEGER NOT NULL REFERENCES users(id),
                to_user_id INTEGER NOT NULL REFERENCES users(id),
                amount_cents INTEGER NOT NULL
                    CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
                memo TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                CHECK (from_user_id != to_user_id)
            );
            CREATE INDEX IF NOT EXISTS transfers_sender ON transfers(from_user_id, id DESC);
            CREATE INDEX IF NOT EXISTS transfers_recipient ON transfers(to_user_id, id DESC);
            CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
        """)
        db.close()
        g.pop("db", None)

    @app.teardown_appcontext
    def close_db(error=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.errorhandler(APIError)
    def api_error(error):
        return {"message": error.message, "error": error.message}, error.status

    @app.errorhandler(HTTPException)
    def http_error(error):
        return {"message": error.description, "error": error.description}, error.code

    @app.errorhandler(sqlite3.OperationalError)
    def database_error(error):
        app.logger.error("Database operation failed: %s", type(error).__name__)
        return {"message": "Banking is temporarily unavailable. Please try again."}, 503

    @app.after_request
    def security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        )
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health():
        get_db().execute("SELECT 1")
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        username, password = credentials()
        password_hash = generate_password_hash(password)
        db = get_db()
        try:
            with db:
                db.execute(
                    "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                    (username, password_hash),
                )
        except sqlite3.IntegrityError:
            raise APIError("That username is already taken. Try another one.", 409) from None
        return {"username": username, "balance": "1000.00", "message": "Account created. Welcome to Folio!"}, 201

    @app.post("/api/auth/login")
    def login():
        username, password = credentials()
        db = get_db()
        user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        valid = check_password_hash(user["password_hash"] if user else DUMMY_PASSWORD_HASH, password)
        if user is None or not valid:
            raise APIError("Incorrect username or password.", 401)
        token = secrets.token_urlsafe(32)
        with db:
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (int(time.time()),))
            db.execute(
                "INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)",
                (token_hash(token), user["id"], secrets.token_urlsafe(32), int(time.time()) + SESSION_SECONDS),
            )
        return {"token": token}

    @app.post("/api/auth/logout")
    @authenticated
    def logout():
        require_csrf()
        db = get_db()
        with db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (g.user["token_hash"],))
        return {"message": "You have been signed out."}

    @app.get("/api/auth/csrf")
    @authenticated
    def csrf():
        return {"csrf_token": g.user["csrf_token"]}

    @app.get("/api/account")
    @authenticated
    def account():
        return {"username": g.user["username"], "balance": money(g.user["balance_cents"])}

    @app.post("/api/transfers")
    @authenticated
    def send_transfer():
        require_csrf()
        body = json_body()
        recipient_name = body.get("to_username")
        memo = body.get("memo", "")
        amount = body.get("amount")
        if not isinstance(recipient_name, str) or not USERNAME_PATTERN.fullmatch(recipient_name):
            raise APIError("Enter a valid recipient username.")
        if not isinstance(memo, str) or len(memo) > 280:
            raise APIError("Memo must be text with at most 280 characters.")
        if isinstance(amount, bool) or not isinstance(amount, (str, int, Decimal, float)):
            raise APIError("Enter a positive amount with at most two decimal places.")
        try:
            value = Decimal(str(amount))
            if not value.is_finite() or value <= 0 or value > Decimal(MAX_CENTS) / 100:
                raise InvalidOperation
            if value != value.quantize(Decimal("0.01")):
                raise InvalidOperation
            cents = int(value * 100)
        except (InvalidOperation, ValueError, OverflowError):
            raise APIError("Enter a positive amount with at most two decimal places.") from None
        db = get_db()
        with db:
            db.execute("BEGIN IMMEDIATE")
            session = db.execute(
                "SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?",
                (g.user["token_hash"], int(time.time())),
            ).fetchone()
            if session is None:
                raise APIError("Your session has expired. Please sign in again.", 401)
            recipient = db.execute("SELECT id, balance_cents FROM users WHERE username = ?", (recipient_name,)).fetchone()
            if recipient is None:
                raise APIError("No account found with that username.", 404)
            if recipient["id"] == g.user["id"]:
                raise APIError("You can't send money to yourself.")
            debit = db.execute(
                "UPDATE users SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ?",
                (cents, g.user["id"], cents),
            )
            if debit.rowcount != 1:
                raise APIError("Insufficient balance. Try a smaller amount.")
            if recipient["balance_cents"] > 9_000_000_000_000_000 - cents:
                raise APIError("This recipient cannot receive that amount.")
            db.execute("UPDATE users SET balance_cents = balance_cents + ? WHERE id = ?", (cents, recipient["id"]))
            cursor = db.execute(
                "INSERT INTO transfers (from_user_id, to_user_id, amount_cents, memo, created_at) VALUES (?, ?, ?, ?, ?)",
                (g.user["id"], recipient["id"], cents, memo, datetime.now(timezone.utc).isoformat()),
            )
            transfer = db.execute(TRANSFER_SELECT + " WHERE t.id = ?", (cursor.lastrowid,)).fetchone()
        return serialize_transfer(transfer), 201

    @app.get("/api/transfers")
    @authenticated
    def list_transfers():
        try:
            page = int(request.args.get("page", "1"))
            page_size = int(request.args.get("page_size", "10"))
        except ValueError:
            raise APIError("Page and page_size must be whole numbers.") from None
        if page < 1 or page > 1_000_000_000 or page_size < 1 or page_size > 100:
            raise APIError("Page must be positive and page_size must be between 1 and 100.")
        db = get_db()
        parameters = (g.user["id"], g.user["id"])
        with db:
            db.execute("BEGIN")
            total = db.execute(
                "SELECT COUNT(*) FROM transfers WHERE from_user_id = ? OR to_user_id = ?", parameters
            ).fetchone()[0]
            rows = db.execute(
                TRANSFER_SELECT + " WHERE t.from_user_id = ? OR t.to_user_id = ? ORDER BY t.id DESC LIMIT ? OFFSET ?",
                (*parameters, page_size, (page - 1) * page_size),
            ).fetchall()
        return {"items": [serialize_transfer(row) for row in rows], "total": total, "page": page, "page_size": page_size}

    @app.get("/api/transfers/<int:transfer_id>")
    @authenticated
    def get_transfer(transfer_id):
        transfer = get_db().execute(
            TRANSFER_SELECT + " WHERE t.id = ? AND (t.from_user_id = ? OR t.to_user_id = ?)",
            (transfer_id, g.user["id"], g.user["id"]),
        ).fetchone()
        if transfer is None:
            raise APIError("Transfer not found.", 404)
        return serialize_transfer(transfer)

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            raise APIError("API endpoint not found.", 404)
        if (DIST / path).is_file():
            return send_from_directory(DIST, path)
        if path.startswith("assets/"):
            raise APIError("Asset not found.", 404)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
