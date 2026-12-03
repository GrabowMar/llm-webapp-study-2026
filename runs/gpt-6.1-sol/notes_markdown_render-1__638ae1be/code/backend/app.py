import hashlib
import os
import secrets
import sqlite3
import time
from datetime import UTC, datetime
from functools import wraps
from pathlib import Path
from uuid import uuid4

import bleach
import markdown
from flask import Flask, Response, abort, current_app, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
NOTE_QUERY = """
    SELECT notes.*, users.username AS author
    FROM notes JOIN users ON users.id = notes.user_id
"""


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"], timeout=20)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def authenticated(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        authorization = request.headers.get("Authorization", "")
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token:
            abort(401, description="Please sign in to continue.")
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        user = get_db().execute(
            """SELECT users.id, users.username FROM sessions
            JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = ? AND sessions.expires_at > ?""",
            (token_hash, time.time()),
        ).fetchone()
        if user is None:
            abort(401, description="Your session has expired. Please sign in again.")
        g.user = user
        g.token_hash = token_hash
        return view(*args, **kwargs)

    return wrapped


def json_body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, description="Send a JSON object.")
    return data


def credentials():
    data = json_body()
    username, password = data.get("username"), data.get("password")
    if not isinstance(username, str) or not 1 <= len(username.strip()) <= 64:
        abort(400, description="Username must be between 1 and 64 characters.")
    if any(ord(character) < 32 for character in username):
        abort(400, description="Username contains an invalid character.")
    if not isinstance(password, str) or not 1 <= len(password) <= 1024:
        abort(400, description="Password must be between 1 and 1024 characters.")
    return username.strip(), password


def note_data(data):
    unknown = set(data) - {"title", "body", "published"}
    if unknown:
        abort(400, description="Only title, body, and published can be changed.")
    for field, maximum in (("title", 300), ("body", 1_000_000)):
        if field in data and (
            not isinstance(data[field], str) or len(data[field]) > maximum
        ):
            abort(400, description=f"{field.capitalize()} must be text, up to {maximum} characters.")
    if "published" in data and not isinstance(data["published"], bool):
        abort(400, description="Published must be true or false.")
    return data


def serialize_note(row):
    return {
        "id": row["id"],
        "title": row["title"],
        "body": row["body"],
        "published": bool(row["published"]),
        "updated_at": row["updated_at"],
        "author": row["author"],
    }


def own_note(note_id):
    row = get_db().execute(
        NOTE_QUERY + " WHERE notes.id = ? AND notes.user_id = ?",
        (note_id, g.user["id"]),
    ).fetchone()
    if row is None:
        abort(404, description="This note could not be found.")
    return row


def public_note(note_id):
    row = get_db().execute(
        NOTE_QUERY + " WHERE notes.id = ? AND notes.published = 1", (note_id,)
    ).fetchone()
    if row is None:
        abort(404, description="This note is private or no longer available.")
    return row


def render_markdown(body):
    rendered = markdown.markdown(body, extensions=["fenced_code", "tables", "sane_lists"])
    clean = bleach.clean(
        rendered,
        tags={
            "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "strong",
            "em", "del", "blockquote", "ul", "ol", "li", "pre", "code", "a",
            "img", "table", "thead", "tbody", "tr", "th", "td",
        },
        attributes={
            "a": ["href", "title"],
            "img": ["src", "alt", "title"],
            "code": ["class"],
            "ol": ["start"],
        },
        protocols={"http", "https", "mailto"},
        strip=True,
    )
    return Response(clean, content_type="text/html; charset=utf-8")


