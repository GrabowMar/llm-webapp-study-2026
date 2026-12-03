import hashlib
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from backend.app import create_app


class ApiTests(unittest.TestCase):
    def setUp(self):
        data_dir = Path(__file__).resolve().parent.parent / "data"
        data_dir.mkdir(exist_ok=True)
        self.directory = tempfile.TemporaryDirectory(prefix="sonora-test-", dir=data_dir)
        self.database = str(Path(self.directory.name) / "test.sqlite3")
        self.app = create_app({"TESTING": True, "DATABASE": self.database})
        self.client = self.app.test_client()

    def tearDown(self):
        self.directory.cleanup()

    def account(self, username="listener"):
        self.client.post("/api/auth/register", json={"username": username, "password": "a-secure-password"})
        response = self.client.post("/api/auth/login", json={"username": username, "password": "a-secure-password"})
        return {"Authorization": "Bearer " + response.json["token"]}

    def add(self, headers, **values):
        return self.client.post("/api/tracks", headers=headers, json={
            "title": "Morning Light", "artist": "The Test Artist", "url": "https://example.com/audio.mp3", "duration": 215, **values,
        })

    def test_health_and_unknown_api(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        response = self.client.get("/api/missing")
        self.assertEqual(response.status_code, 404)
        self.assertTrue(response.is_json)

    def test_register_login_and_me(self):
        response = self.client.post("/api/auth/register", json={"username": "Listener", "password": "safe-password"})
        self.assertEqual(response.status_code, 201)
        login = self.client.post("/api/auth/login", json={"username": "listener", "password": "safe-password"})
        self.assertEqual(login.status_code, 200)
        self.assertGreater(len(login.json["token"]), 30)
        self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + login.json["token"]}).json["username"], "Listener")

    def test_passwords_and_tokens_are_hashed(self):
        headers = self.account()
        token = headers["Authorization"].split()[1]
        with closing(sqlite3.connect(self.database)) as db, db:
            password = db.execute("SELECT password_hash FROM users").fetchone()[0]
            token_hash = db.execute("SELECT token_hash FROM sessions").fetchone()[0]
        self.assertNotEqual(password, "a-secure-password")
        self.assertEqual(token_hash, hashlib.sha256(token.encode()).hexdigest())

    def test_invalid_accounts_and_duplicate_username(self):
        response = self.client.post("/api/auth/register", json={"username": "x", "password": "short"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(set(response.json["errors"]), {"username", "password"})
        self.account()
        response = self.client.post("/api/auth/register", json={"username": "LISTENER", "password": "safe-password"})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "listener", "password": "incorrect"}).status_code, 401)

    def test_protected_endpoints(self):
        for headers in ({}, {"Authorization": "Bearer invalid"}, {"Authorization": "Basic invalid"}):
            self.assertEqual(self.add(headers).status_code, 401)
            self.assertEqual(self.client.delete("/api/tracks/1", headers=headers).status_code, 401)
            self.assertEqual(self.client.get("/api/tracks?mine=true", headers=headers).status_code, 401)

    def test_track_shape_and_optional_duration(self):
        headers = self.account()
        response = self.add(headers, duration=None)
        self.assertEqual(response.status_code, 201)
        track = response.json
        self.assertEqual(set(track), {"id", "title", "artist", "url", "duration", "play_count", "created_at", "added_by"})
        self.assertEqual(track["added_by"], "listener")
        self.assertIsNone(track["duration"])
        self.assertEqual(track["play_count"], 0)
        self.assertEqual(self.client.get(f"/api/tracks/{track['id']}").json, track)

    def test_only_http_and_https_urls(self):
        headers = self.account()
        for url in ("ftp://example.com/audio.mp3", "file:///tmp/audio.mp3", "javascript:alert(1)", "data:audio/mp3,xxx", "//example.com/file.mp3", "https://", "https://example.com/a b", "https://example.com:invalid/a", "https://[invalid/a"):
            with self.subTest(url=url):
                response = self.add(headers, url=url)
                self.assertEqual(response.status_code, 400)
                self.assertIn("url", response.json["errors"])
        self.assertEqual(self.add(headers, url="http://example.com/audio.mp3").status_code, 201)

    def test_track_validation(self):
        headers = self.account()
        response = self.add(headers, title="", artist=" ", duration=-1)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(set(response.json["errors"]), {"title", "artist", "duration"})
        for duration in (True, "123", -1, 604801, 10**400, float("inf"), float("nan")):
            with self.subTest(duration=duration):
                self.assertEqual(self.add(headers, duration=duration).status_code, 400)

    def test_list_search_and_pagination(self):
        headers = self.account()
        first = self.add(headers, title="Ambient Dawn").json
        second = self.add(headers, title="Evening Glow").json
        response = self.client.get("/api/tracks?page=1&page_size=1").json
        self.assertEqual(response["total"], 2)
        self.assertEqual(response["page"], 1)
        self.assertEqual(response["page_size"], 1)
        self.assertEqual(response["items"][0]["id"], second["id"])
        self.assertEqual(self.client.get("/api/tracks?page=2&page_size=1").json["items"][0]["id"], first["id"])
        self.assertEqual(self.client.get("/api/tracks?q=ambient").json["total"], 1)
        self.assertEqual(self.client.get("/api/tracks?q=TEST%20artist").json["total"], 2)
        self.assertEqual(self.client.get("/api/tracks?q=%25").json["total"], 0)
        self.assertEqual(self.client.get("/api/tracks?page=999").json["items"], [])

    def test_invalid_pagination(self):
        for query in ("page=0", "page=-1", "page=no", "page_size=0", "page_size=101", "page_size=1.5"):
            with self.subTest(query=query):
                self.assertEqual(self.client.get("/api/tracks?" + query).status_code, 400)

    def test_owner_only_deletion(self):
        owner = self.account()
        other = self.account("someone_else")
        track_id = self.add(owner).json["id"]
        self.assertEqual(self.client.delete(f"/api/tracks/{track_id}", headers=other).status_code, 403)
        self.assertEqual(self.client.get(f"/api/tracks/{track_id}").status_code, 200)
        self.assertEqual(self.client.delete(f"/api/tracks/{track_id}", headers=owner).status_code, 204)
        self.assertEqual(self.client.get(f"/api/tracks/{track_id}").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/tracks/{track_id}", headers=owner).status_code, 404)

    def test_anonymous_plays(self):
        track = self.add(self.account()).json
        for count in (1, 2, 3):
            response = self.client.post(f"/api/tracks/{track['id']}/plays")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["play_count"], count)
        self.assertEqual(self.client.post("/api/tracks/999/plays").status_code, 404)
        self.assertEqual(self.client.get("/api/stats").json["plays"], 3)

    def test_mine_and_popular_sort(self):
        owner = self.account()
        first = self.add(owner).json
        self.add(self.account("other"))
        self.client.post(f"/api/tracks/{first['id']}/plays")
        self.assertEqual(self.client.get("/api/tracks?sort=popular").json["items"][0]["id"], first["id"])
        self.assertEqual(self.client.get("/api/tracks?mine=true", headers=owner).json["total"], 1)

    def test_logout_and_expired_token(self):
        headers = self.account()
        self.assertEqual(self.client.post("/api/auth/logout", headers=headers).status_code, 204)
        self.assertEqual(self.add(headers).status_code, 401)
        headers = self.account("expired")
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute("UPDATE sessions SET expires_at = '2000-01-01T00:00:00+00:00'")
        self.assertEqual(self.add(headers).status_code, 401)

    def test_restart_preserves_tracks_and_sessions(self):
        headers = self.account()
        track = self.add(headers).json
        restarted = create_app({"TESTING": True, "DATABASE": self.database}).test_client()
        self.assertEqual(restarted.get(f"/api/tracks/{track['id']}").json, track)
        self.assertEqual(restarted.get("/api/auth/me", headers=headers).status_code, 200)

    def test_json_errors_and_body_limit(self):
        headers = self.account()
        self.assertEqual(self.client.post("/api/auth/login", json=[]).status_code, 400)
        self.assertEqual(self.client.post("/api/tracks", headers=headers, data="not-json").status_code, 400)
        response = self.client.post("/api/tracks", headers=headers, json={"title": "x" * 40000})
        self.assertEqual(response.status_code, 413)
        self.assertTrue(response.is_json)


if __name__ == "__main__":
    unittest.main()
