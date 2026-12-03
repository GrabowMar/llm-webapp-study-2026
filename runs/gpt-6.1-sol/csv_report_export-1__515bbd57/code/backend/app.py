import csv
import hashlib
import io
import os
import re
import secrets
import sqlite3
import time
from contextlib import closing
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from functools import wraps
from pathlib import Path

from flask import Flask, Response, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    hours TEXT NOT NULL,
    date TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_user_date ON entries(user_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS entries_user_project ON entries(user_id, project);
"""


class ValidationError(Exception):
    def __init__(self, errors):
        self.errors = errors


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=os.environ.get("DATABASE_PATH", "data/timesheet.sqlite3"),
        MAX_CONTENT_LENGTH=128 * 1024,
    )
    if config:
        app.config.update(config)
    dummy_password_hash = generate_password_hash(secrets.token_hex(16))
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(app.config["DATABASE"], timeout=30)) as connection:
        connection.execute("PRAGMA journal_mode=WAL")
        connection.executescript(SCHEMA)

    def db():
        if "db" not in g:
            g.db = sqlite3.connect(app.config["DATABASE"], timeout=30)
            g.db.row_factory = sqlite3.Row
            g.db.execute("PRAGMA foreign_keys=ON")
        return g.db

    @app.teardown_appcontext
    def close_db(error=None):
        connection = g.pop("db", None)
        if connection is not None:
            connection.close()

    @app.errorhandler(ValidationError)
    def validation_error(error):
        return {"error": "Please check the highlighted fields.", "errors": error.errors}, 400

    @app.errorhandler(HTTPException)
    def http_error(error):
        return {"error": error.description}, error.code

    @app.after_request
    def security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["X-Frame-Options"] = "DENY"
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    def authenticated(handler):
        @wraps(handler)
        def wrapped(*args, **kwargs):
            scheme, _, token = request.headers.get("Authorization", "").partition(" ")
            if scheme.lower() != "bearer" or not token or len(token) > 256:
                return {"error": "Please sign in to continue."}, 401
            g.token_hash = hashlib.sha256(token.encode()).hexdigest()
            user = db().execute(
                "SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id "
                "WHERE token_hash = ? AND expires_at > ?",
                (g.token_hash, int(time.time())),
            ).fetchone()
            if user is None:
                return {"error": "Your session has expired. Please sign in again."}, 401
            g.user = user
            return handler(*args, **kwargs)

        return wrapped

    def json_body():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValidationError({"body": "Send a JSON object."})
        return body

    def credentials():
        body = json_body()
        errors = {}
        username = body.get("username")
        password = body.get("password")
        if not isinstance(username, str) or not 1 <= len(username.strip()) <= 64:
            errors["username"] = "Use a username between 1 and 64 characters."
        elif any(ord(character) < 32 for character in username):
            errors["username"] = "Username cannot contain control characters."
        if not isinstance(password, str) or not 8 <= len(password) <= 256:
            errors["password"] = "Use a password between 8 and 256 characters."
        if errors:
            raise ValidationError(errors)
        return username.strip(), password

    def valid_date(value):
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            return False
        try:
            date.fromisoformat(value)
            return True
        except ValueError:
            return False

    def entry_values(body, partial=False):
        errors = {}
        values = {}
        unknown = set(body) - {"project", "description", "hours", "date"}
        if unknown:
            errors["body"] = "Unknown fields: " + ", ".join(sorted(unknown))
        for field in ("project", "description", "hours", "date"):
            if field not in body:
                if partial:
                    continue
                if field == "description":
                    values[field] = ""
                    continue
                errors[field] = f"{field.capitalize()} is required."
                continue
            value = body[field]
            if field == "project":
                if not isinstance(value, str) or not value.strip() or len(value) > 200:
                    errors[field] = "Enter a project name (up to 200 characters)."
                elif "\x00" in value:
                    errors[field] = "Project cannot contain a null character."
                else:
                    values[field] = value
            elif field == "description":
                if not isinstance(value, str) or len(value) > 5000 or "\x00" in value:
                    errors[field] = "Enter a description up to 5,000 characters, without null characters."
                else:
                    values[field] = value
            elif field == "date":
                if not valid_date(value):
                    errors[field] = "Enter a valid date in YYYY-MM-DD format."
                else:
                    values[field] = value
            else:
                try:
                    if isinstance(value, bool) or not isinstance(value, (str, int, float)):
                        raise InvalidOperation
                    hours = Decimal(str(value))
                    if not hours.is_finite() or not 0 < hours <= 24 or float(hours) == 0:
                        raise InvalidOperation
                    values[field] = str(hours)
                except (InvalidOperation, ValueError):
                    errors[field] = "Hours must be a number greater than 0 and no more than 24."
        if errors:
            raise ValidationError(errors)
        return values

    def filters(include_project=True):
        clauses = ["user_id = ?"]
        params = [g.user["id"]]
        errors = {}
        for field, operator in (("start_date", ">="), ("end_date", "<=")):
            value = request.args.get(field)
            if value is not None:
                if not valid_date(value):
                    errors[field] = "Enter a valid date in YYYY-MM-DD format."
                else:
                    clauses.append(f"date {operator} ?")
                    params.append(value)
        start = request.args.get("start_date")
        end = request.args.get("end_date")
        if not errors and start and end and start > end:
            errors["end_date"] = "End date must be on or after the start date."
        if include_project and "project" in request.args:
            clauses.append("project = ?")
            params.append(request.args["project"])
        if errors:
            raise ValidationError(errors)
        return " AND ".join(clauses), params

    def serialize(row):
        result = {key: row[key] for key in ("id", "project", "description", "hours", "date", "created_at")}
        result["hours"] = float(result["hours"])
        return result

    def summary(where, params):
        totals = {}
        for row in db().execute(f"SELECT project, hours FROM entries WHERE {where} ORDER BY project", params):
            totals[row["project"]] = totals.get(row["project"], Decimal(0)) + Decimal(row["hours"])
        return [{"project": project, "hours": float(hours)} for project, hours in totals.items()]

    def spreadsheet_text(value):
        candidate = re.sub(r"^[\s\x00-\x1f\ufeff]+", "", value).rstrip()
        formula_like = candidate.startswith(("=", "+", "-", "@", "＝", "＋", "－", "＠", "'"))
        control_prefix = bool(value and ord(value[0]) < 32)
        coerced_text = candidate.upper() in {"TRUE", "FALSE"} or bool(
            re.fullmatch(r"[\d,.]+(?:[Ee][+-]?\d+)?%?", candidate)
            or re.fullmatch(r"\d{1,4}[-/:]\d{1,2}(?:[-/:]\d{1,4})?(?:[ T].*)?", candidate)
        )
        if formula_like or control_prefix or coerced_text:
            return "'" + value
        return value

    def csv_response(header, rows, filename):
        output = io.StringIO(newline="")
        writer = csv.writer(output, lineterminator="\r\n")
        writer.writerow(header)
        writer.writerows(rows)
        return Response(
            output.getvalue().encode("utf-8"),
            content_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        username, password = credentials()
        try:
            db().execute(
                "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                (username, generate_password_hash(password)),
            )
            db().commit()
        except sqlite3.IntegrityError:
            db().rollback()
            return {"error": "That username is already taken.", "errors": {"username": "That username is already taken."}}, 409
        return {"username": username}, 201

    @app.post("/api/auth/login")
    def login():
        username, password = credentials()
        user = db().execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        password_matches = check_password_hash(user["password_hash"] if user else dummy_password_hash, password)
        if user is None or not password_matches:
            return {"error": "Incorrect username or password."}, 401
        token = secrets.token_urlsafe(32)
        db().execute("DELETE FROM sessions WHERE expires_at <= ?", (int(time.time()),))
        db().execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (hashlib.sha256(token.encode()).hexdigest(), user["id"], int(time.time()) + 30 * 86400),
        )
        db().commit()
        return {"token": token}

    @app.get("/api/auth/me")
    @authenticated
    def me():
        return {"username": g.user["username"]}

    @app.post("/api/auth/logout")
    @authenticated
    def logout():
        db().execute("DELETE FROM sessions WHERE token_hash = ?", (g.token_hash,))
        db().commit()
        return "", 204

    @app.get("/api/entries")
    @authenticated
    def list_entries():
        where, params = filters()
        paging = {}
        errors = {}
        for field, default, maximum in (("page", 1, 1_000_000), ("page_size", 10, 100)):
            value = request.args.get(field, str(default))
            if not re.fullmatch(r"[0-9]{1,7}", value) or not 1 <= int(value) <= maximum:
                errors[field] = f"{field.replace('_', ' ').capitalize()} must be between 1 and {maximum}."
            else:
                paging[field] = int(value)
        if errors:
            raise ValidationError(errors)
        total = db().execute(f"SELECT COUNT(*) FROM entries WHERE {where}", params).fetchone()[0]
        rows = db().execute(
            f"SELECT * FROM entries WHERE {where} ORDER BY date DESC, id DESC LIMIT ? OFFSET ?",
            [*params, paging["page_size"], (paging["page"] - 1) * paging["page_size"]],
        ).fetchall()
        return {"items": [serialize(row) for row in rows], "total": total, **paging}

    @app.post("/api/entries")
    @authenticated
    def add_entry():
        values = entry_values(json_body())
        created_at = datetime.now(UTC).isoformat().replace("+00:00", "Z")
        cursor = db().execute(
            "INSERT INTO entries (user_id, project, description, hours, date, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (g.user["id"], values["project"], values["description"], values["hours"], values["date"], created_at),
        )
        db().commit()
        return serialize(db().execute("SELECT * FROM entries WHERE id = ?", (cursor.lastrowid,)).fetchone()), 201

    @app.patch("/api/entries/<int:entry_id>")
    @authenticated
    def update_entry(entry_id):
        row = db().execute("SELECT * FROM entries WHERE id = ? AND user_id = ?", (entry_id, g.user["id"])).fetchone()
        if row is None:
            return {"error": "Entry not found."}, 404
        values = entry_values(json_body(), partial=True)
        if values:
            assignments = ", ".join(f"{field} = ?" for field in values)
            db().execute(
                f"UPDATE entries SET {assignments} WHERE id = ? AND user_id = ?",
                [*values.values(), entry_id, g.user["id"]],
            )
            db().commit()
        return serialize(db().execute("SELECT * FROM entries WHERE id = ? AND user_id = ?", (entry_id, g.user["id"])).fetchone())

    @app.delete("/api/entries/<int:entry_id>")
    @authenticated
    def delete_entry(entry_id):
        cursor = db().execute("DELETE FROM entries WHERE id = ? AND user_id = ?", (entry_id, g.user["id"]))
        db().commit()
        if cursor.rowcount == 0:
            return {"error": "Entry not found."}, 404
        return "", 204

    @app.get("/api/projects")
    @authenticated
    def projects():
        rows = db().execute("SELECT DISTINCT project FROM entries WHERE user_id = ? ORDER BY project", (g.user["id"],))
        return {"items": [row["project"] for row in rows]}

    @app.get("/api/summary")
    @authenticated
    def project_summary():
        where, params = filters()
        return {"items": summary(where, params)}

    @app.get("/api/exports/entries.csv")
    @authenticated
    def export_entries():
        where, params = filters()
        rows = db().execute(f"SELECT * FROM entries WHERE {where} ORDER BY date ASC, id ASC", params)
        return csv_response(
            ["date", "project", "description", "hours"],
            ([row["date"], spreadsheet_text(row["project"]), spreadsheet_text(row["description"]), row["hours"]] for row in rows),
            "timesheet-entries.csv",
        )

    @app.get("/api/exports/summary.csv")
    @authenticated
    def export_summary():
        where, params = filters(include_project=False)
        return csv_response(
            ["project", "hours"],
            ([spreadsheet_text(row["project"]), row["hours"]] for row in summary(where, params)),
            "timesheet-totals.csv",
        )

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            return {"error": "API endpoint not found."}, 404
        if (DIST / path).is_file():
            return send_from_directory(DIST, path)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
