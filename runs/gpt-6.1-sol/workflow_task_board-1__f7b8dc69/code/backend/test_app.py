import hashlib
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

from app import create_app


class BoardTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.path = str(Path(self.directory.name) / "board.sqlite3")
        self.app = create_app({"TESTING": True, "DATABASE": self.path})
        self.client = self.app.test_client()
        self.client.post("/api/auth/register", json={"username": "alice", "password": "a-good-password"})
        self.token = self.client.post("/api/auth/login", json={"username": "alice", "password": "a-good-password"}).json["token"]
        self.headers = {"Authorization": f"Bearer {self.token}"}

    def tearDown(self):
        self.directory.cleanup()

    def create(self, title="A task", status="todo", priority="medium"):
        response = self.client.post("/api/tasks", json={"title": title, "status": status, "priority": priority}, headers=self.headers)
        self.assertEqual(response.status_code, 201)
        return response.json

    def patch(self, task, body):
        return self.client.patch(f"/api/tasks/{task['id']}", json=body, headers=self.headers)

    def assert_positions(self):
        tasks = self.client.get("/api/tasks").json["items"]
        for status in ("todo", "in_progress", "done"):
            positions = [task["position"] for task in tasks if task["status"] == status]
            self.assertEqual(positions, list(range(1, len(positions) + 1)))
        return tasks

    def test_health_and_public_read(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        self.assertEqual(self.client.get("/api/tasks").json, {"items": [], "total": 0, "counts": {"todo": 0, "in_progress": 0, "done": 0}})
        task = self.create()
        self.assertEqual(self.client.get(f"/api/tasks/{task['id']}").json, task)
        self.assertEqual(set(task), {"id", "title", "description", "status", "priority", "position", "updated_at"})

    def test_auth_and_shared_permissions(self):
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "bob", "password": "b-good-password"}).status_code, 201)
        response = self.client.post("/api/auth/login", json={"username": "bob", "password": "b-good-password"})
        self.assertEqual(response.status_code, 200)
        headers = {"Authorization": f"Bearer {response.json['token']}"}
        task = self.create()
        self.assertEqual(self.client.patch(f"/api/tasks/{task['id']}", json={"title": "Bob’s edit"}, headers=headers).status_code, 200)
        self.assertEqual(self.client.delete(f"/api/tasks/{task['id']}", headers=headers).status_code, 204)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "alice", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "ALICE", "password": "a-good-password"}).status_code, 409)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.headers).json, {"username": "alice"})

    def test_unauthenticated_writes_and_revocation(self):
        task = self.create()
        for headers in ({}, {"Authorization": "Bearer invalid"}, {"Authorization": "Basic abc"}):
            self.assertEqual(self.client.post("/api/tasks", json={"title": "No"}, headers=headers).status_code, 401)
            self.assertEqual(self.client.patch(f"/api/tasks/{task['id']}", json={"title": "No"}, headers=headers).status_code, 401)
            self.assertEqual(self.client.delete(f"/api/tasks/{task['id']}", headers=headers).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.headers).status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.headers).status_code, 401)

    def test_expired_token(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("UPDATE sessions SET expires_at = ? WHERE token_hash = ?", ("2000-01-01T00:00:00+00:00", hashlib.sha256(self.token.encode()).hexdigest()))
        self.assertEqual(self.client.get("/api/auth/me", headers=self.headers).status_code, 401)

    def test_defaults_and_validation(self):
        response = self.client.post("/api/tasks", json={"title": "  A small step  "}, headers=self.headers)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["title"], "A small step")
        self.assertEqual(response.json["description"], "")
        self.assertEqual(response.json["status"], "todo")
        self.assertEqual(response.json["priority"], "medium")
        for body, field in (({}, "title"), ({"title": "  "}, "title"), ({"title": "a" * 201}, "title"), ({"title": "test", "description": 7}, "description"), ({"title": "test", "description": "a" * 5001}, "description"), ({"title": "test", "status": "invalid"}, "status"), ({"title": "test", "priority": "urgent"}, "priority"), ({"title": "test", "id": 3}, "id")):
            response = self.client.post("/api/tasks", json=body, headers=self.headers)
            self.assertEqual(response.status_code, 400)
            self.assertIn(field, response.json["errors"])
        self.assertEqual(self.client.post("/api/tasks", json=[], headers=self.headers).status_code, 400)
        self.assertEqual(self.client.post("/api/tasks", data="{broken", content_type="application/json", headers=self.headers).status_code, 400)

    def test_account_validation(self):
        response = self.client.post("/api/auth/register", json={"username": "a", "password": "short"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("username", response.json["errors"])
        self.assertIn("password", response.json["errors"])
        self.assertEqual(self.client.post("/api/auth/login", json={}).status_code, 400)
        with closing(sqlite3.connect(self.path)) as db, db:
            password_hash = db.execute("SELECT password_hash FROM users WHERE username = 'alice'").fetchone()[0]
            self.assertNotEqual(password_hash, "a-good-password")
            token_hash = db.execute("SELECT token_hash FROM sessions").fetchone()[0]
            self.assertNotEqual(token_hash, self.token)

    def test_column_order_counts_and_filters(self):
        self.create("Done first", "done", "high")
        self.create("Doing", "in_progress", "low")
        first = self.create("To do first", priority="high")
        second = self.create("To do second")
        result = self.client.get("/api/tasks").json
        self.assertEqual([task["status"] for task in result["items"]], ["todo", "todo", "in_progress", "done"])
        self.assertEqual([task["id"] for task in result["items"][:2]], [first["id"], second["id"]])
        self.assertEqual(result["counts"], {"todo": 2, "in_progress": 1, "done": 1})
        filtered = self.client.get("/api/tasks?priority=high").json
        self.assertEqual(filtered["total"], 2)
        self.assertEqual(filtered["counts"], {"todo": 1, "in_progress": 0, "done": 1})
        self.assertEqual(self.client.get("/api/tasks?status=todo&priority=high").json["total"], 1)
        self.assertEqual(self.client.get("/api/tasks?status=invalid").status_code, 400)
        self.assertEqual(self.client.get("/api/tasks?priority=invalid").status_code, 400)
        self.assert_positions()

    def test_partial_update_and_reordering(self):
        first, second, third = (self.create(title) for title in ("First", "Second", "Third"))
        response = self.patch(third, {"position": 1})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([task["id"] for task in self.assert_positions()], [third["id"], first["id"], second["id"]])
        self.assertEqual(self.patch(third, {"position": 3}).status_code, 200)
        self.assertEqual([task["id"] for task in self.assert_positions()], [first["id"], second["id"], third["id"]])
        response = self.patch(first, {"description": "Just some context"})
        self.assertEqual(response.json["title"], first["title"])
        self.assertEqual(response.json["priority"], first["priority"])
        self.assertEqual(response.json["position"], first["position"])
        self.assertEqual(response.json["description"], "Just some context")
        self.assertNotEqual(response.json["updated_at"], first["updated_at"])
        unchanged = self.patch(first, {})
        self.assertEqual(unchanged.json, response.json)

    def test_move_and_delete_close_gaps(self):
        first, second, third = (self.create(title) for title in ("First", "Second", "Third"))
        done = self.create("Already done", "done")
        moved = self.patch(second, {"status": "done", "position": 1})
        self.assertEqual(moved.status_code, 200)
        self.assertEqual(moved.json["position"], 1)
        items = self.assert_positions()
        self.assertEqual([task["id"] for task in items], [first["id"], third["id"], second["id"], done["id"]])
        self.assertEqual(self.patch(first, {"status": "done"}).json["position"], 3)
        self.assert_positions()
        self.assertEqual(self.client.delete(f"/api/tasks/{second['id']}", headers=self.headers).status_code, 204)
        self.assert_positions()
        self.assertEqual(self.client.get(f"/api/tasks/{second['id']}").status_code, 404)

    def test_invalid_position_rolls_back(self):
        first = self.create()
        self.create("Done", "done")
        before = self.client.get("/api/tasks").json
        for position in (0, -1, True, 1.5, "1", None, 100):
            response = self.patch(first, {"status": "done", "position": position})
            self.assertEqual(response.status_code, 400)
            self.assertIn("position", response.json["errors"])
            self.assertEqual(self.client.get("/api/tasks").json, before)

    def test_persistence_across_restart(self):
        task = self.create("Here to stay")
        restarted = create_app({"TESTING": True, "DATABASE": self.path}).test_client()
        self.assertEqual(restarted.get(f"/api/tasks/{task['id']}").json, task)
        self.assertEqual(restarted.get("/api/auth/me", headers=self.headers).status_code, 200)

    def test_concurrent_creates_keep_positions_contiguous(self):
        def create(index):
            with self.app.test_client() as client:
                return client.post("/api/tasks", json={"title": f"Task {index}"}, headers=self.headers).status_code

        with ThreadPoolExecutor(max_workers=6) as pool:
            self.assertEqual(list(pool.map(create, range(20))), [201] * 20)
        self.assertEqual(len(self.assert_positions()), 20)

    def test_unknown_api_is_json(self):
        response = self.client.get("/api/unknown")
        self.assertEqual(response.status_code, 404)
        self.assertTrue(response.is_json)
        self.assertEqual(self.client.get("/api/tasks/9999").status_code, 404)
        self.assertEqual(self.client.patch("/api/tasks/9999", json={}, headers=self.headers).status_code, 404)
        self.assertEqual(self.client.delete("/api/tasks/9999", headers=self.headers).status_code, 404)


if __name__ == "__main__":
    unittest.main()
