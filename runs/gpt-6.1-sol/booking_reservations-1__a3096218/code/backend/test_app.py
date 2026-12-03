import importlib.util
import os
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

_startup = tempfile.TemporaryDirectory()
_cwd = os.getcwd()
os.chdir(_startup.name)
spec = importlib.util.spec_from_file_location("reservation_app", Path(__file__).with_name("app.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
os.chdir(_cwd)
_startup.cleanup()
create_app = module.create_app


class ReservationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.config = {"TESTING": True, "DATABASE": str(Path(self.directory.name) / "test.sqlite3"), "ADMIN_PASSWORD": "test-admin-password"}
        self.app = create_app(self.config)
        self.client = self.app.test_client()
        self.alice = self.account("alice")
        self.bob = self.account("bob")
        self.body = {"name": "Alice Guest", "email": "alice@example.com", "date": "2026-12-10", "time": "18:00", "party_size": 4, "notes": "Window seat"}

    def tearDown(self):
        self.directory.cleanup()

    def account(self, username):
        response = self.client.post("/api/auth/register", json={"username": username, "password": "test-password"})
        self.assertEqual(response.status_code, 201)
        return self.login(username, "test-password")

    def login(self, username, password):
        response = self.client.post("/api/auth/login", json={"username": username, "password": password})
        self.assertEqual(response.status_code, 200)
        return {"Authorization": "Bearer " + response.json["token"]}

    def book(self, headers=None, **changes):
        return self.client.post("/api/reservations", headers=headers or self.alice, json={**self.body, **changes})

    def test_auth_and_persistence(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        for path in ("/api/reservations", "/api/reservations/1", "/api/admin/reservations"):
            self.assertEqual(self.client.get(path).status_code, 401)
            self.assertEqual(self.client.get(path, headers={"Authorization": "Bearer bad"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "ALICE", "password": "p"}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "Admin", "password": "p"}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "alice", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.book().status_code, 201)
        restarted = create_app(self.config).test_client()
        self.assertEqual(restarted.get("/api/reservations", headers=self.alice).json["total"], 1)
        with closing(sqlite3.connect(self.config["DATABASE"])) as db:
            self.assertNotEqual(db.execute("SELECT password_hash FROM users WHERE username = 'alice'").fetchone()[0], "test-password")
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.alice).status_code, 204)
        self.assertEqual(self.client.get("/api/reservations", headers=self.alice).status_code, 401)

    def test_ownership(self):
        reservation = self.book().json
        path = f"/api/reservations/{reservation['id']}"
        self.assertEqual(self.client.get(path, headers=self.alice).json, reservation)
        for method in ("get", "put", "delete"):
            response = getattr(self.client, method)(path, headers=self.bob, json=self.body)
            self.assertEqual(response.status_code, 404)
        self.assertEqual(self.client.get("/api/reservations", headers=self.bob).json, {"items": [], "total": 0})

    def test_capacity_atomic_updates_and_cancellation(self):
        first = self.book(party_size=12).json
        self.assertEqual(self.book(self.bob, party_size=8).status_code, 201)
        self.assertEqual(self.book(party_size=1).status_code, 409)
        path = f"/api/reservations/{first['id']}"
        self.assertEqual(self.client.put(path, headers=self.alice, json={**self.body, "party_size": 12}).status_code, 200)
        self.assertEqual(self.client.get(path, headers=self.alice).json["created_at"], first["created_at"])
        self.assertEqual(self.client.put(path, headers=self.alice, json={**self.body, "party_size": 13}).status_code, 409)
        self.assertEqual(self.client.get(path, headers=self.alice).json["party_size"], 12)
        self.assertEqual(self.book(time="19:00", party_size=20).status_code, 201)
        self.assertEqual(self.client.put(path, headers=self.alice, json={**self.body, "time": "19:00"}).status_code, 409)
        self.assertEqual(self.client.get(path, headers=self.alice).json["time"], "18:00")
        self.assertEqual(self.client.get("/api/availability?date=2026-12-10").json["items"][0], {"time": "18:00", "booked": 20, "remaining": 0})
        self.assertEqual(self.client.delete(path, headers=self.alice).status_code, 204)
        self.assertEqual(self.book(party_size=12).status_code, 201)

    def test_replacement_clears_notes_and_moves_seats(self):
        first = self.book().json
        body = {key: value for key, value in self.body.items() if key != "notes"}
        response = self.client.put(f"/api/reservations/{first['id']}", headers=self.alice, json={**body, "time": "20:00"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["notes"], "")
        self.assertEqual(self.client.get("/api/availability?date=2026-12-10").json["items"], [{"time": "20:00", "booked": 4, "remaining": 16}])

    def test_lists_and_admin(self):
        self.book(time="20:00")
        self.book(time="17:00")
        self.book(self.bob, date="2026-12-11")
        own = self.client.get("/api/reservations?date=2026-12-10", headers=self.alice).json
        self.assertEqual([item["time"] for item in own["items"]], ["17:00", "20:00"])
        self.assertEqual(own["total"], 2)
        self.assertEqual(self.client.get("/api/admin/reservations", headers=self.alice).status_code, 403)
        admin = self.login("admin", "test-admin-password")
        result = self.client.get("/api/admin/reservations?date=2026-12-10&page=2&page_size=1", headers=admin).json
        self.assertEqual((result["total"], result["page"], result["page_size"], len(result["items"])), (2, 2, 1, 1))
        self.assertEqual(result["items"][0]["time"], "20:00")
        self.assertEqual(self.client.get("/api/admin/reservations?page=0", headers=admin).status_code, 400)
        self.assertEqual(self.client.get("/api/admin/reservations?page_size=101", headers=admin).status_code, 400)
        self.assertEqual(self.client.get("/api/reservations/1", headers=admin).status_code, 404)
        disabled = create_app({**self.config, "ADMIN_PASSWORD": ""}).test_client()
        self.assertEqual(disabled.post("/api/auth/login", json={"username": "admin", "password": "test-admin-password"}).status_code, 401)
        self.assertEqual(disabled.get("/api/admin/reservations", headers=admin).status_code, 401)

    def test_validation(self):
        for changes in ({"party_size": 0}, {"party_size": 21}, {"party_size": True}, {"party_size": 1.5}, {"date": "2026-02-30"}, {"date": "20261210"}, {"time": "24:00"}, {"time": "18:00:00"}, {"email": "bad"}, {"name": ""}):
            self.assertEqual(self.book(**changes).status_code, 400, changes)
        self.assertEqual(self.client.post("/api/reservations", headers=self.alice, json=[]).status_code, 400)
        self.assertEqual(self.client.get("/api/availability").status_code, 400)
        self.assertEqual(self.client.get("/api/availability?date=2026-12-12").json, {"items": []})
        self.assertEqual(self.client.get("/api/not-found").status_code, 404)

    def test_concurrent_capacity(self):
        def attempt(_index):
            with self.app.test_client() as client:
                return client.post("/api/reservations", headers=self.alice, json={**self.body, "party_size": 3}).status_code

        with ThreadPoolExecutor(max_workers=10) as pool:
            results = list(pool.map(attempt, range(12)))
        self.assertEqual(results.count(201), 6)
        self.assertEqual(results.count(409), 6)
        self.assertEqual(self.client.get("/api/availability?date=2026-12-10").json["items"][0]["booked"], 18)


if __name__ == "__main__":
    unittest.main()
