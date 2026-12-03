import hashlib
import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta
from functools import wraps
from pathlib import Path

from flask import Flask, g, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
STATUSES = ("todo", "in_progress", "done")
PRIORITIES = ("low", "medium", "high")


def timestamp():
    return datetime.now(UTC).isoformat(timespec="microseconds")


def database():
    if "db" not in g:
        from flask import current_app

        g.db = sqlite3.connect(current_app.config["DATABASE"], timeout=30)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def error(message, status=400, fields=None):
    body = {"error": message}
    if fields:
        body["errors"] = fields
    return jsonify(body), status


def authenticated(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        parts = header.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return error("Please sign in to change the board.", 401)
        token_hash = hashlib.sha256(parts[1].encode()).hexdigest()
        user = database().execute(
            "SELECT users.id, users.username FROM sessions JOIN users "
            "ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?",
            (token_hash, timestamp()),
        ).fetchone()
        if user is None:
            return error("Your session has expired. Please sign in again.", 401)
        g.user = user
        g.token_hash = token_hash
        return view(*args, **kwargs)

    return wrapped


def json_body():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None


def validate_task(body, creating=False):
    errors = {}
    allowed = {"title", "description", "status", "priority"}
    if not creating:
        allowed.add("position")
    for field in body.keys() - allowed:
        errors[field] = "This field cannot be changed."
    if creating or "title" in body:
        title = body.get("title")
        if not isinstance(title, str) or not title.strip():
            errors["title"] = "Give your task a title."
        elif len(title.strip()) > 200:
            errors["title"] = "Keep the title to 200 characters or fewer."
    if "description" in body:
        if not isinstance(body["description"], str):
            errors["description"] = "Description must be text."
        elif len(body["description"]) > 5000:
            errors["description"] = "Keep the description to 5,000 characters or fewer."
    if "status" in body and body["status"] not in STATUSES:
        errors["status"] = "Choose todo, in_progress, or done."
    if "priority" in body and body["priority"] not in PRIORITIES:
        errors["priority"] = "Choose low, medium, or high."
    if "position" in body and (type(body["position"]) is not int or body["position"] < 1):
        errors["position"] = "Position must be a positive integer."
    return errors


def column_ids(db, status, excluding=None):
    return [
        row["id"]
        for row in db.execute(
            "SELECT id FROM tasks WHERE status = ? ORDER BY position", (status,)
        )
        if row["id"] != excluding
    ]


def arrange_column(db, status, ids, now):
    for position, task_id in enumerate(ids, 1):
        db.execute(
            "UPDATE tasks SET status = ?, position = ?, updated_at = ? "
            "WHERE id = ? AND (status != ? OR position != ?)",
            (status, position, now, task_id, status, position),
        )


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=os.environ.get("KANBAN_DATABASE", str(Path.cwd() / "data" / "board.sqlite3")),
        MAX_CONTENT_LENGTH=64 * 1024,
    )
    if config:
        app.config.update(config)
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(app.config["DATABASE"], timeout=30)) as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL CHECK(status IN ('todo', 'in_progress', 'done')),
                priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high')),
                position INTEGER NOT NULL CHECK(position > 0),
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS tasks_column ON tasks(status, position);
            """
        )

    @app.teardown_appcontext
    def close_database(exception=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.errorhandler(HTTPException)
    def http_error(exception):
        if request.path.startswith("/api"):
            return error(exception.description, exception.code)
        return exception

    @app.after_request
    def response_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        body = json_body()
        if body is None:
            return error("Send a JSON object with a username and password.")
        fields = {}
        username = body.get("username")
        password = body.get("password")
        if not isinstance(username, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{3,32}", username):
            fields["username"] = "Use 3–32 letters, numbers, dots, underscores, or hyphens."
        if not isinstance(password, str) or not 8 <= len(password) <= 128:
            fields["password"] = "Use a password between 8 and 128 characters."
        if fields:
            return error("Check your account details.", fields=fields)
        db = database()
        try:
            with db:
                db.execute(
                    "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                    (username, generate_password_hash(password)),
                )
        except sqlite3.IntegrityError:
            return error("That username is already taken.", 409, {"username": "That username is already taken."})
        return {"username": username}, 201

    @app.post("/api/auth/login")
    def login():
        body = json_body()
        if body is None:
            return error("Send a JSON object with a username and password.")
        username, password = body.get("username"), body.get("password")
        fields = {}
        if not isinstance(username, str) or not username.strip() or len(username) > 32:
            fields["username"] = "Enter your username."
        if not isinstance(password, str) or not password or len(password) > 128:
            fields["password"] = "Enter your password."
        if fields:
            return error("Check your account details.", fields=fields)
        db = database()
        user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        if user is None or not check_password_hash(user["password_hash"], password):
            return error("The username or password is incorrect.", 401)
        token = secrets.token_urlsafe(32)
        expires_at = (datetime.now(UTC) + timedelta(days=30)).isoformat()
        with db:
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (timestamp(),))
            db.execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (hashlib.sha256(token.encode()).hexdigest(), user["id"], expires_at),
            )
        return {"token": token}

    @app.get("/api/auth/me")
    @authenticated
    def me():
        return {"username": g.user["username"]}

    @app.post("/api/auth/logout")
    @authenticated
    def logout():
        db = database()
        with db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (g.token_hash,))
        return "", 204

    @app.get("/api/tasks")
    def list_tasks():
        clauses, parameters, fields = [], [], {}
        for field, choices in (("status", STATUSES), ("priority", PRIORITIES)):
            value = request.args.get(field)
            if value is not None:
                if value not in choices:
                    fields[field] = f"Choose one of: {', '.join(choices)}."
                else:
                    clauses.append(f"{field} = ?")
                    parameters.append(value)
        if fields:
            return error("Check your filters.", fields=fields)
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        rows = database().execute(
            "SELECT * FROM tasks" + where
            + " ORDER BY CASE status WHEN 'todo' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, position",
            parameters,
        ).fetchall()
        items = [dict(row) for row in rows]
        counts = {status: sum(item["status"] == status for item in items) for status in STATUSES}
        return {"items": items, "total": len(items), "counts": counts}

    @app.post("/api/tasks")
    @authenticated
    def create_task():
        body = json_body()
        if body is None:
            return error("Send a JSON object with your task details.")
        fields = validate_task(body, creating=True)
        if fields:
            return error("Check your task details.", fields=fields)
        db = database()
        with db:
            db.execute("BEGIN IMMEDIATE")
            status = body.get("status", "todo")
            position = len(column_ids(db, status)) + 1
            cursor = db.execute(
                "INSERT INTO tasks (title, description, status, priority, position, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (body["title"].strip(), body.get("description", ""), status,
                 body.get("priority", "medium"), position, timestamp()),
            )
            task = dict(db.execute("SELECT * FROM tasks WHERE id = ?", (cursor.lastrowid,)).fetchone())
        return task, 201

    @app.get("/api/tasks/<int:task_id>")
    def get_task(task_id):
        task = database().execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if task is None:
            return error("This task no longer exists.", 404)
        return dict(task)

    @app.patch("/api/tasks/<int:task_id>")
    @authenticated
    def update_task(task_id):
        body = json_body()
        if body is None:
            return error("Send a JSON object with the fields to change.")
        fields = validate_task(body)
        if fields:
            return error("Check your task details.", fields=fields)
        db = database()
        with db:
            db.execute("BEGIN IMMEDIATE")
            current = db.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if current is None:
                return error("This task no longer exists.", 404)
            status = body.get("status", current["status"])
            ids = column_ids(db, status, task_id)
            position = body.get("position", len(ids) + 1 if status != current["status"] else current["position"])
            if position > len(ids) + 1:
                return error("Check your task details.", fields={"position": f"Position must be between 1 and {len(ids) + 1}."})
            if not body:
                return dict(current)
            now = timestamp()
            if status != current["status"]:
                arrange_column(db, current["status"], column_ids(db, current["status"], task_id), now)
            ids.insert(position - 1, task_id)
            arrange_column(db, status, ids, now)
            db.execute(
                "UPDATE tasks SET title = ?, description = ?, priority = ?, updated_at = ? WHERE id = ?",
                (body.get("title", current["title"]).strip(), body.get("description", current["description"]),
                 body.get("priority", current["priority"]), now, task_id),
            )
            task = dict(db.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone())
        return task

    @app.delete("/api/tasks/<int:task_id>")
    @authenticated
    def delete_task(task_id):
        db = database()
        with db:
            db.execute("BEGIN IMMEDIATE")
            task = db.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if task is None:
                return error("This task no longer exists.", 404)
            db.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
            arrange_column(db, task["status"], column_ids(db, task["status"]), timestamp())
        return "", 204

    @app.get("/api")
    @app.get("/api/<path:path>")
    def api_not_found(path=""):
        return error("API endpoint not found.", 404)

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if (DIST / path).is_file():
            return send_from_directory(DIST, path)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
