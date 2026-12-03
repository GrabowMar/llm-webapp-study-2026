import hashlib
import math
import os
import secrets
import sqlite3
import time
from functools import wraps
from pathlib import Path

from flask import Flask, current_app, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
SAMPLES = [
    ("Bleecker Street", "98 Bleecker St, New York, NY 10012", "+1 (212) 555-0101", 40.7282, -73.9995),
    ("Boston Common", "42 Charles St, Boston, MA 02114", "+1 (617) 555-0102", 42.3571, -71.0702),
    ("Brooklyn Heights", "76 Montague St, Brooklyn, NY 11201", "+1 (718) 555-0103", 40.6953, -73.9941),
    ("Cambridge Corner", "28 Brattle St, Cambridge, MA 02138", "+1 (617) 555-0104", 42.3736, -71.1202),
    ("Old City", "135 N 3rd St, Philadelphia, PA 19106", "+1 (215) 555-0105", 39.9537, -75.1451),
    ("Rittenhouse Square", "1840 Walnut St, Philadelphia, PA 19103", "+1 (215) 555-0106", 39.9502, -75.1718),
    ("SoHo Market", "120 Spring St, New York, NY 10012", "+1 (212) 555-0107", 40.7233, -74.0005),
    ("Williamsburg", "148 Bedford Ave, Brooklyn, NY 11211", "+1 (718) 555-0108", 40.7184, -73.9581),
]


def db():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"], timeout=30)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def initialize():
    connection = db()
    connection.executescript("""
        CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS stores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, address TEXT NOT NULL, phone TEXT,
            latitude REAL NOT NULL, longitude REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL COLLATE NOCASE UNIQUE,
            password_hash TEXT
        );
        CREATE TABLE IF NOT EXISTS tokens (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at REAL NOT NULL
        );
    """)
    connection.execute("BEGIN IMMEDIATE")
    if not connection.execute("SELECT 1 FROM metadata WHERE key = 'seeded'").fetchone():
        connection.executemany(
            "INSERT INTO stores (name, address, phone, latitude, longitude) VALUES (?, ?, ?, ?, ?)",
            SAMPLES,
        )
        connection.execute("INSERT INTO metadata VALUES ('seeded', '1')")
    password = current_app.config["ADMIN_PASSWORD"]
    admin = connection.execute("SELECT * FROM users WHERE username = 'admin'").fetchone()
    if not admin:
        connection.execute(
            "INSERT INTO users (username, password_hash) VALUES ('admin', ?)",
            (generate_password_hash(password) if password else None,),
        )
    elif not password or not admin["password_hash"] or not check_password_hash(admin["password_hash"], password):
        connection.execute("DELETE FROM tokens WHERE user_id = ?", (admin["id"],))
        connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (generate_password_hash(password) if password else None, admin["id"]),
        )
    connection.execute("DELETE FROM tokens WHERE expires_at < ?", (time.time(),))
    connection.commit()


def validation(errors):
    return {"error": "Please check the highlighted fields.", "errors": errors}, 400


def json_body():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None


def credentials(body):
    errors = {}
    if body is None:
        return None, {"body": "Send a JSON object."}
    username = body.get("username")
    password = body.get("password")
    if not isinstance(username, str) or not username.strip() or len(username.strip()) > 80:
        errors["username"] = "Enter a username between 1 and 80 characters."
    if not isinstance(password, str) or not password or len(password) > 1024:
        errors["password"] = "Enter a password between 1 and 1024 characters."
    return (username.strip(), password) if not errors else None, errors


def store_fields(body):
    if body is None:
        return None, {"body": "Send a JSON object."}
    errors = {}
    values = {}
    for field, limit in (("name", 160), ("address", 500)):
        value = body.get(field)
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
            errors[field] = f"Enter a {field} between 1 and {limit} characters."
        else:
            values[field] = value.strip()
    phone = body.get("phone")
    if phone is not None and (not isinstance(phone, str) or len(phone) > 80):
        errors["phone"] = "Phone must be text, up to 80 characters."
    else:
        values["phone"] = phone.strip() or None if phone is not None else None
    for field, limit in (("latitude", 90), ("longitude", 180)):
        value = body.get(field)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not -limit <= value <= limit or not math.isfinite(value):
            errors[field] = f"Enter a number between {-limit} and {limit}."
        else:
            values[field] = float(value)
    return values, errors


