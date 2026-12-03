import hashlib
import os
import secrets
import sqlite3
import time
from datetime import UTC, datetime
from functools import wraps
from pathlib import Path

from flask import Flask, abort, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
TOKEN_LIFETIME = 30 * 24 * 60 * 60


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.from_mapping(
        DATABASE=os.environ.get("DATABASE_PATH", str(Path.cwd() / "data" / "notifications.sqlite3")),
        ADMIN_PASSWORD=os.environ.get("ADMIN_PASSWORD", ""),
        MAX_CONTENT_LENGTH=64 * 1024,
    )
    if config:
        app.config.update(config)

    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)

    def database():
        if "db" not in g:
            g.db = sqlite3.connect(app.config["DATABASE"], timeout=20)
            g.db.row_factory = sqlite3.Row
            g.db.execute("PRAGMA foreign_keys = ON")
        return g.db

    @app.teardown_appcontext
    def close_database(_error):
        connection = g.pop("db", None)
        if connection is not None:
            connection.close()

    with app.app_context():
        db = database()
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT
            );
            CREATE TABLE IF NOT EXISTS tokens (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                message TEXT NOT NULL,
                type TEXT NOT NULL,
                read INTEGER NOT NULL DEFAULT 0 CHECK (read IN (0, 1)),
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS inbox_order
                ON notifications(user_id, created_at DESC, id DESC);
            CREATE INDEX IF NOT EXISTS inbox_filters
                ON notifications(user_id, read, type);
            CREATE INDEX IF NOT EXISTS token_user ON tokens(user_id);
            """
        )
        admin = db.execute("SELECT * FROM users WHERE username = 'admin'").fetchone()
        password = app.config["ADMIN_PASSWORD"]
        if admin is None:
            db.execute(
                "INSERT OR IGNORE INTO users (username, password_hash) VALUES ('admin', ?)",
                (generate_password_hash(password) if password else None,),
            )
        elif not password or not admin["password_hash"] or not check_password_hash(admin["password_hash"], password):
            db.execute(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                (generate_password_hash(password) if password else None, admin["id"]),
            )
            db.execute("DELETE FROM tokens WHERE user_id = ?", (admin["id"],))
        db.execute("DELETE FROM tokens WHERE expires_at <= ?", (int(time.time()),))
        db.commit()

    def authenticated(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            parts = request.headers.get("Authorization", "").split()
            if len(parts) != 2 or parts[0].lower() != "bearer":
                abort(401, description="Please sign in to continue.")
            token_hash = hashlib.sha256(parts[1].encode()).hexdigest()
            user = (
                database()
                .execute(
                    "SELECT users.* FROM tokens JOIN users ON users.id = tokens.user_id "
                    "WHERE token_hash = ? AND expires_at > ?",
                    (token_hash, int(time.time())),
                )
                .fetchone()
            )
            if user is None or (user["username"] == "admin" and not user["password_hash"]):
                abort(401, description="Your session has expired. Please sign in again.")
            g.user = user
            g.token_hash = token_hash
            return view(*args, **kwargs)

        return wrapped

    def json_body():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            abort(400, description="A JSON object is required.")
        return body

    def credentials():
        body = json_body()
        username, password = body.get("username"), body.get("password")
        if not isinstance(username, str) or not username.strip() or len(username.strip()) > 80:
            abort(400, description="Username must be between 1 and 80 characters.")
        if not isinstance(password, str) or not password or len(password) > 1024:
            abort(400, description="Password must be between 1 and 1024 characters.")
        return username.strip(), password

    def notification_input():
        body = json_body()
        message, kind = body.get("message"), body.get("type", "info")
        if not isinstance(message, str) or not message.strip() or len(message) > 5000:
            abort(400, description="Message must be between 1 and 5,000 characters.")
        if not isinstance(kind, str) or not kind.strip() or len(kind.strip()) > 50:
            abort(400, description="Type must be between 1 and 50 characters.")
        return message, kind.strip()

    def serialize(row):
        return {
            "id": row["id"],
            "message": row["message"],
            "type": row["type"],
            "read": bool(row["read"]),
            "created_at": row["created_at"],
        }

    def own_notification(notification_id):
        row = (
            database()
            .execute(
                "SELECT * FROM notifications WHERE id = ? AND user_id = ?",
                (notification_id, g.user["id"]),
            )
            .fetchone()
        )
        if row is None:
            abort(404, description="Notification not found.")
        return row

    @app.errorhandler(HTTPException)
    def http_error(error):
        return {"error": error.description}, error.code

    @app.after_request
    def response_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            "img-src 'self' data:; connect-src 'self'; font-src 'self'; "
            "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
        )
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        username, password = credentials()
        if username.casefold() == "admin":
            abort(409, description="This username is reserved.")
        db = database()
        try:
            db.execute(
                "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                (username, generate_password_hash(password)),
            )
            db.commit()
        except sqlite3.IntegrityError:
            db.rollback()
            abort(409, description="That username is already taken.")
        return {"username": username}, 201

    @app.post("/api/auth/login")
    def login():
        username, password = credentials()
        db = database()
        user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        if user is None or not user["password_hash"] or not check_password_hash(user["password_hash"], password):
            abort(401, description="Incorrect username or password.")
        token = secrets.token_urlsafe(48)
        db.execute(
            "INSERT INTO tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (hashlib.sha256(token.encode()).hexdigest(), user["id"], int(time.time()) + TOKEN_LIFETIME),
        )
        db.commit()
        return {"token": token}

    @app.get("/api/auth/me")
    @authenticated
    def current_user():
        return {"username": g.user["username"], "is_admin": g.user["username"] == "admin"}

    @app.post("/api/auth/logout")
    @authenticated
    def logout():
        db = database()
        db.execute("DELETE FROM tokens WHERE token_hash = ?", (g.token_hash,))
        db.commit()
        return "", 204

    @app.get("/api/notifications")
    @authenticated
    def list_notifications():
        def positive_integer(name, default, maximum):
            raw = request.args.get(name, str(default))
            if not raw.isascii() or not raw.isdigit() or len(raw) > 9:
                abort(400, description=f"{name} must be a positive integer.")
            value = int(raw)
            if value < 1 or value > maximum:
                abort(400, description=f"{name} must be between 1 and {maximum}.")
            return value

        page = positive_integer("page", 1, 1_000_000_000)
        page_size = positive_integer("page_size", 20, 100)
        conditions, values = ["user_id = ?"], [g.user["id"]]
        read = request.args.get("read")
        if read is not None:
            if read.lower() not in ("true", "false", "1", "0"):
                abort(400, description="read must be true or false.")
            conditions.append("read = ?")
            values.append(int(read.lower() in ("true", "1")))
        kind = request.args.get("type")
        if kind:
            conditions.append("type = ?")
            values.append(kind)
        where = " AND ".join(conditions)
        db = database()
        total = db.execute(f"SELECT COUNT(*) FROM notifications WHERE {where}", values).fetchone()[0]
        unread_count = db.execute(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read = 0", (g.user["id"],)
        ).fetchone()[0]
        rows = db.execute(
            f"SELECT * FROM notifications WHERE {where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
            [*values, page_size, (page - 1) * page_size],
        ).fetchall()
        return {
            "items": [serialize(row) for row in rows],
            "total": total,
            "page": page,
            "page_size": page_size,
            "unread_count": unread_count,
        }

    @app.post("/api/notifications")
    @authenticated
    def add_notification():
        message, kind = notification_input()
        db = database()
        cursor = db.execute(
            "INSERT INTO notifications (user_id, message, type, created_at) VALUES (?, ?, ?, ?)",
            (g.user["id"], message, kind, datetime.now(UTC).isoformat().replace("+00:00", "Z")),
        )
        db.commit()
        return serialize(own_notification(cursor.lastrowid)), 201

    @app.post("/api/notifications/read-all")
    @authenticated
    def read_all():
        db = database()
        cursor = db.execute("UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0", (g.user["id"],))
        db.commit()
        return {"updated": cursor.rowcount}

    @app.get("/api/notifications/<int:notification_id>")
    @authenticated
    def get_notification(notification_id):
        return serialize(own_notification(notification_id))

    @app.patch("/api/notifications/<int:notification_id>")
    @authenticated
    def update_notification(notification_id):
        own_notification(notification_id)
        read = json_body().get("read")
        if not isinstance(read, bool):
            abort(400, description="read must be a JSON boolean.")
        db = database()
        db.execute(
            "UPDATE notifications SET read = ? WHERE id = ? AND user_id = ?",
            (int(read), notification_id, g.user["id"]),
        )
        db.commit()
        return serialize(own_notification(notification_id))

    @app.delete("/api/notifications/<int:notification_id>")
    @authenticated
    def delete_notification(notification_id):
        own_notification(notification_id)
        db = database()
        db.execute("DELETE FROM notifications WHERE id = ? AND user_id = ?", (notification_id, g.user["id"]))
        db.commit()
        return "", 204

    @app.post("/api/admin/broadcast")
    @authenticated
    def broadcast():
        if g.user["username"] != "admin":
            abort(403, description="Only the admin can send a broadcast.")
        message, kind = notification_input()
        db = database()
        cursor = db.execute(
            "INSERT INTO notifications (user_id, message, type, created_at) SELECT id, ?, ?, ? FROM users",
            (message, kind, datetime.now(UTC).isoformat().replace("+00:00", "Z")),
        )
        db.commit()
        return {"delivered": cursor.rowcount}, 201

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            abort(404, description="API endpoint not found.")
        candidate = (DIST / path).resolve()
        if candidate.is_relative_to(DIST) and candidate.is_file():
            return send_from_directory(DIST, path)
        if Path(path).suffix:
            abort(404, description="File not found.")
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
