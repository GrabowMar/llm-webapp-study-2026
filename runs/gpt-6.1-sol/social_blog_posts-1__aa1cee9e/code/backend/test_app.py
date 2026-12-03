import hashlib
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from backend.app import create_app


class BlogTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.config = {"TESTING": True, "DATABASE": str(Path(self.directory.name) / "blog.sqlite3"), "ADMIN_PASSWORD": "admin-test-password"}
        self.app = create_app(self.config)
        self.client = self.app.test_client()
        self.alice = self.account("alice")
        self.bob = self.account("bob")
        self.admin = self.login("admin", "admin-test-password")

    def tearDown(self):
        self.directory.cleanup()

    def login(self, username, password="test-password"):
        response = self.client.post("/api/auth/login", json={"username": username, "password": password})
        self.assertEqual(response.status_code, 200)
        return {"Authorization": "Bearer " + response.json["token"]}

    def account(self, username):
        response = self.client.post("/api/auth/register", json={"username": username, "password": "test-password"})
        self.assertEqual(response.status_code, 201)
        return self.login(username)

    def post(self, title="A first story", content="Hello\n\nworld", tags=None, headers=None):
        response = self.client.post("/api/posts", json={"title": title, "content": content, "tags": tags or ["life"]}, headers=headers or self.alice)
        self.assertEqual(response.status_code, 201)
        return response.json

    def test_accounts_and_tokens(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "ALICE", "password": "x"}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "Admin", "password": "x"}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "alice", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.alice).json["username"], "alice")
        for headers in ({}, {"Authorization": "Bearer invalid"}, {"Authorization": "Basic invalid"}):
            self.assertEqual(self.client.post("/api/posts", json={}, headers=headers).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.bob).status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.bob).status_code, 401)
        token = self.alice["Authorization"].split()[1]
        with closing(sqlite3.connect(self.config["DATABASE"])) as db:
            self.assertIsNone(db.execute("SELECT 1 FROM sessions WHERE token_hash = ?", (token,)).fetchone())
            self.assertIsNotNone(db.execute("SELECT 1 FROM sessions WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),)).fetchone())
            self.assertNotEqual(db.execute("SELECT password_hash FROM users WHERE username = 'alice'").fetchone()[0], "test-password")

    def test_post_lifecycle_and_authorization(self):
        post = self.post(content="a\r\n\nb" + "x" * 250, tags=["Life", "life", " Ideas "])
        self.assertEqual(post["tags"], ["life", "ideas"])
        self.assertEqual(post["excerpt"], "a b" + "x" * 195)
        self.assertEqual(post["author"], "alice")
        path = f'/api/posts/{post["id"]}'
        self.assertEqual(self.client.get(path).json, post)
        for headers in (self.bob, self.admin):
            self.assertEqual(self.client.put(path, json={"title": "other", "content": "other"}, headers=headers).status_code, 403)
            self.assertEqual(self.client.delete(path, headers=headers).status_code, 403)
        updated = self.client.put(path, json={"title": "Replaced", "content": "New\n\nparagraph"}, headers=self.alice)
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json["tags"], [])
        self.assertGreater(updated.json["updated_at"], post["updated_at"])
        self.assertEqual(updated.json["created_at"], post["created_at"])
        self.assertEqual(self.client.delete(path, headers=self.alice).status_code, 204)
        self.assertEqual(self.client.get(path).status_code, 404)

    def test_search_filters_and_paging(self):
        first = self.post(title="Gardening", content="A quiet life", tags=["garden"])
        self.post(title="Design notes", content="A garden of ideas", tags=["design"], headers=self.bob)
        last = self.post(title="Daily life", content="100% ordinary", tags=["life"])
        result = self.client.get("/api/posts?page=1&page_size=2").json
        self.assertEqual(result["total"], 3)
        self.assertEqual(result["items"][0]["id"], last["id"])
        self.assertEqual(self.client.get("/api/posts?page=2&page_size=2").json["items"][0]["id"], first["id"])
        self.assertEqual(self.client.get("/api/posts?q=GARDEN").json["total"], 2)
        self.assertEqual(self.client.get("/api/posts?tag=garden&author=alice").json["total"], 1)
        self.assertEqual(self.client.get("/api/posts?tag=gar").json["total"], 0)
        self.assertEqual(self.client.get("/api/posts?q=%25").json["total"], 1)
        self.assertEqual(self.client.get("/api/posts?page=200").json["items"], [])
        self.assertEqual(self.client.get("/api/filters").json, {"tags": ["design", "garden", "life"], "authors": ["alice", "bob"]})
        for query in ("page=0", "page=-1", "page=no", "page_size=0", "page_size=101"):
            self.assertEqual(self.client.get("/api/posts?" + query).status_code, 400)

    def test_moderation(self):
        post = self.post()
        path = f'/api/posts/{post["id"]}'
        toggle = f'/api/admin/posts/{post["id"]}/toggle'
        self.assertEqual(self.client.post(toggle).status_code, 401)
        self.assertEqual(self.client.post(toggle, headers=self.alice).status_code, 403)
        moderated = self.client.post(toggle, headers=self.admin).json
        self.assertTrue(moderated["taken_down"])
        self.assertGreater(moderated["updated_at"], post["updated_at"])
        for headers in ({}, self.alice, self.bob):
            self.assertEqual(self.client.get(path, headers=headers).status_code, 404)
        self.assertEqual(self.client.put(path, json={"title": "hidden", "content": "hidden"}, headers=self.alice).status_code, 404)
        self.assertEqual(self.client.get("/api/posts", headers=self.admin).json["total"], 0)
        self.assertEqual(self.client.get("/api/admin/posts", headers=self.admin).json["total"], 1)
        self.assertEqual(self.client.get("/api/admin/posts", headers=self.alice).status_code, 403)
        self.assertEqual(self.client.get(path, headers=self.admin).status_code, 200)
        self.assertFalse(self.client.post(toggle, headers=self.admin).json["taken_down"])
        self.assertEqual(self.client.get(path).status_code, 200)

    def test_validation_and_json_errors(self):
        for body in (None, [], "text", {"username": "a b", "password": ""}):
            self.assertEqual(self.client.post("/api/auth/register", json=body).status_code, 400)
        invalid_posts = ({}, {"title": 123, "content": "ok"}, {"title": "ok", "content": " "}, {"title": "ok", "content": "ok", "tags": "tag"}, {"title": "ok", "content": "ok", "tags": [None]})
        for body in invalid_posts:
            response = self.client.post("/api/posts", json=body, headers=self.alice)
            self.assertEqual(response.status_code, 400)
            self.assertIn("errors", response.json)
        self.assertEqual(self.client.get("/api/unknown").status_code, 404)
        self.assertTrue(self.client.get("/api/unknown").is_json)
        self.assertEqual(self.client.post("/api/health").status_code, 405)

    def test_persistence_and_admin_disable(self):
        post = self.post()
        restarted = create_app(self.config).test_client()
        self.assertEqual(restarted.get(f'/api/posts/{post["id"]}').json["title"], post["title"])
        self.assertEqual(restarted.get("/api/auth/me", headers=self.alice).status_code, 200)
        self.assertEqual(restarted.get("/api/auth/me", headers=self.admin).status_code, 200)
        disabled = create_app({**self.config, "ADMIN_PASSWORD": ""}).test_client()
        self.assertEqual(disabled.post("/api/auth/login", json={"username": "admin", "password": "admin-test-password"}).status_code, 401)
        self.assertEqual(disabled.get("/api/auth/me", headers=self.admin).status_code, 401)
        self.assertEqual(disabled.get("/api/auth/me", headers=self.alice).status_code, 200)

    def test_expiry_and_admin_password_change(self):
        with closing(sqlite3.connect(self.config["DATABASE"])) as db:
            db.execute("UPDATE sessions SET expires_at = '2000-01-01T00:00:00+00:00' WHERE token_hash = ?", (hashlib.sha256(self.bob["Authorization"].split()[1].encode()).hexdigest(),))
            db.commit()
        self.assertEqual(self.client.get("/api/auth/me", headers=self.bob).status_code, 401)
        changed = create_app({**self.config, "ADMIN_PASSWORD": "replacement-password"}).test_client()
        self.assertEqual(changed.get("/api/auth/me", headers=self.admin).status_code, 401)
        self.assertEqual(changed.post("/api/auth/login", json={"username": "admin", "password": "admin-test-password"}).status_code, 401)
        self.assertEqual(changed.post("/api/auth/login", json={"username": "admin", "password": "replacement-password"}).status_code, 200)
        self.assertEqual(changed.get("/api/auth/me", headers=self.alice).status_code, 200)

    def test_frontend_routing_and_security_headers(self):
        response = self.client.get("/api/posts")
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(response.headers["X-Frame-Options"], "DENY")
        self.assertIn("frame-ancestors 'none'", response.headers["Content-Security-Policy"])
        self.assertEqual(self.client.get("/assets/missing.js").status_code, 404)


if __name__ == "__main__":
    unittest.main()