def timestamp():
    return datetime.now(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=str(Path(os.environ.get("DATA_DIR", "./data")) / "notes.sqlite3"),
        MAX_CONTENT_LENGTH=2_000_000,
    )
    if config:
        app.config.update(config)
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    with app.app_context():
        db = get_db()
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                body TEXT NOT NULL DEFAULT '',
                published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS notes_owner_updated ON notes(user_id, updated_at DESC);
        """)
        db.close()
        g.pop("db", None)

    @app.teardown_appcontext
    def close_db(_error):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.errorhandler(HTTPException)
    def api_error(error):
        return {"error": error.description}, error.code

    @app.after_request
    def security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' https: http: data:; font-src 'self'; connect-src 'self'; "
            "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
        )
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        username, password = credentials()
        db = get_db()
        try:
            db.execute(
                "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                (username, generate_password_hash(password)),
            )
            db.commit()
        except sqlite3.IntegrityError:
            db.rollback()
            abort(409, description="That username is already taken. Try another one.")
        return {"username": username}, 201

    @app.post("/api/auth/login")
    def login():
        username, password = credentials()
        db = get_db()
        user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        if user is None or not check_password_hash(user["password_hash"], password):
            abort(401, description="The username or password is incorrect.")
        token = secrets.token_urlsafe(32)
        db.execute("DELETE FROM sessions WHERE expires_at <= ?", (time.time(),))
        db.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (hashlib.sha256(token.encode()).hexdigest(), user["id"], time.time() + 30 * 86400),
        )
        db.commit()
        return {"token": token}

    @app.get("/api/auth/me")
    @authenticated
    def me():
        return {"username": g.user["username"]}

    @app.post("/api/auth/logout")
    @authenticated
    def logout():
        db = get_db()
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (g.token_hash,))
        db.commit()
        return "", 204

    @app.get("/api/notes")
    @authenticated
    def list_notes():
        rows = get_db().execute(
            "SELECT id, title, published, updated_at FROM notes WHERE user_id = ? ORDER BY updated_at DESC, id DESC",
            (g.user["id"],),
        ).fetchall()
        return {"items": [{**dict(row), "published": bool(row["published"])} for row in rows]}

    @app.post("/api/notes")
    @authenticated
    def add_note():
        data = note_data(json_body())
        note_id = uuid4().hex
        db = get_db()
        db.execute(
            "INSERT INTO notes (id, user_id, title, body, published, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (note_id, g.user["id"], data.get("title", "Untitled note"), data.get("body", ""), data.get("published", False), timestamp()),
        )
        db.commit()
        return serialize_note(own_note(note_id)), 201

    @app.get("/api/notes/<note_id>")
    @authenticated
    def get_note(note_id):
        return serialize_note(own_note(note_id))

    @app.patch("/api/notes/<note_id>")
    @authenticated
    def update_note(note_id):
        existing = own_note(note_id)
        data = note_data(json_body())
        if data:
            db = get_db()
            db.execute(
                "UPDATE notes SET title = ?, body = ?, published = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                (data.get("title", existing["title"]), data.get("body", existing["body"]), data.get("published", bool(existing["published"])), timestamp(), note_id, g.user["id"]),
            )
            db.commit()
        return serialize_note(own_note(note_id))

    @app.delete("/api/notes/<note_id>")
    @authenticated
    def delete_note(note_id):
        own_note(note_id)
        db = get_db()
        db.execute("DELETE FROM notes WHERE id = ? AND user_id = ?", (note_id, g.user["id"]))
        db.commit()
        return "", 204

    @app.get("/api/notes/<note_id>/html")
    @authenticated
    def note_html(note_id):
        return render_markdown(own_note(note_id)["body"])

    @app.post("/api/preview")
    def preview():
        data = json_body()
        body = data.get("body")
        if not isinstance(body, str) or len(body) > 1_000_000:
            abort(400, description="Body must be text, up to 1000000 characters.")
        return render_markdown(body)

    @app.get("/api/public/notes/<note_id>")
    def public_metadata(note_id):
        row = public_note(note_id)
        return {key: value for key, value in serialize_note(row).items() if key != "body"}

    @app.get("/api/public/notes/<note_id>/html")
    def public_html(note_id):
        return render_markdown(public_note(note_id)["body"])

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            abort(404, description="API endpoint not found.")
        if (DIST / path).is_file():
            return send_from_directory(DIST, path)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
