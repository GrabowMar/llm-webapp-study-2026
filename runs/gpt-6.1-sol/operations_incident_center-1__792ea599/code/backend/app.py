import hashlib
import os
import secrets
import sqlite3
from datetime import UTC, datetime, timedelta
from functools import wraps
from pathlib import Path

from flask import Flask, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
TARGETS = {"sev1": 60, "sev2": 240, "sev3": 1440, "sev4": 4320}
STATUSES = ("investigating", "identified", "monitoring", "resolved")
FIELDS = {"title": 200, "service": 100, "commander": 100, "impact_summary": 5000}


def utcnow():
    return datetime.now(UTC)


def timestamp(value):
    return value.isoformat().replace("+00:00", "Z")


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=os.environ.get("DATABASE_PATH", str(Path.cwd() / "data" / "incidents.sqlite3")),
        MAX_CONTENT_LENGTH=64 * 1024,
    )
    if config:
        app.config.update(config)
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)

    def db():
        if "db" not in g:
            g.db = sqlite3.connect(app.config["DATABASE"], timeout=30)
            g.db.row_factory = sqlite3.Row
            g.db.execute("PRAGMA foreign_keys = ON")
        return g.db

    with app.app_context():
        db().execute("PRAGMA journal_mode = WAL")
        db().executescript("""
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
            CREATE TABLE IF NOT EXISTS incidents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                service TEXT NOT NULL,
                severity TEXT NOT NULL CHECK (severity IN ('sev1', 'sev2', 'sev3', 'sev4')),
                status TEXT NOT NULL CHECK (status IN ('investigating', 'identified', 'monitoring', 'resolved')),
                commander TEXT NOT NULL DEFAULT '',
                impact_summary TEXT NOT NULL DEFAULT '',
                opened_at TEXT NOT NULL,
                resolved_at TEXT,
                reopen_count INTEGER NOT NULL DEFAULT 0,
                opened_by INTEGER NOT NULL REFERENCES users(id)
            );
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                incident_id INTEGER NOT NULL REFERENCES incidents(id),
                type TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL,
                author INTEGER NOT NULL REFERENCES users(id)
            );
            CREATE INDEX IF NOT EXISTS incidents_opened ON incidents(opened_at DESC, id DESC);
            CREATE INDEX IF NOT EXISTS incidents_filters ON incidents(status, severity);
            CREATE INDEX IF NOT EXISTS events_incident ON events(incident_id, created_at, id);
        """)
        db().close()
        g.pop("db", None)

    @app.teardown_appcontext
    def close_db(exception=None):
        connection = g.pop("db", None)
        if connection:
            connection.close()

    def error(message, status=400, errors=None):
        body = {"error": message}
        if errors:
            body["errors"] = errors
        return body, status

    def authenticated(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            parts = request.headers.get("Authorization", "").split()
            if len(parts) != 2 or parts[0].lower() != "bearer":
                return error("Sign in to access your team's incidents.", 401)
            token_hash = hashlib.sha256(parts[1].encode()).hexdigest()
            g.user = db().execute(
                "SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id "
                "WHERE token_hash = ? AND expires_at > ?",
                (token_hash, timestamp(utcnow())),
            ).fetchone()
            if not g.user:
                return error("Your session is invalid or expired. Please sign in again.", 401)
            return view(*args, **kwargs)
        return wrapped

    def body():
        data = request.get_json(silent=True)
        return data if isinstance(data, dict) else None

    def incident_row(incident_id):
        return db().execute(
            "SELECT incidents.*, users.username AS creator FROM incidents "
            "JOIN users ON users.id = incidents.opened_by WHERE incidents.id = ?",
            (incident_id,),
        ).fetchone()

    def serialize_incident(row, now=None):
        item = dict(row)
        item["opened_by"] = item.pop("creator")
        due = datetime.fromisoformat(item["opened_at"]) + timedelta(minutes=TARGETS[item["severity"]])
        end = datetime.fromisoformat(item["resolved_at"]) if item["resolved_at"] else (now or utcnow())
        item["sla_due_at"] = timestamp(due)
        item["sla_breached"] = end > due
        return item

    def validate_incident(data, creating=False):
        errors = {}
        allowed = set(FIELDS) | {"severity"} | (set() if creating else {"status"})
        for field in data.keys() - allowed:
            errors[field] = "This field cannot be set."
        for field, limit in FIELDS.items():
            if creating and field in ("title", "service") and field not in data:
                errors[field] = f"{field.replace('_', ' ').capitalize()} is required."
            if field in data:
                if not isinstance(data[field], str):
                    errors[field] = "Must be text."
                elif field in ("title", "service") and not data[field].strip():
                    errors[field] = f"{field.capitalize()} is required."
                elif len(data[field]) > limit:
                    errors[field] = f"Must be {limit} characters or fewer."
                else:
                    data[field] = data[field].strip()
        if (creating or "severity" in data) and (not isinstance(data.get("severity"), str) or data["severity"] not in TARGETS):
            errors["severity"] = "Choose sev1, sev2, sev3 or sev4."
        if "status" in data and data["status"] not in STATUSES:
            errors["status"] = "Choose investigating, identified, monitoring or resolved."
        return errors

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        data = body()
        if data is None:
            return error("Send a JSON object.")
        errors = {}
        username = data.get("username")
        password = data.get("password")
        if not isinstance(username, str) or not username.strip() or len(username) > 64:
            errors["username"] = "Enter a username between 1 and 64 characters."
        if not isinstance(password, str) or not 8 <= len(password) <= 128:
            errors["password"] = "Use a password between 8 and 128 characters."
        if errors:
            return error("Please check your account details.", errors=errors)
        try:
            with db():
                result = db().execute(
                    "INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)",
                    (username.strip(), generate_password_hash(password), timestamp(utcnow())),
                )
        except sqlite3.IntegrityError:
            return error("That username is already taken.", 409, {"username": "That username is already taken."})
        return {"id": result.lastrowid, "username": username.strip()}, 201

    @app.post("/api/auth/login")
    def login():
        data = body()
        if data is None:
            return error("Send a JSON object.")
        username, password = data.get("username"), data.get("password")
        if not isinstance(username, str) or not isinstance(password, str) or len(password) > 128:
            return error("Enter your username and password.", 400)
        user = db().execute("SELECT * FROM users WHERE username = ?", (username.strip(),)).fetchone()
        password_hash = user["password_hash"] if user else generate_password_hash("invalid-account")
        if not check_password_hash(password_hash, password) or not user:
            return error("Incorrect username or password.", 401)
        token = secrets.token_urlsafe(32)
        with db():
            db().execute("DELETE FROM sessions WHERE expires_at <= ?", (timestamp(utcnow()),))
            db().execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (hashlib.sha256(token.encode()).hexdigest(), user["id"], timestamp(utcnow() + timedelta(days=30))),
            )
        return {"token": token, "username": user["username"]}

    @app.get("/api/auth/me")
    @authenticated
    def me():
        return {"username": g.user["username"]}

    @app.post("/api/auth/logout")
    @authenticated
    def logout():
        token = request.headers["Authorization"].split()[1]
        with db():
            db().execute("DELETE FROM sessions WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),))
        return {"status": "ok"}

    @app.get("/api/incidents")
    @authenticated
    def list_incidents():
        conditions, params, errors = [], [], {}
        for key, values in (("severity", TARGETS), ("status", STATUSES)):
            value = request.args.get(key)
            if value:
                if value not in values:
                    errors[key] = f"Invalid {key}."
                else:
                    conditions.append(f"incidents.{key} = ?")
                    params.append(value)
        only_open = request.args.get("open")
        if only_open is not None:
            if only_open.lower() in ("true", "1"):
                conditions.append("incidents.status != 'resolved'")
            elif only_open.lower() in ("false", "0"):
                conditions.append("incidents.status = 'resolved'")
            else:
                errors["open"] = "Use true or false."
        pagination = {}
        for name, default, maximum in (("page", 1, 1000000), ("page_size", 20, 100)):
            try:
                value = int(request.args.get(name, default))
                if not 1 <= value <= maximum:
                    raise ValueError
                pagination[name] = value
            except ValueError:
                errors[name] = f"Must be an integer between 1 and {maximum}."
        query = request.args.get("q", "").strip()
        if len(query) > 200:
            errors["q"] = "Search must be 200 characters or fewer."
        if errors:
            return error("Please check your filters.", errors=errors)
        if query:
            escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            conditions.append("(" + " OR ".join(f"incidents.{field} LIKE ? ESCAPE '\\'" for field in FIELDS) + ")")
            params.extend([f"%{escaped}%"] * len(FIELDS))
        where = " WHERE " + " AND ".join(conditions) if conditions else ""
        total = db().execute("SELECT COUNT(*) FROM incidents" + where, params).fetchone()[0]
        rows = db().execute(
            "SELECT incidents.*, users.username AS creator FROM incidents "
            "JOIN users ON users.id = incidents.opened_by" + where +
            " ORDER BY incidents.opened_at DESC, incidents.id DESC LIMIT ? OFFSET ?",
            [*params, pagination["page_size"], (pagination["page"] - 1) * pagination["page_size"]],
        ).fetchall()
        now = utcnow()
        return {"items": [serialize_incident(row, now) for row in rows], "total": total, **pagination}

    @app.post("/api/incidents")
    @authenticated
    def open_incident():
        data = body()
        if data is None:
            return error("Send a JSON object.")
        errors = validate_incident(data, creating=True)
        if errors:
            return error("Please check the incident details.", errors=errors)
        with db():
            result = db().execute(
                "INSERT INTO incidents (title, service, severity, status, commander, impact_summary, opened_at, opened_by) "
                "VALUES (?, ?, ?, 'investigating', ?, ?, ?, ?)",
                (data["title"], data["service"], data["severity"], data.get("commander", ""),
                 data.get("impact_summary", ""), timestamp(utcnow()), g.user["id"]),
            )
        return serialize_incident(incident_row(result.lastrowid)), 201

    @app.get("/api/incidents/<int:incident_id>")
    @authenticated
    def get_incident(incident_id):
        row = incident_row(incident_id)
        if not row:
            return error("Incident not found.", 404)
        return serialize_incident(row)

    @app.patch("/api/incidents/<int:incident_id>")
    @authenticated
    def update_incident(incident_id):
        data = body()
        if data is None:
            return error("Send a JSON object.")
        errors = validate_incident(data)
        if errors:
            return error("Please check the incident details.", errors=errors)
        with db():
            db().execute("BEGIN IMMEDIATE")
            row = incident_row(incident_id)
            if not row:
                return error("Incident not found.", 404)
            new_status = data.get("status", row["status"])
            if new_status != row["status"]:
                now = timestamp(utcnow())
                data["resolved_at"] = now if new_status == "resolved" else None
                if row["status"] == "resolved":
                    data["reopen_count"] = row["reopen_count"] + 1
                db().execute(
                    "INSERT INTO events (incident_id, type, message, created_at, author) VALUES (?, 'status_change', ?, ?, ?)",
                    (incident_id, f"Status changed from {row['status']} to {new_status}.", now, g.user["id"]),
                )
            if data:
                db().execute(
                    "UPDATE incidents SET " + ", ".join(f"{field} = ?" for field in data) + " WHERE id = ?",
                    [*data.values(), incident_id],
                )
            updated = incident_row(incident_id)
        return serialize_incident(updated)

    @app.get("/api/incidents/<int:incident_id>/timeline")
    @authenticated
    def get_timeline(incident_id):
        if not incident_row(incident_id):
            return error("Incident not found.", 404)
        rows = db().execute(
            "SELECT events.id, events.type, events.message, events.created_at, users.username AS author "
            "FROM events JOIN users ON users.id = events.author WHERE incident_id = ? "
            "ORDER BY events.created_at ASC, events.id ASC", (incident_id,),
        ).fetchall()
        return {"items": [dict(row) for row in rows]}

    @app.post("/api/incidents/<int:incident_id>/timeline")
    @authenticated
    def post_event(incident_id):
        if not incident_row(incident_id):
            return error("Incident not found.", 404)
        data = body()
        if data is None:
            return error("Send a JSON object.")
        errors = {}
        message, event_type = data.get("message"), data.get("type", "note")
        if not isinstance(message, str) or not message.strip() or len(message) > 5000:
            errors["message"] = "Enter an event message between 1 and 5,000 characters."
        if not isinstance(event_type, str) or not event_type.strip() or len(event_type) > 40:
            errors["type"] = "Enter an event type between 1 and 40 characters."
        if errors:
            return error("Please check your event.", errors=errors)
        created = timestamp(utcnow())
        with db():
            result = db().execute(
                "INSERT INTO events (incident_id, type, message, created_at, author) VALUES (?, ?, ?, ?, ?)",
                (incident_id, event_type.strip(), message.strip(), created, g.user["id"]),
            )
        return {"id": result.lastrowid, "type": event_type.strip(), "message": message.strip(),
                "created_at": created, "author": g.user["username"]}, 201

    @app.get("/api/public/stats")
    def public_stats():
        now = utcnow()
        row = db().execute("""
            SELECT
                COUNT(CASE WHEN status != 'resolved' THEN 1 END) AS open_total,
                COUNT(CASE WHEN status != 'resolved' AND severity = 'sev1' THEN 1 END) AS sev1,
                COUNT(CASE WHEN status != 'resolved' AND severity = 'sev2' THEN 1 END) AS sev2,
                COUNT(CASE WHEN status != 'resolved' AND severity = 'sev3' THEN 1 END) AS sev3,
                COUNT(CASE WHEN status != 'resolved' AND severity = 'sev4' THEN 1 END) AS sev4,
                COUNT(CASE WHEN status != 'resolved' AND julianday(?) > julianday(opened_at) +
                    CASE severity WHEN 'sev1' THEN 60 WHEN 'sev2' THEN 240 WHEN 'sev3' THEN 1440
                    ELSE 4320 END / 1440.0 THEN 1 END) AS breached,
                COUNT(CASE WHEN status = 'resolved' AND resolved_at >= ? AND resolved_at <= ?
                    THEN 1 END) AS resolved
            FROM incidents
        """, (timestamp(now), timestamp(now - timedelta(days=30)), timestamp(now))).fetchone()
        return {"open_total": row["open_total"], "open_by_severity": {severity: row[severity] for severity in TARGETS},
                "sla_breached_open": row["breached"], "resolved_last_30_days": row["resolved"]}

    @app.errorhandler(HTTPException)
    def http_error(exception):
        if request.path.startswith("/api"):
            return error(exception.description, exception.code)
        return exception

    @app.after_request
    def security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            return error("API endpoint not found.", 404)
        if (DIST / path).is_file() and DIST in (DIST / path).resolve().parents:
            return send_from_directory(DIST, path)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
