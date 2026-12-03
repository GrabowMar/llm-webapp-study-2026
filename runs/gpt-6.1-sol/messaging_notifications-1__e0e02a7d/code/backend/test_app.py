import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from backend.app import create_app


class NotificationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.config = {
            "TESTING": True,
            "DATABASE": str(Path(self.directory.name) / "test.sqlite3"),
            "ADMIN_PASSWORD": "test-admin-password",
        }
        self.app = create_app(self.config)
        self.client = self.app.test_client()
        self.alice = self.register_and_login("alice")
        self.bob = self.register_and_login("bob")

    def tearDown(self):
        self.directory.cleanup()

    def register_and_login(self, username):
        credentials = {"username": username, "password": "test-password"}
        self.assertEqual(self.client.post("/api/auth/register", json=credentials).status_code, 201)
        response = self.client.post("/api/auth/login", json=credentials)
        self.assertEqual(response.status_code, 200)
        return {"Authorization": f"Bearer {response.json['token']}"}

    def add(self, message="A new notification", kind="info", headers=None):
        response = self.client.post(
            "/api/notifications", json={"message": message, "type": kind}, headers=headers or self.alice
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(set(response.json), {"id", "message", "type", "read", "created_at"})
        self.assertFalse(response.json["read"])
        return response.json

    def test_health_and_json_errors(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        self.assertEqual(self.client.get("/api/missing").status_code, 404)
        self.assertIn("error", self.client.get("/api/missing").json)

    def test_authentication_and_logout(self):
        for method, path in [
            ("get", "/api/notifications"),
            ("post", "/api/notifications"),
            ("post", "/api/notifications/read-all"),
            ("get", "/api/notifications/1"),
            ("patch", "/api/notifications/1"),
            ("delete", "/api/notifications/1"),
            ("post", "/api/admin/broadcast"),
        ]:
            self.assertEqual(getattr(self.client, method)(path).status_code, 401)
            self.assertEqual(
                getattr(self.client, method)(path, headers={"Authorization": "Bearer invalid"}).status_code, 401
            )
        self.assertEqual(self.client.get("/api/auth/me", headers=self.alice).json["username"], "alice")
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.alice).status_code, 204)
        self.assertEqual(self.client.get("/api/notifications", headers=self.alice).status_code, 401)

    def test_credentials_and_reserved_admin(self):
        for username in ("admin", "ADMIN", " admin "):
            self.assertEqual(
                self.client.post("/api/auth/register", json={"username": username, "password": "x"}).status_code,
                409,
            )
        self.assertEqual(
            self.client.post("/api/auth/register", json={"username": "alice", "password": "x"}).status_code, 409
        )
        self.assertEqual(
            self.client.post("/api/auth/login", json={"username": "alice", "password": "wrong"}).status_code,
            401,
        )
        for body in ([], {}, {"username": "", "password": "x"}, {"username": "x", "password": 5}):
            self.assertEqual(self.client.post("/api/auth/register", json=body).status_code, 400)
        with closing(sqlite3.connect(self.config["DATABASE"])) as db:
            stored = db.execute("SELECT password_hash FROM users WHERE username = 'alice'").fetchone()[0]
            self.assertNotEqual(stored, "test-password")

    def test_isolation_read_and_delete(self):
        item = self.add("<script>alert('plain text')</script>")
        path = f"/api/notifications/{item['id']}"
        for method in ("get", "patch", "delete"):
            self.assertEqual(getattr(self.client, method)(path, headers=self.bob, json={"read": True}).status_code, 404)
        self.assertEqual(self.client.get("/api/notifications", headers=self.bob).json["total"], 0)
        self.assertEqual(self.client.get(path, headers=self.alice).json["message"], item["message"])
        self.assertTrue(self.client.patch(path, headers=self.alice, json={"read": True}).json["read"])
        self.assertFalse(self.client.patch(path, headers=self.alice, json={"read": False}).json["read"])
        self.assertEqual(self.client.delete(path, headers=self.alice).status_code, 204)
        self.assertEqual(self.client.get(path, headers=self.alice).status_code, 404)

    def test_pagination_filters_and_global_unread(self):
        first = self.add("First", "info")
        second = self.add("Second", "warning")
        third = self.add("Third", "info")
        self.client.patch(f"/api/notifications/{first['id']}", headers=self.alice, json={"read": True})
        result = self.client.get("/api/notifications?page_size=1&page=2", headers=self.alice).json
        self.assertEqual(result["items"][0]["id"], second["id"])
        self.assertEqual((result["total"], result["unread_count"], result["page"], result["page_size"]), (3, 2, 2, 1))
        result = self.client.get("/api/notifications?read=false&type=info", headers=self.alice).json
        self.assertEqual([item["id"] for item in result["items"]], [third["id"]])
        self.assertEqual(result["unread_count"], 2)
        result = self.client.get("/api/notifications?read=true&type=info", headers=self.alice).json
        self.assertEqual(result["total"], 1)
        self.assertEqual(result["unread_count"], 2)

    def test_read_all_ignores_filters_and_other_users(self):
        self.add(kind="info")
        self.add(kind="warning")
        self.add(headers=self.bob)
        result = self.client.post("/api/notifications/read-all?type=info", headers=self.alice)
        self.assertEqual(result.json, {"updated": 2})
        self.assertEqual(self.client.post("/api/notifications/read-all", headers=self.alice).json, {"updated": 0})
        self.assertEqual(self.client.get("/api/notifications", headers=self.bob).json["unread_count"], 1)

    def test_validation(self):
        for query in ("page=0", "page=-1", "page=hello", "page_size=101", "page_size=0", "read=maybe"):
            self.assertEqual(self.client.get(f"/api/notifications?{query}", headers=self.alice).status_code, 400)
        for body in ({}, {"message": " "}, {"message": 8}, {"message": "x", "type": []}):
            self.assertEqual(self.client.post("/api/notifications", headers=self.alice, json=body).status_code, 400)
        item = self.add()
        for value in ("true", 1, None, []):
            self.assertEqual(
                self.client.patch(
                    f"/api/notifications/{item['id']}", headers=self.alice, json={"read": value}
                ).status_code,
                400,
            )

    def test_admin_broadcast(self):
        self.assertEqual(
            self.client.post("/api/admin/broadcast", headers=self.alice, json={"message": "Hello"}).status_code,
            403,
        )
        response = self.client.post("/api/auth/login", json={"username": "admin", "password": "test-admin-password"})
        admin = {"Authorization": f"Bearer {response.json['token']}"}
        self.assertEqual(self.client.get("/api/auth/me", headers=admin).json["is_admin"], True)
        result = self.client.post(
            "/api/admin/broadcast", headers=admin, json={"message": "For everyone", "type": "announcement"}
        )
        self.assertEqual(result.json, {"delivered": 3})
        ids = set()
        for headers in (admin, self.alice, self.bob):
            item = self.client.get("/api/notifications", headers=headers).json["items"][0]
            self.assertEqual((item["message"], item["type"], item["read"]), ("For everyone", "announcement", False))
            ids.add(item["id"])
        self.assertEqual(len(ids), 3)

    def test_persistence_and_admin_disabled_on_restart(self):
        item = self.add("Still here")
        admin_login = self.client.post("/api/auth/login", json={"username": "admin", "password": "test-admin-password"})
        config = {**self.config, "ADMIN_PASSWORD": ""}
        restarted = create_app(config).test_client()
        self.assertEqual(restarted.get(f"/api/notifications/{item['id']}", headers=self.alice).json, item)
        self.assertEqual(
            restarted.post(
                "/api/auth/login", json={"username": "admin", "password": "test-admin-password"}
            ).status_code,
            401,
        )
        self.assertEqual(
            restarted.get(
                "/api/notifications", headers={"Authorization": f"Bearer {admin_login.json['token']}"}
            ).status_code,
            401,
        )


if __name__ == "__main__":
    unittest.main()
