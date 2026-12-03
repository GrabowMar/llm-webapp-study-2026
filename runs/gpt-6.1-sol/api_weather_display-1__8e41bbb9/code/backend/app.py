import hashlib
import math
import os
import secrets
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta
from functools import wraps
from pathlib import Path

from flask import Flask, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
REPORT_FIELDS = "id, city, country, temperature_c, condition, humidity, wind_kph, observed_at"
SAMPLES = [
    ("London", "United Kingdom", 16, "Partly cloudy", 68, 12),
    ("New York", "United States", 22, "Sunny", 54, 9),
    ("Paris", "France", 19, "Partly cloudy", 62, 8),
    ("Sydney", "Australia", 24, "Sunny", 58, 14),
    ("Tokyo", "Japan", 21, "Light rain", 78, 6),
]


def timestamp():
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def create_app(database_path=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=str(database_path or os.environ.get("WEATHER_DATABASE", "data/weather.sqlite3")),
        MAX_CONTENT_LENGTH=16 * 1024,
    )
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)

    def connect():
        db = sqlite3.connect(app.config["DATABASE"], timeout=30)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        return db

    with closing(connect()) as db, db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                username_key TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tokens (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                city TEXT NOT NULL,
                city_key TEXT NOT NULL UNIQUE,
                country TEXT,
                temperature_c REAL NOT NULL,
                condition TEXT NOT NULL,
                humidity REAL,
                wind_kph REAL,
                observed_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS lookups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                city TEXT NOT NULL,
                found INTEGER NOT NULL,
                looked_up_at TEXT NOT NULL
            );
        """)
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM metadata WHERE key = 'seeded'").fetchone():
            for city, country, temp, condition, humidity, wind in SAMPLES:
                db.execute(
                    "INSERT INTO reports (city, city_key, country, temperature_c, condition, humidity, wind_kph, observed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (city, city.casefold(), country, temp, condition, humidity, wind, timestamp()),
                )
            db.execute("INSERT INTO metadata VALUES ('seeded', '1')")

    def database():
        if "db" not in g:
            g.db = connect()
        return g.db

    @app.teardown_appcontext
    def close_database(_error):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    def error(message, status=400, errors=None):
        body = {"error": message}
        if errors:
            body["errors"] = errors
        return body, status

    def authenticated(handler):
        @wraps(handler)
        def wrapped(*args, **kwargs):
            header = request.headers.get("Authorization", "")
            parts = header.split()
            if len(parts) != 2 or parts[0].lower() != "bearer":
                return error("Please sign in to manage weather reports.", 401)
            token_hash = hashlib.sha256(parts[1].encode()).hexdigest()
            user = database().execute(
                "SELECT users.id, users.username FROM tokens JOIN users ON users.id = tokens.user_id WHERE token_hash = ? AND expires_at > ?",
                (token_hash, timestamp()),
            ).fetchone()
            if user is None:
                return error("Your session has expired. Please sign in again.", 401)
            g.user = dict(user)
            g.token_hash = token_hash
            return handler(*args, **kwargs)
        return wrapped

    def json_body():
        body = request.get_json(silent=True)
        return body if isinstance(body, dict) else None

    def credentials(body, registering=False):
        errors = {}
        username = body.get("username")
        password = body.get("password")
        if not isinstance(username, str) or not 3 <= len(username.strip()) <= 50:
            errors["username"] = "Username must be between 3 and 50 characters."
        if not isinstance(password, str) or not 1 <= len(password) <= 128:
            errors["password"] = "A password is required (maximum 128 characters)."
        elif registering and len(password) < 8:
            errors["password"] = "Password must be at least 8 characters."
        return errors

    def validate_report(body):
        values, errors = {}, {}
        for field, required in [("city", True), ("country", False), ("condition", True)]:
            value = body.get(field)
            if value is None or value == "":
                if required:
                    errors[field] = f"{field.capitalize()} is required."
                values[field] = None
            elif not isinstance(value, str) or not 1 <= len(value.strip()) <= 100:
                errors[field] = f"{field.capitalize()} must be between 1 and 100 characters."
            else:
                values[field] = value.strip()
        for field, minimum, maximum, required, label in [
            ("temperature_c", -273.15, 100, True, "Temperature"),
            ("humidity", 0, 100, False, "Humidity"),
            ("wind_kph", 0, 1000, False, "Wind speed"),
        ]:
            value = body.get(field)
            if value is None:
                values[field] = None
                if required:
                    errors[field] = f"{label} is required."
            elif isinstance(value, bool) or not isinstance(value, (int, float)):
                errors[field] = f"{label} must be a number."
            elif not minimum <= value <= maximum or not math.isfinite(value):
                errors[field] = f"{label} must be between {minimum} and {maximum}."
            else:
                values[field] = value
        return values, errors

    def positive_parameter(name, default, maximum=None):
        raw = request.args.get(name)
        try:
            value = int(raw) if raw is not None else default
        except (ValueError, TypeError):
            value = 0
        if value < 1 or (maximum is not None and value > maximum) or value > 1_000_000:
            return None
        return value

    def report_by_id(report_id):
        row = database().execute(f"SELECT {REPORT_FIELDS} FROM reports WHERE id = ?", (report_id,)).fetchone()
        return dict(row) if row else None

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        body = json_body()
        if body is None:
            return error("Request body must be a JSON object.")
        errors = credentials(body, registering=True)
        if errors:
            return error("Please check the highlighted fields.", errors=errors)
        username = body["username"].strip()
        db = database()
        try:
            cursor = db.execute(
                "INSERT INTO users (username, username_key, password_hash) VALUES (?, ?, ?)",
                (username, username.casefold(), generate_password_hash(body["password"])),
            )
            db.commit()
        except sqlite3.IntegrityError:
            db.rollback()
            return error("That username is already taken.", 409, {"username": "That username is already taken."})
        return {"id": cursor.lastrowid, "username": username}, 201

    @app.post("/api/auth/login")
    def login():
        body = json_body()
        if body is None:
            return error("Request body must be a JSON object.")
        errors = credentials(body)
        if errors:
            return error("Please check the highlighted fields.", errors=errors)
        db = database()
        user = db.execute("SELECT * FROM users WHERE username_key = ?", (body["username"].strip().casefold(),)).fetchone()
        if not user or not check_password_hash(user["password_hash"], body["password"]):
            return error("Incorrect username or password.", 401)
        token = secrets.token_urlsafe(32)
        expires_at = (datetime.now(UTC) + timedelta(days=30)).isoformat().replace("+00:00", "Z")
        db.execute("DELETE FROM tokens WHERE expires_at <= ?", (timestamp(),))
        db.execute("INSERT INTO tokens VALUES (?, ?, ?)", (hashlib.sha256(token.encode()).hexdigest(), user["id"], expires_at))
        db.commit()
        return {"token": token}

    @app.get("/api/auth/me")
    @authenticated
    def me():
        return g.user

    @app.post("/api/auth/logout")
    @authenticated
    def logout():
        db = database()
        db.execute("DELETE FROM tokens WHERE token_hash = ?", (g.token_hash,))
        db.commit()
        return "", 204

    @app.get("/api/weather")
    def list_weather():
        page = positive_parameter("page", 1)
        page_size = positive_parameter("page_size", 20, 100)
        if page is None or page_size is None:
            return error("Page must be a positive integer and page_size must be between 1 and 100.")
        db = database()
        city = request.args.get("city")
        params = ()
        where = ""
        if city is not None:
            city = city.strip()
            if not city or len(city) > 100:
                return error("City must be between 1 and 100 characters.", errors={"city": "Enter a city name."})
            where = " WHERE city_key = ?"
            params = (city.casefold(),)
        total = db.execute("SELECT COUNT(*) FROM reports" + where, params).fetchone()[0]
        rows = db.execute(
            f"SELECT {REPORT_FIELDS} FROM reports" + where + " ORDER BY city_key, id LIMIT ? OFFSET ?",
            (*params, page_size, (page - 1) * page_size),
        ).fetchall()
        if city is not None:
            db.execute("INSERT INTO lookups (city, found, looked_up_at) VALUES (?, ?, ?)", (city, bool(total), timestamp()))
            db.commit()
        return {"items": [dict(row) for row in rows], "total": total, "page": page, "page_size": page_size}

    @app.get("/api/weather/recent")
    def recent():
        limit = positive_parameter("limit", 5, 100)
        if limit is None:
            return error("Limit must be an integer between 1 and 100.")
        rows = database().execute("SELECT id, city, found, looked_up_at FROM lookups ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return {"items": [{**dict(row), "found": bool(row["found"])} for row in rows]}

    @app.get("/api/weather/<int:report_id>")
    def get_report(report_id):
        report = report_by_id(report_id)
        return report if report else error("Weather report not found.", 404)

    @app.post("/api/weather")
    @authenticated
    def create_report():
        return save_report()

    @app.put("/api/weather/<int:report_id>")
    @authenticated
    def replace_report(report_id):
        if not report_by_id(report_id):
            return error("Weather report not found.", 404)
        return save_report(report_id)

    def save_report(report_id=None):
        body = json_body()
        if body is None:
            return error("Request body must be a JSON object.")
        values, errors = validate_report(body)
        if errors:
            return error("Please check the highlighted fields.", errors=errors)
        fields = (values["city"], values["city"].casefold(), values["country"], values["temperature_c"], values["condition"], values["humidity"], values["wind_kph"], timestamp())
        db = database()
        try:
            if report_id is None:
                cursor = db.execute("INSERT INTO reports (city, city_key, country, temperature_c, condition, humidity, wind_kph, observed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", fields)
                report_id = cursor.lastrowid
                status = 201
            else:
                db.execute("UPDATE reports SET city = ?, city_key = ?, country = ?, temperature_c = ?, condition = ?, humidity = ?, wind_kph = ?, observed_at = ? WHERE id = ?", (*fields, report_id))
                status = 200
            db.commit()
        except sqlite3.IntegrityError:
            db.rollback()
            return error("A report for this city already exists.", 409, {"city": "A report for this city already exists."})
        return report_by_id(report_id), status

    @app.delete("/api/weather/<int:report_id>")
    @authenticated
    def delete_report(report_id):
        db = database()
        cursor = db.execute("DELETE FROM reports WHERE id = ?", (report_id,))
        db.commit()
        if not cursor.rowcount:
            return error("Weather report not found.", 404)
        return "", 204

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
        if (DIST / path).is_file():
            return send_from_directory(DIST, path)
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
