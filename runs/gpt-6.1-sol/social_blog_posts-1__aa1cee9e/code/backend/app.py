import hashlib
import json
import os
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from functools import wraps
from pathlib import Path

from flask import Flask, g, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
POST_QUERY = "SELECT posts.*, users.username AS author FROM posts JOIN users ON users.id = posts.author_id"


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=str(Path.cwd() / "data" / "blog.sqlite3"),
        ADMIN_PASSWORD=os.environ.get("ADMIN_PASSWORD", ""),
        MAX_CONTENT_LENGTH=1024 * 1024,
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
    def close_database(error=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    with app.app_context():
        db = database()
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS posts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                author_id INTEGER NOT NULL REFERENCES users(id),
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                tags TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                taken_down INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS posts_created ON posts(taken_down, created_at DESC, id DESC);
            CREATE INDEX IF NOT EXISTS posts_author ON posts(author_id);
        """)
        db.execute("INSERT OR IGNORE INTO users (username) VALUES ('admin')")
        admin = db.execute("SELECT * FROM users WHERE username = 'admin'").fetchone()
        password = app.config["ADMIN_PASSWORD"]
        unchanged = password and admin["password_hash"] and check_password_hash(admin["password_hash"], password)
        if not unchanged:
            db.execute("DELETE FROM sessions WHERE user_id = ?", (admin["id"],))
            db.execute(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                (generate_password_hash(password) if password else None, admin["id"]),
            )
        db.commit()

    def error(message, status=400, fields=None):
        body = {"error": message}
        if fields:
            body["errors"] = fields
        return jsonify(body), status

    @app.errorhandler(HTTPException)
    def http_error(exception):
        if request.path.startswith("/api"):
            return error(exception.description, exception.code)
        return exception

    @app.after_request
    def security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'"
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.before_request
    def identify_user():
        g.user = None
        g.token_hash = None
        header = request.headers.get("Authorization", "").split()
        if len(header) == 2 and header[0].lower() == "bearer":
            token_hash = hashlib.sha256(header[1].encode()).hexdigest()
            g.user = database().execute(
                "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?",
                (token_hash, timestamp()),
            ).fetchone()
            g.token_hash = token_hash

    def signed_in(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            if g.user is None:
                return error("Please sign in to continue.", 401)
            return function(*args, **kwargs)
        return wrapped

    def is_admin():
        return g.user is not None and g.user["username"] == "admin"

    def admin_only(function):
        @wraps(function)
        @signed_in
        def wrapped(*args, **kwargs):
            if not is_admin():
                return error("Only the admin can moderate posts.", 403)
            return function(*args, **kwargs)
        return wrapped

    def json_body():
        body = request.get_json(silent=True)
        return body if isinstance(body, dict) else None

    def credentials(body):
        fields = {}
        username = body.get("username")
        password = body.get("password")
        if not isinstance(username, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,40}", username):
            fields["username"] = "Use 1–40 letters, numbers, dots, underscores or hyphens."
        if not isinstance(password, str) or not 1 <= len(password) <= 256:
            fields["password"] = "Enter a password between 1 and 256 characters."
        return fields

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        body = json_body()
        if body is None:
            return error("Send a JSON object with a username and password.")
        fields = credentials(body)
        if fields:
            return error("Check the highlighted fields.", fields=fields)
        if body["username"].lower() == "admin":
            return error("This username is reserved.", 409, {"username": "Choose a different username."})
        db = database()
        try:
            with db:
                cursor = db.execute(
                    "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                    (body["username"], generate_password_hash(body["password"])),
                )
        except sqlite3.IntegrityError:
            return error("This username is already taken.", 409, {"username": "Choose a different username."})
        return {"id": cursor.lastrowid, "username": body["username"]}, 201

    @app.post("/api/auth/login")
    def login():
        body = json_body()
        if body is None:
            return error("Send a JSON object with a username and password.")
        fields = credentials(body)
        if fields:
            return error("Check the highlighted fields.", fields=fields)
        user = database().execute("SELECT * FROM users WHERE username = ?", (body["username"],)).fetchone()
        if user is None or not user["password_hash"] or not check_password_hash(user["password_hash"], body["password"]):
            return error("Incorrect username or password.", 401)
        token = secrets.token_urlsafe(48)
        db = database()
        with db:
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (timestamp(),))
            db.execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (hashlib.sha256(token.encode()).hexdigest(), user["id"], (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(timespec="microseconds")),
            )
        return {"token": token}

    @app.get("/api/auth/me")
    @signed_in
    def me():
        return {"id": g.user["id"], "username": g.user["username"], "is_admin": is_admin()}

    @app.post("/api/auth/logout")
    @signed_in
    def logout():
        db = database()
        with db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (g.token_hash,))
        return "", 204

    def serialize(post):
        result = {
            "id": post["id"],
            "title": post["title"],
            "content": post["content"],
            "tags": json.loads(post["tags"]),
            "created_at": post["created_at"],
            "updated_at": post["updated_at"],
            "author": post["author"],
            "excerpt": re.sub(r"[\r\n]+", " ", post["content"][:200]),
        }
        if is_admin():
            result["taken_down"] = bool(post["taken_down"])
        return result

    def find_post(post_id):
        post = database().execute(POST_QUERY + " WHERE posts.id = ?", (post_id,)).fetchone()
        if post is None or (post["taken_down"] and not is_admin()):
            return None
        return post

    def updated_timestamp(post):
        return max(timestamp(), (datetime.fromisoformat(post["updated_at"]) + timedelta(microseconds=1)).isoformat(timespec="microseconds"))

    def post_fields(body):
        fields = {}
        title, content, tags = body.get("title"), body.get("content"), body.get("tags", [])
        if not isinstance(title, str) or not title.strip() or len(title.strip()) > 200:
            fields["title"] = "Enter a title between 1 and 200 characters."
        if not isinstance(content, str) or not content.strip() or len(content) > 100000:
            fields["content"] = "Write some content, up to 100,000 characters."
        if not isinstance(tags, list) or len(tags) > 20 or any(not isinstance(tag, str) or not 1 <= len(tag.strip()) <= 40 for tag in tags):
            fields["tags"] = "Use up to 20 tags, each between 1 and 40 characters."
        if fields:
            return None, fields
        return (title.strip(), content, json.dumps(list(dict.fromkeys(tag.strip().lower() for tag in tags)))), None

    def paged_posts(moderation=False):
        try:
            page = int(request.args.get("page", "1"))
            page_size = int(request.args.get("page_size", "9"))
            if page < 1 or not 1 <= page_size <= 100:
                raise ValueError
        except ValueError:
            return error("Page must be a positive integer; page_size must be between 1 and 100.")
        conditions, values = ["posts.taken_down = ?"], [1 if moderation else 0]
        q = request.args.get("q", "").strip()
        tag = request.args.get("tag", "").strip().lower()
        author = request.args.get("author", "").strip()
        if q:
            conditions.append("(instr(lower(posts.title), lower(?)) > 0 OR instr(lower(posts.content), lower(?)) > 0)")
            values.extend([q, q])
        if tag:
            conditions.append("EXISTS (SELECT 1 FROM json_each(posts.tags) WHERE value = ?)")
            values.append(tag)
        if author:
            conditions.append("users.username = ?")
            values.append(author)
        filtered = POST_QUERY + " WHERE " + " AND ".join(conditions)
        db = database()
        total = db.execute("SELECT COUNT(*) FROM (" + filtered + ")", values).fetchone()[0]
        posts = db.execute(filtered + " ORDER BY posts.created_at DESC, posts.id DESC LIMIT ? OFFSET ?", [*values, page_size, (page - 1) * page_size]).fetchall()
        return {"items": [serialize(post) for post in posts], "total": total, "page": page, "page_size": page_size}

    @app.get("/api/posts")
    def list_posts():
        return paged_posts()

    @app.get("/api/admin/posts")
    @admin_only
    def hidden_posts():
        return paged_posts(moderation=True)

    @app.get("/api/filters")
    def filters():
        db = database()
        tags = db.execute("SELECT DISTINCT value FROM posts, json_each(posts.tags) WHERE taken_down = 0 ORDER BY value").fetchall()
        authors = db.execute("SELECT DISTINCT username FROM users JOIN posts ON users.id = posts.author_id WHERE taken_down = 0 ORDER BY username COLLATE NOCASE").fetchall()
        return {"tags": [row[0] for row in tags], "authors": [row[0] for row in authors]}

    @app.post("/api/posts")
    @signed_in
    def publish():
        body = json_body()
        if body is None:
            return error("Send a JSON object with a title, content and optional tags.")
        values, fields = post_fields(body)
        if fields:
            return error("Check the highlighted fields.", fields=fields)
        now = timestamp()
        db = database()
        with db:
            cursor = db.execute(
                "INSERT INTO posts (title, content, tags, author_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                (*values, g.user["id"], now, now),
            )
        return serialize(find_post(cursor.lastrowid)), 201

    @app.get("/api/posts/<int:post_id>")
    def read_post(post_id):
        post = find_post(post_id)
        if post is None:
            return error("This story couldn't be found.", 404)
        return serialize(post)

    @app.put("/api/posts/<int:post_id>")
    @signed_in
    def update_post(post_id):
        post = find_post(post_id)
        if post is None:
            return error("This story couldn't be found.", 404)
        if post["author_id"] != g.user["id"]:
            return error("You can only edit your own stories.", 403)
        body = json_body()
        if body is None:
            return error("Send a JSON object with a title, content and optional tags.")
        values, fields = post_fields(body)
        if fields:
            return error("Check the highlighted fields.", fields=fields)
        now = updated_timestamp(post)
        db = database()
        with db:
            db.execute("UPDATE posts SET title = ?, content = ?, tags = ?, updated_at = ? WHERE id = ?", (*values, now, post_id))
        return serialize(find_post(post_id))

    @app.delete("/api/posts/<int:post_id>")
    @signed_in
    def delete_post(post_id):
        post = find_post(post_id)
        if post is None:
            return error("This story couldn't be found.", 404)
        if post["author_id"] != g.user["id"]:
            return error("You can only delete your own stories.", 403)
        db = database()
        with db:
            db.execute("DELETE FROM posts WHERE id = ?", (post_id,))
        return "", 204

    @app.post("/api/admin/posts/<int:post_id>/toggle")
    @admin_only
    def toggle_post(post_id):
        post = find_post(post_id)
        if post is None:
            return error("This story couldn't be found.", 404)
        db = database()
        with db:
            db.execute("UPDATE posts SET taken_down = 1 - taken_down, updated_at = ? WHERE id = ?", (updated_timestamp(post), post_id))
        return serialize(find_post(post_id))

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            return error("API endpoint not found.", 404)
        if (DIST / path).is_file():
            return send_from_directory(DIST, path)
        if Path(path).suffix:
            return error("File not found.", 404)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