def signed_in(admin_only=False):
    def decorate(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            authorization = request.headers.get("Authorization", "").split()
            if len(authorization) != 2 or authorization[0].lower() != "bearer":
                return {"error": "Sign in to continue."}, 401
            token_hash = hashlib.sha256(authorization[1].encode()).hexdigest()
            user = db().execute(
                "SELECT users.* FROM tokens JOIN users ON users.id = tokens.user_id WHERE token_hash = ? AND expires_at > ?",
                (token_hash, time.time()),
            ).fetchone()
            if not user or (user["username"].lower() == "admin" and not current_app.config["ADMIN_PASSWORD"]):
                return {"error": "Your session is invalid or expired. Please sign in again."}, 401
            if admin_only and user["username"].lower() != "admin":
                return {"error": "Only the admin can change the store directory."}, 403
            g.user = user
            return function(*args, **kwargs)
        return wrapped
    return decorate


def serialize(row, distance=None):
    return dict(row) | {"distance_km": distance}


def distance_km(lat, lng, store):
    lat1, lat2 = math.radians(lat), math.radians(store["latitude"])
    dlat = lat2 - lat1
    dlng = math.radians(store["longitude"] - lng)
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 6371.0088 * 2 * math.asin(math.sqrt(min(1, max(0, a))))


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE=str(Path(os.environ.get("DATA_DIR", "./data")) / "stores.sqlite3"),
        ADMIN_PASSWORD=os.environ.get("ADMIN_PASSWORD", ""),
        MAX_CONTENT_LENGTH=32 * 1024,
    )
    if config:
        app.config.update(config)
    Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)

    @app.teardown_appcontext
    def close_db(_error):
        connection = g.pop("db", None)
        if connection is not None:
            connection.close()

    with app.app_context():
        initialize()

    @app.errorhandler(HTTPException)
    def http_error(error):
        if request.path.startswith("/api"):
            return {"error": error.description}, error.code
        return error

    @app.after_request
    def headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register")
    def register():
        values, errors = credentials(json_body())
        if errors:
            return validation(errors)
        username, password = values
        if username.lower() == "admin":
            return {"error": "That username is reserved.", "errors": {"username": "Choose a different username."}}, 409
        try:
            cursor = db().execute("INSERT INTO users (username, password_hash) VALUES (?, ?)", (username, generate_password_hash(password)))
            db().commit()
        except sqlite3.IntegrityError:
            db().rollback()
            return {"error": "That username is already taken.", "errors": {"username": "Choose a different username."}}, 409
        return {"id": cursor.lastrowid, "username": username}, 201

    @app.post("/api/auth/login")
    def login():
        values, errors = credentials(json_body())
        if errors:
            return validation(errors)
        username, password = values
        user = db().execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        if not user or not user["password_hash"] or not check_password_hash(user["password_hash"], password):
            return {"error": "Incorrect username or password. Admin sign-in requires ADMIN_PASSWORD to be configured."}, 401
        token = secrets.token_urlsafe(48)
        db().execute("INSERT INTO tokens VALUES (?, ?, ?)", (hashlib.sha256(token.encode()).hexdigest(), user["id"], time.time() + 7 * 24 * 3600))
        db().commit()
        return {"token": token}

    @app.get("/api/auth/me")
    @signed_in()
    def me():
        return {"username": g.user["username"], "is_admin": g.user["username"].lower() == "admin"}

    @app.post("/api/auth/logout")
    @signed_in()
    def logout():
        token = request.headers["Authorization"].split()[1]
        db().execute("DELETE FROM tokens WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),))
        db().commit()
        return "", 204

    @app.get("/api/stores")
    def stores():
        errors = {}
        coordinates = {}
        has_location = "lat" in request.args or "lng" in request.args
        for field, low, high, default in (("lat", -90, 90, None), ("lng", -180, 180, None), ("radius", 0, None, 25)):
            if field != "radius" and not has_location:
                continue
            raw = request.args.get(field, default)
            try:
                value = float(raw)
                if not math.isfinite(value) or value < low or (high is not None and value > high) or (field == "radius" and value == 0):
                    raise ValueError
                coordinates[field] = value
            except (ValueError, TypeError):
                errors[field] = "Enter a positive radius in kilometres." if field == "radius" else f"Enter {field} between {low} and {high}; both lat and lng are required."
        if errors:
            return validation(errors)
        query = request.args.get("q", "").strip().casefold()
        rows = db().execute("SELECT * FROM stores ORDER BY name COLLATE NOCASE, id").fetchall()
        items = []
        for row in rows:
            if query and query not in row["name"].casefold() and query not in row["address"].casefold():
                continue
            distance = distance_km(coordinates["lat"], coordinates["lng"], row) if has_location else None
            if distance is None or distance <= coordinates["radius"]:
                items.append(serialize(row, distance))
        if has_location:
            items.sort(key=lambda item: (item["distance_km"], item["name"].casefold(), item["id"]))
        return {"items": items}

    @app.get("/api/stores/<int:store_id>")
    def store(store_id):
        row = db().execute("SELECT * FROM stores WHERE id = ?", (store_id,)).fetchone()
        return serialize(row) if row else ({"error": "Store not found."}, 404)

    @app.post("/api/admin/stores")
    @signed_in(admin_only=True)
    def add_store():
        values, errors = store_fields(json_body())
        if errors:
            return validation(errors)
        cursor = db().execute("INSERT INTO stores (name, address, phone, latitude, longitude) VALUES (:name, :address, :phone, :latitude, :longitude)", values)
        db().commit()
        row = db().execute("SELECT * FROM stores WHERE id = ?", (cursor.lastrowid,)).fetchone()
        return serialize(row), 201

    @app.put("/api/admin/stores/<int:store_id>")
    @signed_in(admin_only=True)
    def edit_store(store_id):
        if not db().execute("SELECT 1 FROM stores WHERE id = ?", (store_id,)).fetchone():
            return {"error": "Store not found."}, 404
        values, errors = store_fields(json_body())
        if errors:
            return validation(errors)
        db().execute("UPDATE stores SET name = :name, address = :address, phone = :phone, latitude = :latitude, longitude = :longitude WHERE id = :id", values | {"id": store_id})
        db().commit()
        return serialize(db().execute("SELECT * FROM stores WHERE id = ?", (store_id,)).fetchone())

    @app.delete("/api/admin/stores/<int:store_id>")
    @signed_in(admin_only=True)
    def delete_store(store_id):
        cursor = db().execute("DELETE FROM stores WHERE id = ?", (store_id,))
        db().commit()
        if not cursor.rowcount:
            return {"error": "Store not found."}, 404
        return "", 204

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path="index.html"):
        if path == "api" or path.startswith("api/"):
            return {"error": "API endpoint not found."}, 404
        if (DIST / path).is_file():
            return send_from_directory(DIST, path)
        if Path(path).suffix and path != "index.html":
            return {"error": "File not found."}, 404
        return send_from_directory(DIST, "index.html")

    return app


app = create_app()
