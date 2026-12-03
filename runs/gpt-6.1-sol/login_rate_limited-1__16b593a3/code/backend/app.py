import hashlib
import math
import os
import re
import secrets
import sqlite3
import time
from datetime import UTC, datetime
from functools import wraps
from pathlib import Path

from flask import Flask, g, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
LOCK_SECONDS = 15 * 60
TOKEN_SECONDS = 7 * 24 * 60 * 60
USERNAME_PATTERN = re.compile(r"[a-zA-Z0-9_.-]{1,64}\Z")


def timestamp(value):
    return datetime.fromtimestamp(value, UTC).isoformat().replace("+00:00", "Z")


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=str(
            Path(os.environ.get("DATA_DIR", Path.cwd() / "data")) / "accounts.sqlite3"
        ),
        ADMIN_PASSWORD=os.environ.get("ADMIN_PASSWORD", ""),
        MAX_CONTENT_LENGTH=16 * 1024,
        CLOCK=time.time,
    )
    if config:
        app.config.update(config)
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    dummy_hash = generate_password_hash(secrets.token_urlsafe(32))

    def database():
        if "database" not in g:
            g.database = sqlite3.connect(app.config["DATABASE"], timeout=30)
            g.database.row_factory = sqlite3.Row
            g.database.execute("PRAGMA foreign_keys = ON")
        return g.database

    @app.teardown_appcontext
    def close_database(error=None):
        connection = g.pop("database", None)
        if connection is not None:
            connection.close()

    with app.app_context():
        db = database()
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS accounts (
                id INTEGER PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT,
                last_login_at REAL
            );
            CREATE TABLE IF NOT EXISTS username_locks (
                username TEXT PRIMARY KEY,
                failures INTEGER NOT NULL DEFAULT 0,
                locked_until REAL
            );
            CREATE TABLE IF NOT EXISTS login_attempts (
                id INTEGER PRIMARY KEY,
                username TEXT NOT NULL,
                at REAL NOT NULL,
                success INTEGER NOT NULL CHECK (success IN (0, 1))
            );
            CREATE INDEX IF NOT EXISTS attempts_by_username
                ON login_attempts (username, id DESC);
            CREATE TABLE IF NOT EXISTS client_attempts (
                id INTEGER PRIMARY KEY,
                client TEXT NOT NULL,
                at REAL NOT NULL
            );
            CREATE INDEX IF NOT EXISTS attempts_by_client
                ON client_attempts (client, at);
            CREATE INDEX IF NOT EXISTS client_attempt_time ON client_attempts (at);
            CREATE TABLE IF NOT EXISTS tokens (
                token_hash TEXT PRIMARY KEY,
                account_id INTEGER NOT NULL REFERENCES accounts (id),
                expires_at REAL NOT NULL
            );
        """)
        db.execute("BEGIN IMMEDIATE")
        admin = db.execute("SELECT * FROM accounts WHERE username = 'admin'").fetchone()
        password = app.config["ADMIN_PASSWORD"]
        password_matches = bool(
            admin
            and admin["password_hash"]
            and password
            and check_password_hash(admin["password_hash"], password)
        )
        if admin is None:
            db.execute(
                "INSERT INTO accounts (username, password_hash) VALUES ('admin', ?)",
                (generate_password_hash(password) if password else None,),
            )
        elif not password_matches:
            db.execute("DELETE FROM tokens WHERE account_id = ?", (admin["id"],))
            db.execute(
                "UPDATE accounts SET password_hash = ? WHERE id = ?",
                (generate_password_hash(password) if password else None, admin["id"]),
            )
        db.commit()

    def credentials():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return None
        username, password = body.get("username"), body.get("password")
        if not isinstance(username, str) or not isinstance(password, str):
            return None
        username = username.strip()
        if not USERNAME_PATTERN.fullmatch(username) or not 1 <= len(password) <= 1024:
            return None
        return username, password

    def error(message, status, code=None):
        return jsonify(error=message, code=code), status

    def refused(code, until, now):
        wait = max(1, math.ceil(until - now))
        message = (
            "This username is temporarily locked after five failed sign-ins."
            if code == "account_locked"
            else "Too many sign-in attempts from this client."
        )
        response = jsonify(
            error=message, code=code, retry_after=wait, retry_at=timestamp(until)
        )
        response.status_code = 429
        response.headers["Retry-After"] = str(wait)
        return response

    def authenticated(admin_only=False):
        def decorator(handler):
            @wraps(handler)
            def wrapped(*args, **kwargs):
                parts = request.headers.get("Authorization", "").split()
                if len(parts) != 2 or parts[0].lower() != "bearer":
                    return error("Sign in to continue.", 401, "unauthorized")
                account = (
                    database()
                    .execute(
                        """SELECT accounts.* FROM tokens JOIN accounts
                       ON accounts.id = tokens.account_id
                       WHERE token_hash = ? AND expires_at > ?""",
                        (token_hash(parts[1]), app.config["CLOCK"]()),
                    )
                    .fetchone()
                )
                if account is None or (
                    account["username"] == "admin" and not app.config["ADMIN_PASSWORD"]
                ):
                    return error(
                        "Your session has expired. Please sign in.", 401, "unauthorized"
                    )
                if admin_only and account["username"] != "admin":
                    return error("Administrator access is required.", 403, "forbidden")
                g.account = account
                g.token_hash = token_hash(parts[1])
                return handler(*args, **kwargs)

            return wrapped

        return decorator

    @app.after_request
    def response_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        )
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(HTTPException)
    def http_error(exception):
        return error(exception.description, exception.code)

    @app.get("/api/health")
    def health():
        database().execute("SELECT 1")
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        values = credentials()
        if values is None:
            return error(
                "Use a username of 1–64 letters, numbers, dots, dashes or underscores "
                "and a password of 1–1024 characters.",
                400,
                "invalid_input",
            )
        username, password = values
        if username.casefold() == "admin":
            return error("This username is reserved.", 409, "username_taken")
        password_digest = generate_password_hash(password)
        db = database()
        try:
            with db:
                cursor = db.execute(
                    "INSERT INTO accounts (username, password_hash) VALUES (?, ?)",
                    (username, password_digest),
                )
        except sqlite3.IntegrityError:
            return error("This username is already taken.", 409, "username_taken")
        return {"id": cursor.lastrowid, "username": username}, 201

    @app.post("/api/auth/login")
    def login():
        values = credentials()
        db = database()
        with db:
            db.execute("BEGIN IMMEDIATE")
            now = app.config["CLOCK"]()
            client = request.remote_addr or "unknown"
            db.execute("DELETE FROM client_attempts WHERE at <= ?", (now - 60,))
            recent = db.execute(
                "SELECT COUNT(*) AS count, MIN(at) AS first FROM client_attempts WHERE client = ?",
                (client,),
            ).fetchone()
            if recent["count"] >= 20:
                if values:
                    db.execute(
                        "INSERT INTO login_attempts (username, at, success) VALUES (?, ?, 0)",
                        (values[0], now),
                    )
                return refused("rate_limited", recent["first"] + 60, now)
            db.execute(
                "INSERT INTO client_attempts (client, at) VALUES (?, ?)", (client, now)
            )
            if values is None:
                return error(
                    "Enter a valid username and password.", 400, "invalid_input"
                )
            username, password = values
            db.execute(
                "INSERT OR IGNORE INTO username_locks (username) VALUES (?)",
                (username,),
            )
            lock = db.execute(
                "SELECT * FROM username_locks WHERE username = ?", (username,)
            ).fetchone()
            if lock["locked_until"] is not None and lock["locked_until"] > now:
                db.execute(
                    "INSERT INTO login_attempts (username, at, success) VALUES (?, ?, 0)",
                    (username, now),
                )
                return refused("account_locked", lock["locked_until"], now)
            failures = lock["failures"] if lock["locked_until"] is None else 0
            account = db.execute(
                "SELECT * FROM accounts WHERE username = ?", (username,)
            ).fetchone()
            digest = (
                account["password_hash"]
                if account and account["password_hash"]
                else dummy_hash
            )
            valid = check_password_hash(digest, password)
            success = bool(account and account["password_hash"] and valid)
            if username == "admin" and not app.config["ADMIN_PASSWORD"]:
                success = False
            db.execute(
                "INSERT INTO login_attempts (username, at, success) VALUES (?, ?, ?)",
                (username, now, int(success)),
            )
            if not success:
                failures += 1
                until = now + LOCK_SECONDS if failures >= 5 else None
                db.execute(
                    "UPDATE username_locks SET failures = ?, locked_until = ? WHERE username = ?",
                    (failures, until, username),
                )
                if until:
                    return refused("account_locked", until, now)
                return error(
                    "Incorrect username or password.", 401, "invalid_credentials"
                )
            db.execute(
                "UPDATE username_locks SET failures = 0, locked_until = NULL WHERE username = ?",
                (username,),
            )
            db.execute(
                "UPDATE accounts SET last_login_at = ? WHERE id = ?",
                (now, account["id"]),
            )
            db.execute("DELETE FROM tokens WHERE expires_at <= ?", (now,))
            token = secrets.token_urlsafe(32)
            db.execute(
                "INSERT INTO tokens (token_hash, account_id, expires_at) VALUES (?, ?, ?)",
                (token_hash(token), account["id"], now + TOKEN_SECONDS),
            )
            return {"token": token}

    @app.post("/api/auth/logout")
    @authenticated()
    def logout():
        db = database()
        with db:
            db.execute("DELETE FROM tokens WHERE token_hash = ?", (g.token_hash,))
        return {"status": "ok"}

    @app.get("/api/me")
    @authenticated()
    def me():
        account = g.account
        return {
            "id": account["id"],
            "username": account["username"],
            "last_login_at": timestamp(account["last_login_at"])
            if account["last_login_at"]
            else None,
        }

    @app.get("/api/me/login-attempts")
    @authenticated()
    def attempts():
        rows = (
            database()
            .execute(
                "SELECT at, success FROM login_attempts WHERE username = ? ORDER BY id DESC LIMIT 20",
                (g.account["username"],),
            )
            .fetchall()
        )
        return {
            "items": [
                {"at": timestamp(row["at"]), "success": bool(row["success"])}
                for row in rows
            ]
        }

    @app.get("/api/admin/locks")
    @authenticated(admin_only=True)
    def locks():
        rows = (
            database()
            .execute(
                "SELECT username, locked_until FROM username_locks WHERE locked_until > ? ORDER BY username",
                (app.config["CLOCK"](),),
            )
            .fetchall()
        )
        return {
            "items": [
                {
                    "username": row["username"],
                    "locked_until": timestamp(row["locked_until"]),
                }
                for row in rows
            ]
        }

    @app.post("/api/admin/locks/<username>/unlock")
    @authenticated(admin_only=True)
    def unlock(username):
        db = database()
        with db:
            cursor = db.execute(
                "UPDATE username_locks SET failures = 0, locked_until = NULL WHERE username = ?",
                (username,),
            )
        if not cursor.rowcount:
            return error("This username has no sign-in lock record.", 404, "not_found")
        return {"status": "ok"}

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            return error("API endpoint not found.", 404, "not_found")
        target = (DIST / path).resolve()
        if target.is_relative_to(DIST.resolve()) and target.is_file():
            return send_from_directory(DIST, path)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
