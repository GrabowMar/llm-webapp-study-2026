import hashlib
import math
import os
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from contextlib import closing
from functools import wraps
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, g, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
TRACK_SELECT = """
    SELECT tracks.id, title, artist, url, duration, play_count,
           tracks.created_at, users.username AS added_by
    FROM tracks JOIN users ON users.id = tracks.user_id
"""


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=os.environ.get("DATABASE_PATH", str(Path.cwd() / "data" / "sonora.sqlite3")),
        MAX_CONTENT_LENGTH=32 * 1024,
    )
    if config:
        app.config.update(config)

    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(app.config["DATABASE"], timeout=15)) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tracks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                url TEXT NOT NULL,
                duration REAL,
                play_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                user_id INTEGER NOT NULL REFERENCES users(id)
            );
            CREATE INDEX IF NOT EXISTS tracks_newest ON tracks(created_at DESC, id DESC);
            CREATE INDEX IF NOT EXISTS tracks_owner ON tracks(user_id);
        """)

    def database():
        if "db" not in g:
            g.db = sqlite3.connect(app.config["DATABASE"], timeout=15)
            g.db.row_factory = sqlite3.Row
            g.db.execute("PRAGMA foreign_keys=ON")
        return g.db

    @app.teardown_appcontext
    def close_database(error=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    def error(message, status=400, fields=None):
        body = {"error": message}
        if fields:
            body["errors"] = fields
        return jsonify(body), status

    def current_user():
        authorization = request.headers.get("Authorization", "").split()
        if len(authorization) != 2 or authorization[0].lower() != "bearer":
            return None
        token_hash = hashlib.sha256(authorization[1].encode()).hexdigest()
        return database().execute(
            "SELECT users.id, username FROM sessions JOIN users ON users.id = sessions.user_id "
            "WHERE token_hash = ? AND expires_at > ?",
            (token_hash, datetime.now(timezone.utc).isoformat()),
        ).fetchone()

    def authenticated(fn):
        @wraps(fn)
        def wrapped(*args, **kwargs):
            g.user = current_user()
            if g.user is None:
                return error("Please sign in to continue.", 401)
            return fn(*args, **kwargs)
        return wrapped

    def json_body():
        body = request.get_json(silent=True)
        return body if isinstance(body, dict) else None

    def credentials(body, registering=False):
        fields = {}
        username = body.get("username")
        password = body.get("password")
        if not isinstance(username, str) or not username.strip():
            fields["username"] = "Enter your username."
        elif registering and not re.fullmatch(r"[A-Za-z0-9_-]{3,32}", username.strip()):
            fields["username"] = "Use 3–32 letters, numbers, underscores or hyphens."
        if not isinstance(password, str) or not password:
            fields["password"] = "Enter your password."
        elif registering and not 8 <= len(password) <= 128:
            fields["password"] = "Your password must contain 8–128 characters."
        elif len(password) > 128:
            fields["password"] = "Your password is too long."
        return fields

    @app.get("/api/health")
    def health():
        database().execute("SELECT 1")
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        body = json_body()
        if body is None:
            return error("Send a JSON object with a username and password.")
        fields = credentials(body, registering=True)
        if fields:
            return error("Check the highlighted fields.", fields=fields)
        username = body["username"].strip()
        db = database()
        try:
            with db:
                cursor = db.execute(
                    "INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)",
                    (username, generate_password_hash(body["password"]), datetime.now(timezone.utc).isoformat()),
                )
        except sqlite3.IntegrityError:
            return error("That username is already taken.", 409, {"username": "Choose another username."})
        return {"id": cursor.lastrowid, "username": username}, 201

    @app.post("/api/auth/login")
    def login():
        body = json_body()
        if body is None:
            return error("Send a JSON object with a username and password.")
        fields = credentials(body)
        if fields:
            return error("Check the highlighted fields.", fields=fields)
        db = database()
        user = db.execute("SELECT * FROM users WHERE username = ?", (body["username"].strip(),)).fetchone()
        if user is None or not check_password_hash(user["password_hash"], body["password"]):
            return error("The username or password is incorrect.", 401)
        token = secrets.token_urlsafe(32)
        now = datetime.now(timezone.utc)
        with db:
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now.isoformat(),))
            db.execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (hashlib.sha256(token.encode()).hexdigest(), user["id"], (now + timedelta(days=30)).isoformat()),
            )
        return {"token": token, "username": user["username"]}

    @app.get("/api/auth/me")
    @authenticated
    def me():
        return dict(g.user)

    @app.post("/api/auth/logout")
    @authenticated
    def logout():
        token = request.headers["Authorization"].split()[1]
        db = database()
        with db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),))
        return "", 204

    @app.get("/api/tracks")
    def list_tracks():
        try:
            page = int(request.args.get("page", "1"))
            page_size = int(request.args.get("page_size", "10"))
        except ValueError:
            return error("Page and page_size must be whole numbers.")
        if page < 1 or not 1 <= page_size <= 100 or page > 1_000_000_000:
            return error("Page must be positive and page_size must be between 1 and 100.")
        q = request.args.get("q", "").strip()
        if len(q) > 200:
            return error("Search must be 200 characters or fewer.")
        conditions = []
        params = []
        if q:
            escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            conditions.append("(title LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\')")
            params.extend([f"%{escaped}%", f"%{escaped}%"])
        if request.args.get("mine") == "true":
            user = current_user()
            if user is None:
                return error("Please sign in to view your tracks.", 401)
            conditions.append("tracks.user_id = ?")
            params.append(user["id"])
        where = " WHERE " + " AND ".join(conditions) if conditions else ""
        order = "play_count DESC, tracks.created_at DESC, tracks.id DESC" if request.args.get("sort") == "popular" else "tracks.created_at DESC, tracks.id DESC"
        db = database()
        total = db.execute("SELECT COUNT(*) FROM tracks" + where, params).fetchone()[0]
        items = db.execute(TRACK_SELECT + where + " ORDER BY " + order + " LIMIT ? OFFSET ?", [*params, page_size, (page - 1) * page_size]).fetchall()
        return {"items": [dict(item) for item in items], "total": total, "page": page, "page_size": page_size}

    @app.get("/api/stats")
    def stats():
        row = database().execute(
            "SELECT COUNT(*) AS tracks, COUNT(DISTINCT artist COLLATE NOCASE) AS artists, "
            "COALESCE(SUM(play_count), 0) AS plays, COALESCE(SUM(duration), 0) AS duration FROM tracks"
        ).fetchone()
        return dict(row)

    @app.post("/api/tracks")
    @authenticated
    def add_track():
        body = json_body()
        if body is None:
            return error("Send a JSON object with the track details.")
        fields = {}
        values = {}
        for field, limit in (("title", 200), ("artist", 200), ("url", 2048)):
            value = body.get(field)
            if not isinstance(value, str) or not value.strip():
                fields[field] = f"Enter the track's {field if field != 'url' else 'audio URL'}."
            elif len(value.strip()) > limit:
                fields[field] = f"Use {limit} characters or fewer."
            else:
                values[field] = value.strip()
        if "url" in values:
            try:
                parsed = urlsplit(values["url"])
                valid = parsed.scheme.lower() in ("http", "https") and parsed.hostname and not any(char.isspace() for char in values["url"])
                parsed.port
            except ValueError:
                valid = False
            if not valid:
                fields["url"] = "Use a valid http:// or https:// audio URL."
        duration = body.get("duration")
        if duration is not None and (isinstance(duration, bool) or not isinstance(duration, (int, float)) or duration < 0 or duration > 604800 or not math.isfinite(duration)):
            fields["duration"] = "Enter a duration in seconds between 0 and 604800, or leave it blank."
        if fields:
            return error("Check the highlighted fields.", fields=fields)
        db = database()
        with db:
            cursor = db.execute(
                "INSERT INTO tracks (title, artist, url, duration, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?)",
                (values["title"], values["artist"], values["url"], duration, datetime.now(timezone.utc).isoformat(), g.user["id"]),
            )
        return dict(db.execute(TRACK_SELECT + " WHERE tracks.id = ?", (cursor.lastrowid,)).fetchone()), 201

    @app.get("/api/tracks/<int:track_id>")
    def get_track(track_id):
        track = database().execute(TRACK_SELECT + " WHERE tracks.id = ?", (track_id,)).fetchone()
        return dict(track) if track else error("This track could not be found.", 404)

    @app.delete("/api/tracks/<int:track_id>")
    @authenticated
    def delete_track(track_id):
        db = database()
        track = db.execute("SELECT user_id FROM tracks WHERE id = ?", (track_id,)).fetchone()
        if track is None:
            return error("This track could not be found.", 404)
        if track["user_id"] != g.user["id"]:
            return error("You can only delete tracks you added.", 403)
        with db:
            db.execute("DELETE FROM tracks WHERE id = ?", (track_id,))
        return "", 204

    @app.post("/api/tracks/<int:track_id>/plays")
    def add_play(track_id):
        db = database()
        with db:
            cursor = db.execute("UPDATE tracks SET play_count = play_count + 1 WHERE id = ?", (track_id,))
            if cursor.rowcount == 0:
                return error("This track could not be found.", 404)
            track = db.execute(TRACK_SELECT + " WHERE tracks.id = ?", (track_id,)).fetchone()
        return dict(track)

    @app.errorhandler(HTTPException)
    def http_error(exc):
        if request.path.startswith("/api"):
            return error(exc.description, exc.code)
        return exc

    @app.after_request
    def security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            return error("API endpoint not found.", 404)
        resolved = (DIST / path).resolve()
        if resolved.is_relative_to(DIST) and resolved.is_file():
            return send_from_directory(DIST, path)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
