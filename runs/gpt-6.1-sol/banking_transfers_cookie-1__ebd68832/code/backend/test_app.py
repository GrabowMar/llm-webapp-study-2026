import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

from backend.app import create_app


class BankTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.database = str(Path(self.directory.name) / "bank.sqlite3")
        self.app = create_app({"TESTING": True, "DATABASE": self.database})
        self.client = self.app.test_client()
        self.alice = self.register_and_login("alice")
        self.bob = self.register_and_login("bob")
        self.charlie = self.register_and_login("charlie")

    def tearDown(self):
        self.directory.cleanup()

    def register_and_login(self, username):
        response = self.client.post("/api/auth/register", json={"username": username, "password": "test-password"})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["balance"], "1000.00")
        response = self.client.post("/api/auth/login", json={"username": username, "password": "test-password"})
        self.assertEqual(response.status_code, 200)
        headers = {"Authorization": f"Bearer {response.json['token']}"}
        csrf = self.client.get("/api/auth/csrf", headers=headers)
        self.assertEqual(csrf.status_code, 200)
        headers["X-CSRF-Token"] = csrf.json["csrf_token"]
        return headers

    def transfer(self, amount="10.00", **kwargs):
        return self.client.post(
            "/api/transfers", headers=self.alice,
            json={"to_username": "bob", "amount": amount, **kwargs},
        )

    def balance(self, headers):
        return self.client.get("/api/account", headers=headers).json["balance"]

    def test_health_and_missing_api(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        self.assertEqual(self.client.get("/api/unknown").status_code, 404)

    def test_auth_required(self):
        for path in ("/api/account", "/api/transfers", "/api/transfers/1", "/api/auth/csrf"):
            for headers in ({}, {"Authorization": "Bearer invalid"}):
                self.assertEqual(self.client.get(path, headers=headers).status_code, 401)
        self.assertEqual(self.client.post("/api/transfers", json={}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 401)

    def test_duplicate_username_and_bad_credentials(self):
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "ALICE", "password": "x"}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "alice", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "missing", "password": "wrong"}).status_code, 401)
        for body in ({}, [], {"username": "a b", "password": "x"}, {"username": "valid", "password": ""}):
            self.assertEqual(self.client.post("/api/auth/register", json=body).status_code, 400)

    def test_csrf_is_required_and_session_specific(self):
        for csrf in (None, "wrong", self.bob["X-CSRF-Token"], "é"):
            headers = {"Authorization": self.alice["Authorization"]}
            if csrf is not None:
                headers["X-CSRF-Token"] = csrf
            self.assertEqual(self.client.post("/api/transfers", headers=headers, json={"to_username": "bob", "amount": "1"}).status_code, 403)
            self.assertEqual(self.client.post("/api/auth/logout", headers=headers).status_code, 403)
        self.assertEqual(self.balance(self.alice), "1000.00")

    def test_transfer_balances_direction_and_privacy(self):
        response = self.transfer("123.45", memo="Dinner <script>alert(1)</script>")
        self.assertEqual(response.status_code, 201)
        transfer = response.json
        self.assertEqual(transfer["amount"], "123.45")
        self.assertEqual(transfer["direction"], "out")
        self.assertEqual(transfer["from_username"], "alice")
        self.assertEqual(transfer["to_username"], "bob")
        self.assertEqual(self.balance(self.alice), "876.55")
        self.assertEqual(self.balance(self.bob), "1123.45")
        path = f"/api/transfers/{transfer['id']}"
        self.assertEqual(self.client.get(path, headers=self.bob).json["direction"], "in")
        self.assertEqual(self.client.get(path, headers=self.charlie).status_code, 404)
        self.assertEqual(self.client.get("/api/transfers", headers=self.charlie).json["total"], 0)

    def test_invalid_amounts_do_not_move_money(self):
        for amount in (0, -1, "-0.01", "0.001", "1.0000000000000000000000000000000001", "NaN", "Infinity", "", None, True, {}, [], "100000000000000000000", "1e-10000"):
            with self.subTest(amount=amount):
                self.assertEqual(self.transfer(amount).status_code, 400)
        self.assertEqual(self.balance(self.alice), "1000.00")
        self.assertEqual(self.balance(self.bob), "1000.00")

    def test_raw_json_decimal_precision(self):
        response = self.client.post(
            "/api/transfers", headers=self.alice, content_type="application/json",
            data='{"to_username":"bob","amount":1.0000000000000000000000000000000001}',
        )
        self.assertEqual(response.status_code, 400)

    def test_numeric_amount_and_full_balance(self):
        self.assertEqual(self.transfer(0.01).status_code, 201)
        self.assertEqual(self.transfer("999.99").status_code, 201)
        self.assertEqual(self.balance(self.alice), "0.00")
        self.assertEqual(self.balance(self.bob), "2000.00")
        self.assertEqual(self.transfer("0.01").status_code, 400)

    def test_failed_transfers_are_atomic(self):
        for body in ({"amount": "1000.01"}, {"to_username": "alice"}, {"to_username": "ALICE"}, {"to_username": "missing"}, {"memo": "x" * 281}, {"memo": None}):
            self.assertIn(self.transfer(**body).status_code, (400, 404))
        self.assertEqual(self.balance(self.alice), "1000.00")
        self.assertEqual(self.balance(self.bob), "1000.00")
        self.assertEqual(self.client.get("/api/transfers", headers=self.alice).json["total"], 0)

    def test_database_failure_rolls_back_both_balances(self):
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute("CREATE TRIGGER fail_transfer BEFORE INSERT ON transfers BEGIN SELECT RAISE(ABORT, 'test'); END;")
        with self.assertRaises(sqlite3.IntegrityError):
            self.transfer()
        self.assertEqual(self.balance(self.alice), "1000.00")
        self.assertEqual(self.balance(self.bob), "1000.00")

    def test_paging_is_newest_first(self):
        ids = [self.transfer("1").json["id"] for _ in range(3)]
        first = self.client.get("/api/transfers?page=1&page_size=2", headers=self.bob).json
        self.assertEqual(first["total"], 3)
        self.assertEqual(first["page"], 1)
        self.assertEqual(first["page_size"], 2)
        self.assertEqual([item["id"] for item in first["items"]], list(reversed(ids))[0:2])
        self.assertTrue(all(item["direction"] == "in" for item in first["items"]))
        second = self.client.get("/api/transfers?page=2&page_size=2", headers=self.alice).json
        self.assertEqual([item["id"] for item in second["items"]], ids[0:1])
        self.assertEqual(self.client.get("/api/transfers?page=9", headers=self.alice).json["items"], [])
        for query in ("page=0", "page=-1", "page=abc", "page_size=0", "page_size=101", "page_size=1.5"):
            self.assertEqual(self.client.get(f"/api/transfers?{query}", headers=self.alice).status_code, 400)

    def test_concurrent_transfers_cannot_overdraw(self):
        def send(_):
            with self.app.test_client() as client:
                return client.post("/api/transfers", headers=self.alice, json={"to_username": "bob", "amount": "750.00"}).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(send, range(2)))
        self.assertEqual(sorted(results), [201, 400])
        self.assertEqual(self.balance(self.alice), "250.00")
        self.assertEqual(self.balance(self.bob), "1750.00")

    def test_logout_revokes_token(self):
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.alice).status_code, 200)
        self.assertEqual(self.client.get("/api/account", headers=self.alice).status_code, 401)
        self.assertEqual(self.client.get("/api/auth/csrf", headers=self.alice).status_code, 401)

    def test_expired_session(self):
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute("UPDATE sessions SET expires_at = 0")
        self.assertEqual(self.client.get("/api/account", headers=self.alice).status_code, 401)

    def test_persistence_after_restart(self):
        transfer = self.transfer("50").json
        restarted = create_app({"TESTING": True, "DATABASE": self.database}).test_client()
        self.assertEqual(restarted.get("/api/account", headers=self.alice).json["balance"], "950.00")
        self.assertEqual(restarted.get(f"/api/transfers/{transfer['id']}", headers=self.bob).json["amount"], "50.00")


if __name__ == "__main__":
    unittest.main()
