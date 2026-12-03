import hashlib
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from backend.app import create_app


class NotesApiTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.database = str(Path(self.directory.name) / "notes.sqlite3")
        self.app = create_app({"TESTING": True, "DATABASE": self.database})
        self.client = self.app.test_client()
        self.alice = self.account("alice")
        self.bob = self.account("bob")

    def tearDown(self):
        self.directory.cleanup()

    def account(self, username):
        registered = self.client.post(
            "/api/auth/register", json={"username": username, "password": "test-password"}
        )
        self.assertEqual(registered.status_code, 201)
        response = self.client.post(
            "/api/auth/login", json={"username": username, "password": "test-password"}
        )
        self.assertEqual(response.status_code, 200)
        return {"Authorization": "Bearer " + response.json["token"]}

    def note(self, **data):
        response = self.client.post(
            "/api/notes", headers=self.alice, json={"title": "A thought", "body": "# Hello", **data}
        )
        self.assertEqual(response.status_code, 201)
        return response.json

    def test_health_and_frontend(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        self.assertEqual(self.client.get("/api/missing").status_code, 404)
        self.assertTrue(self.client.get("/api/missing").is_json)

    def test_security_headers_and_uncached_private_responses(self):
        response = self.client.get("/api/notes", headers=self.alice)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        self.assertIn("script-src 'self'", response.headers["Content-Security-Policy"])

    def test_sql_input_is_not_interpreted_as_a_query(self):
        headers = self.account("writer'; DROP TABLE notes; --")
        response = self.client.post("/api/notes", headers=headers, json={"title": "'; DROP TABLE users; --", "body": "Kept safely"})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.client.get("/api/notes", headers=headers).json["items"][0]["title"], "'; DROP TABLE users; --")
        self.assertEqual(self.client.get("/api/notes", headers=self.alice).status_code, 200)

    def test_authentication_required(self):
        for method, path in [
            ("get", "/api/notes"),
            ("post", "/api/notes"),
            ("get", "/api/notes/missing"),
            ("patch", "/api/notes/missing"),
            ("delete", "/api/notes/missing"),
            ("get", "/api/notes/missing/html"),
            ("get", "/api/auth/me"),
        ]:
            for header in [{}, {"Authorization": "Bearer invalid"}, {"Authorization": "Basic invalid"}]:
                with self.subTest(method=method, path=path, header=header):
                    self.assertEqual(getattr(self.client, method)(path, headers=header).status_code, 401)

    def test_registration_and_invalid_login(self):
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "alice", "password": "other"}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "alice", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "missing", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.alice).json, {"username": "alice"})
        with closing(sqlite3.connect(self.database)) as db:
            password_hash = db.execute("SELECT password_hash FROM users WHERE username = 'alice'").fetchone()[0]
            self.assertNotEqual(password_hash, "test-password")
            self.assertTrue(password_hash.startswith("scrypt:"))

    def test_invalid_credentials(self):
        for data in [None, [], {}, {"username": "", "password": "test"}, {"username": "test", "password": ""}, {"username": 1, "password": "test"}, {"username": "test", "password": True}]:
            with self.subTest(data=data):
                self.assertEqual(self.client.post("/api/auth/register", json=data).status_code, 400)

    def test_note_shape_and_list_omits_bodies(self):
        first = self.note()
        second = self.note(title="Second", body="Private thoughts")
        self.assertEqual(set(first), {"id", "title", "body", "published", "updated_at", "author"})
        self.assertEqual(first["author"], "alice")
        self.assertIs(first["published"], False)
        items = self.client.get("/api/notes", headers=self.alice).json["items"]
        self.assertEqual([item["id"] for item in items], [second["id"], first["id"]])
        self.assertEqual(set(items[0]), {"id", "title", "published", "updated_at"})
        self.assertEqual(self.client.get("/api/notes", headers=self.bob).json, {"items": []})

    def test_note_defaults(self):
        response = self.client.post("/api/notes", headers=self.alice, json={})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["body"], "")
        self.assertEqual(response.json["title"], "Untitled note")
        self.assertIs(response.json["published"], False)

    def test_cross_account_access_is_not_found(self):
        for published in [False, True]:
            note = self.note(published=published)
            path = "/api/notes/" + note["id"]
            self.assertEqual(self.client.get(path, headers=self.bob).status_code, 404)
            self.assertEqual(self.client.get(path + "/html", headers=self.bob).status_code, 404)
            self.assertEqual(self.client.patch(path, headers=self.bob, json={"title": "Stolen"}).status_code, 404)
            self.assertEqual(self.client.delete(path, headers=self.bob).status_code, 404)
            self.assertEqual(self.client.get(path, headers=self.alice).json, note)

    def test_updates_sort_by_most_recent_and_keep_other_fields(self):
        first = self.note()
        self.note(title="Second")
        response = self.client.patch("/api/notes/" + first["id"], headers=self.alice, json={"title": "Updated"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["body"], first["body"])
        self.assertEqual(response.json["title"], "Updated")
        self.assertGreater(response.json["updated_at"], first["updated_at"])
        self.assertEqual(self.client.get("/api/notes", headers=self.alice).json["items"][0]["id"], first["id"])

    def test_publish_and_unpublish(self):
        note = self.note()
        path = "/api/public/notes/" + note["id"]
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.get(path + "/html").status_code, 404)
        self.client.patch("/api/notes/" + note["id"], headers=self.alice, json={"published": True})
        response = self.client.get(path + "/html")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "text/html")
        self.assertIn("<h1>Hello</h1>", response.text)
        self.assertEqual(self.client.get(path).json["author"], "alice")
        self.client.patch("/api/notes/" + note["id"], headers=self.alice, json={"published": False})
        self.assertEqual(self.client.get(path + "/html").status_code, 404)
        self.assertEqual(self.client.get(path).status_code, 404)

    def test_rendering_and_sanitization(self):
        body = "# Heading\n\n**bold** and *italic*\n\n- item\n\n```python\nprint('hello')\n```\n\n<script>alert(1)</script><img src=x onerror=alert(1)><a href='javascript:alert(1)'>click</a><iframe src=x></iframe>"
        note = self.note(body=body)
        response = self.client.get("/api/notes/" + note["id"] + "/html", headers=self.alice)
        self.assertEqual(response.mimetype, "text/html")
        for expected in ["<h1>Heading</h1>", "<strong>bold</strong>", "<em>italic</em>", "<li>item</li>", '<code class="language-python">']:
            self.assertIn(expected, response.text)
        for forbidden in ["<script", "onerror", "javascript:", "<iframe"]:
            self.assertNotIn(forbidden, response.text)
        preview = self.client.post("/api/preview", json={"body": body})
        self.assertEqual(preview.text, response.text)
        self.assertEqual(self.client.get("/api/notes/" + note["id"], headers=self.alice).json["body"], body)

    def test_invalid_note_updates(self):
        note = self.note()
        path = "/api/notes/" + note["id"]
        for data in [{"title": 7}, {"body": None}, {"published": "false"}, {"published": 1}, {"author": "bob"}, {"title": "x" * 301}, []]:
            with self.subTest(data=data):
                self.assertEqual(self.client.patch(path, headers=self.alice, json=data).status_code, 400)
                self.assertEqual(self.client.get(path, headers=self.alice).json, note)
        self.assertEqual(self.client.post("/api/preview", json={"body": 1}).status_code, 400)

    def test_deletion_removes_public_page(self):
        note = self.note(published=True)
        path = "/api/notes/" + note["id"]
        self.assertEqual(self.client.delete(path, headers=self.alice).status_code, 204)
        self.assertEqual(self.client.get(path, headers=self.alice).status_code, 404)
        self.assertEqual(self.client.get("/api/public/notes/" + note["id"] + "/html").status_code, 404)
        self.assertEqual(self.client.get("/api/notes", headers=self.alice).json, {"items": []})

    def test_accounts_notes_and_tokens_survive_restart(self):
        note = self.note()
        restarted = create_app({"TESTING": True, "DATABASE": self.database}).test_client()
        self.assertEqual(restarted.get("/api/auth/me", headers=self.alice).json["username"], "alice")
        self.assertEqual(restarted.get("/api/notes/" + note["id"], headers=self.alice).json, note)
        self.assertEqual(restarted.post("/api/auth/login", json={"username": "alice", "password": "test-password"}).status_code, 200)

    def test_logout_and_expired_tokens(self):
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.alice).status_code, 204)
        self.assertEqual(self.client.get("/api/notes", headers=self.alice).status_code, 401)
        token = self.bob["Authorization"].split()[1]
        with closing(sqlite3.connect(self.database)) as db:
            db.execute("UPDATE sessions SET expires_at = 0 WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),))
            db.commit()
        self.assertEqual(self.client.get("/api/notes", headers=self.bob).status_code, 401)


if __name__ == "__main__":
    unittest.main()
