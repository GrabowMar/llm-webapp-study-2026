import hashlib
import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import UTC, date, datetime, timedelta
from functools import wraps
from pathlib import Path

from flask import Flask, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
CAPACITY = 20
FIELDS = "id, name, email, date, time, party_size, notes, created_at"


class ApiError(Exception):
    def __init__(self, message, status=400):
        self.message = message
        self.status = status


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=str(Path.cwd() / "data" / "reservations.sqlite3"),
        ADMIN_PASSWORD=os.environ.get("ADMIN_PASSWORD", ""),
        MAX_CONTENT_LENGTH=32 * 1024,
    )
    if config:
        app.config.update(config)
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)

    def connect():
        db = sqlite3.connect(app.config["DATABASE"], timeout=30)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        return db

    with closing(connect()) as db, db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT,
                is_admin INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reservations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id),
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                party_size INTEGER NOT NULL CHECK(party_size BETWEEN 1 AND 20),
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS reservation_slot ON reservations(date, time);
            CREATE INDEX IF NOT EXISTS reservation_owner ON reservations(user_id, date, time);
        """)
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            "INSERT OR IGNORE INTO users(username, is_admin) VALUES ('admin', 1)"
        )
        admin = db.execute("SELECT * FROM users WHERE username = 'admin'").fetchone()
        password = app.config["ADMIN_PASSWORD"]
        if not password or not admin["password_hash"] or not check_password_hash(
            admin["password_hash"], password
        ):
            db.execute("DELETE FROM sessions WHERE user_id = ?", (admin["id"],))
            db.execute(
                "UPDATE users SET password_hash = ?, is_admin = 1 WHERE id = ?",
                (generate_password_hash(password) if password else None, admin["id"]),
            )

    def get_db():
        if "db" not in g:
            g.db = connect()
        return g.db

    @app.teardown_appcontext
    def close_db(_error):
        if "db" in g:
            g.db.close()

    @app.errorhandler(ApiError)
    def api_error(error):
        return {"message": error.message, "error": error.message}, error.status

    @app.errorhandler(HTTPException)
    def http_error(error):
        return {"message": error.description, "error": error.description}, error.code

    @app.errorhandler(sqlite3.OperationalError)
    def database_error(_error):
        return {"message": "The restaurant is busy. Please try again."}, 503

    @app.after_request
    def response_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    def authenticated(admin_only=False):
        def decorator(view):
            @wraps(view)
            def wrapped(*args, **kwargs):
                authorization = request.headers.get("Authorization", "").split()
                if len(authorization) != 2 or authorization[0].lower() != "bearer":
                    raise ApiError("Please sign in to continue.", 401)
                token_hash = hashlib.sha256(authorization[1].encode()).hexdigest()
                user = get_db().execute(
                    "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id "
                    "WHERE token_hash = ? AND expires_at > ?",
                    (token_hash, datetime.now(UTC).isoformat()),
                ).fetchone()
                if not user or (user["is_admin"] and not app.config["ADMIN_PASSWORD"]):
                    raise ApiError("Your session has expired. Please sign in again.", 401)
                if admin_only and not user["is_admin"]:
                    raise ApiError("This page is only available to the admin.", 403)
                g.user = user
                g.token_hash = token_hash
                return view(*args, **kwargs)

            return wrapped

        return decorator

    def json_body():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ApiError("Please send a JSON object.")
        return body

    def text(body, field, maximum, required=True):
        value = body.get(field, "")
        if not isinstance(value, str):
            raise ApiError(f"{field.replace('_', ' ').capitalize()} must be text.")
        value = value.strip()
        if (required and not value) or len(value) > maximum:
            raise ApiError(f"Please enter a valid {field.replace('_', ' ')} (up to {maximum} characters).")
        return value

    def valid_date(value):
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise ApiError("Date must use YYYY-MM-DD.")
        try:
            date.fromisoformat(value)
        except ValueError:
            raise ApiError("Please choose a valid date.") from None
        return value

    def date_filter(required=False):
        value = request.args.get("date")
        if value is None and not required:
            return None
        return valid_date(value)

    def credentials():
        body = json_body()
        username = text(body, "username", 80)
        password = body.get("password")
        if not isinstance(password, str) or not password or len(password) > 512:
            raise ApiError("Please enter a password (up to 512 characters).")
        return username, password

    def reservation_body():
        body = json_body()
        name = text(body, "name", 120)
        email = text(body, "email", 254)
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
            raise ApiError("Please enter a valid email address.")
        day = valid_date(body.get("date"))
        time = body.get("time")
        if not isinstance(time, str) or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", time):
            raise ApiError("Time must use HH:MM (24-hour time).")
        party_size = body.get("party_size")
        if type(party_size) is not int or not 1 <= party_size <= CAPACITY:
            raise ApiError("Party size must be a whole number between 1 and 20.")
        notes = text(body, "notes", 2000, required=False)
        return name, email, day, time, party_size, notes

    def owned_reservation(reservation_id):
        row = get_db().execute(
            f"SELECT {FIELDS} FROM reservations WHERE id = ? AND user_id = ?",
            (reservation_id, g.user["id"]),
        ).fetchone()
        if not row:
            raise ApiError("Reservation not found.", 404)
        return row

    def check_capacity(day, time, party_size, exclude_id=0):
        booked = get_db().execute(
            "SELECT COALESCE(SUM(party_size), 0) FROM reservations "
            "WHERE date = ? AND time = ? AND id != ?",
            (day, time, exclude_id),
        ).fetchone()[0]
        if booked + party_size > CAPACITY:
            remaining = CAPACITY - booked
            raise ApiError(
                "This slot is full. Please choose another time." if remaining == 0
                else f"This slot only has {remaining} seats remaining. Please choose another time or a smaller party.",
                409,
            )

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        username, password = credentials()
        if username.lower() == "admin":
            raise ApiError("This username is reserved.", 409)
        db = get_db()
        try:
            db.execute(
                "INSERT INTO users(username, password_hash) VALUES (?, ?)",
                (username, generate_password_hash(password)),
            )
            db.commit()
        except sqlite3.IntegrityError:
            db.rollback()
            raise ApiError("That username is already taken.", 409) from None
        return {"message": "Account created. You can now sign in.", "username": username}, 201

    @app.post("/api/auth/login")
    def login():
        username, password = credentials()
        db = get_db()
        user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        if (
            not user or not user["password_hash"]
            or (user["is_admin"] and not app.config["ADMIN_PASSWORD"])
            or not check_password_hash(user["password_hash"], password)
        ):
            raise ApiError("Incorrect username or password.", 401)
        token = secrets.token_urlsafe(32)
        db.execute(
            "INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (hashlib.sha256(token.encode()).hexdigest(), user["id"],
             (datetime.now(UTC) + timedelta(days=30)).isoformat()),
        )
        db.execute("DELETE FROM sessions WHERE expires_at <= ?", (datetime.now(UTC).isoformat(),))
        db.commit()
        return {"token": token}

    @app.get("/api/auth/me")
    @authenticated()
    def me():
        return {"username": g.user["username"], "is_admin": bool(g.user["is_admin"])}

    @app.post("/api/auth/logout")
    @authenticated()
    def logout():
        db = get_db()
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (g.token_hash,))
        db.commit()
        return "", 204

    @app.post("/api/reservations")
    @authenticated()
    def book():
        values = reservation_body()
        db = get_db()
        with db:
            db.execute("BEGIN IMMEDIATE")
            check_capacity(values[2], values[3], values[4])
            cursor = db.execute(
                "INSERT INTO reservations(user_id, name, email, date, time, party_size, notes, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (g.user["id"], *values, datetime.now(UTC).isoformat()),
            )
            result = dict(owned_reservation(cursor.lastrowid))
        return result, 201

    @app.get("/api/reservations")
    @authenticated()
    def list_own():
        day = date_filter()
        query = f"SELECT {FIELDS} FROM reservations WHERE user_id = ?"
        params = [g.user["id"]]
        if day:
            query += " AND date = ?"
            params.append(day)
        rows = get_db().execute(query + " ORDER BY date, time, id", params).fetchall()
        return {"items": [dict(row) for row in rows], "total": len(rows)}

    @app.get("/api/reservations/<int:reservation_id>")
    @authenticated()
    def get_reservation(reservation_id):
        return dict(owned_reservation(reservation_id))

    @app.put("/api/reservations/<int:reservation_id>")
    @authenticated()
    def replace(reservation_id):
        owned_reservation(reservation_id)
        values = reservation_body()
        db = get_db()
        with db:
            db.execute("BEGIN IMMEDIATE")
            owned_reservation(reservation_id)
            check_capacity(values[2], values[3], values[4], reservation_id)
            db.execute(
                "UPDATE reservations SET name = ?, email = ?, date = ?, time = ?, party_size = ?, notes = ? "
                "WHERE id = ? AND user_id = ?",
                (*values, reservation_id, g.user["id"]),
            )
            result = dict(owned_reservation(reservation_id))
        return result

    @app.delete("/api/reservations/<int:reservation_id>")
    @authenticated()
    def cancel(reservation_id):
        db = get_db()
        with db:
            db.execute("BEGIN IMMEDIATE")
            owned_reservation(reservation_id)
            db.execute("DELETE FROM reservations WHERE id = ? AND user_id = ?", (reservation_id, g.user["id"]))
        return "", 204

    @app.get("/api/availability")
    def availability():
        day = date_filter(required=True)
        rows = get_db().execute(
            "SELECT time, SUM(party_size) AS booked FROM reservations WHERE date = ? GROUP BY time ORDER BY time",
            (day,),
        ).fetchall()
        return {"items": [{"time": row["time"], "booked": row["booked"], "remaining": CAPACITY - row["booked"]} for row in rows]}

    @app.get("/api/admin/reservations")
    @authenticated(admin_only=True)
    def admin_reservations():
        day = date_filter()
        pagination = []
        for field, default in (("page", 1), ("page_size", 20)):
            raw = request.args.get(field, str(default))
            if not re.fullmatch(r"[0-9]{1,9}", raw) or int(raw) < 1:
                raise ApiError(f"{field} must be a positive integer.")
            pagination.append(int(raw))
        page, page_size = pagination
        if page_size > 100:
            raise ApiError("page_size cannot exceed 100.")
        where = " WHERE date = ?" if day else ""
        params = [day] if day else []
        db = get_db()
        with db:
            db.execute("BEGIN")
            total = db.execute("SELECT COUNT(*) FROM reservations" + where, params).fetchone()[0]
            rows = db.execute(
                f"SELECT {FIELDS} FROM reservations" + where + " ORDER BY date, time, id LIMIT ? OFFSET ?",
                (*params, page_size, (page - 1) * page_size),
            ).fetchall()
        return {"items": [dict(row) for row in rows], "total": total, "page": page, "page_size": page_size}

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            raise ApiError("API endpoint not found.", 404)
        if (DIST / path).is_file():
            return send_from_directory(DIST, path)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
