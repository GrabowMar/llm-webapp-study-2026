import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from backend.app import create_app


class BillingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = str(Path(self.temp.name) / "billing.sqlite3")
        self.app = create_app({"TESTING": True, "DATABASE": self.path})
        self.client = self.app.test_client()
        self.client.post("/api/auth/register", json={"username": "alex", "password": "test-password"})
        token = self.client.post("/api/auth/login", json={"username": "alex", "password": "test-password"}).json["token"]
        self.headers = {"Authorization": f"Bearer {token}"}

    def tearDown(self):
        self.temp.cleanup()

    def create(self, **changes):
        payload = {"customer_name": "Acme Studio", "plan": "Growth", "monthly_amount": 129.99, "renewal_date": "2026-12-01", "status": "active"}
        payload.update(changes)
        response = self.client.post("/api/subscriptions", json=payload, headers=self.headers)
        self.assertEqual(response.status_code, 201)
        return response.json

    def issue(self, subscription_id, amount=129.99):
        response = self.client.post(f"/api/subscriptions/{subscription_id}/invoices", json={"amount_due": amount, "due_date": "2026-12-01"}, headers=self.headers)
        self.assertEqual(response.status_code, 201)
        return response.json

    def collection(self, subscription_id, outcome):
        return self.client.post(f"/api/subscriptions/{subscription_id}/collections", json={"outcome": outcome}, headers=self.headers)

    def test_public_and_auth(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        self.assertEqual(self.client.get("/api/public/stats").json, {"mrr": 0, "counts": {"active": 0, "past_due": 0, "trial": 0, "cancelled": 0}})
        for method, path in [("get", "/api/subscriptions"), ("post", "/api/subscriptions"), ("get", "/api/subscriptions/1"), ("patch", "/api/subscriptions/1"), ("get", "/api/subscriptions/1/invoices"), ("post", "/api/subscriptions/1/invoices"), ("post", "/api/subscriptions/1/collections")]:
            self.assertEqual(getattr(self.client, method)(path).status_code, 401)
            self.assertEqual(getattr(self.client, method)(path, headers={"Authorization": "Bearer invalid"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "ALEX", "password": "other"}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "alex", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.headers).json["username"], "alex")
        self.client.post("/api/auth/logout", headers=self.headers)
        self.assertEqual(self.client.get("/api/subscriptions", headers=self.headers).status_code, 401)

    def test_shared_workspace_and_restart(self):
        subscription = self.create()
        self.client.post("/api/auth/register", json={"username": "sam", "password": "password"})
        token = self.client.post("/api/auth/login", json={"username": "sam", "password": "password"}).json["token"]
        headers = {"Authorization": f"Bearer {token}"}
        response = self.client.patch(f"/api/subscriptions/{subscription['id']}", json={"plan": "Enterprise"}, headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["customer_name"], subscription["customer_name"])
        restarted = create_app({"TESTING": True, "DATABASE": self.path}).test_client()
        self.assertEqual(restarted.get("/api/subscriptions", headers=self.headers).json["items"][0]["plan"], "Enterprise")
        with closing(sqlite3.connect(self.path)) as db:
            self.assertNotEqual(db.execute("SELECT password_hash FROM users LIMIT 1").fetchone()[0], "test-password")
            self.assertNotEqual(db.execute("SELECT token_hash FROM sessions LIMIT 1").fetchone()[0], token)

    def test_filters_pagination_and_patch(self):
        first = self.create(customer_name="North Studio", plan="Starter", status="trial")
        second = self.create(customer_name="Acme Labs")
        third = self.create(customer_name="100% Design", status="past_due")
        page = self.client.get("/api/subscriptions?page_size=2", headers=self.headers).json
        self.assertEqual([row["id"] for row in page["items"]], [third["id"], second["id"]])
        self.assertEqual(page["total"], 3)
        self.assertEqual(self.client.get("/api/subscriptions?page=2&page_size=2", headers=self.headers).json["items"][0]["id"], first["id"])
        for query in ("q=acme&status=active&plan=Growth", "q=%25"):
            self.assertEqual(self.client.get("/api/subscriptions?" + query, headers=self.headers).json["total"], 1)
        response = self.client.patch(f"/api/subscriptions/{second['id']}", json={"monthly_amount": 24.125}, headers=self.headers)
        self.assertEqual(response.json["monthly_amount"], 24.13)
        self.assertEqual(response.json["failed_payment_count"], 0)
        self.assertEqual(response.json["created_at"], second["created_at"])
        self.assertEqual(self.client.patch(f"/api/subscriptions/{first['id']}", json={}, headers=self.headers).json, first)

    def test_mrr(self):
        for status, amount in [("active", 10.01), ("past_due", 20.02), ("trial", 100), ("cancelled", 200)]:
            self.create(status=status, monthly_amount=amount)
        stats = self.client.get("/api/public/stats").json
        self.assertEqual(stats["mrr"], 30.03)
        self.assertEqual(stats["counts"], dict.fromkeys(("active", "past_due", "trial", "cancelled"), 1))

    def test_collection_lifecycle(self):
        subscription = self.create()
        sid = subscription["id"]
        self.assertEqual(self.collection(sid, "failed").status_code, 409)
        first = self.issue(sid, 10.10)
        second = self.issue(sid, 20.20)
        self.assertEqual(first["status"], "open")
        self.assertIsNone(first["paid_at"])
        for count in (1, 2):
            result = self.collection(sid, "failed")
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json["subscription"]["failed_payment_count"], count)
            self.assertEqual(result.json["subscription"]["status"], "past_due")
        result = self.collection(sid, "succeeded").json
        self.assertEqual(result["subscription"]["status"], "active")
        self.assertEqual(result["subscription"]["failed_payment_count"], 0)
        self.assertEqual(result["invoice_count"], 2)
        self.assertEqual(result["amount"], 30.3)
        invoices = self.client.get(f"/api/subscriptions/{sid}/invoices", headers=self.headers).json["items"]
        self.assertEqual([row["id"] for row in invoices], [second["id"], first["id"]])
        self.assertTrue(all(row["status"] == "paid" and row["paid_at"] for row in invoices))
        self.assertEqual(self.collection(sid, "succeeded").status_code, 409)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM collection_runs").fetchone()[0], 3)

    def test_cancelled_collections_do_not_reactivate(self):
        sid = self.create(status="cancelled")["id"]
        self.issue(sid)
        self.assertEqual(self.collection(sid, "failed").json["subscription"]["status"], "cancelled")
        self.assertEqual(self.collection(sid, "succeeded").json["subscription"]["status"], "cancelled")
        self.assertEqual(self.client.get("/api/public/stats").json["mrr"], 0)

    def test_validation_and_not_found(self):
        for changes in [{"monthly_amount": -1}, {"monthly_amount": True}, {"monthly_amount": "NaN"}, {"monthly_amount": "Infinity"}, {"renewal_date": "2026-02-30"}, {"status": "unknown"}, {"customer_name": " "}, {"plan": None}, {"failed_payment_count": 5}]:
            payload = {"customer_name": "Acme", "plan": "Growth", "monthly_amount": 10, "renewal_date": "2026-12-01"}
            payload.update(changes)
            self.assertEqual(self.client.post("/api/subscriptions", json=payload, headers=self.headers).status_code, 400)
        for query in ("page=0", "page=abc", "page_size=101", "status=invalid", "page=999999999999999999999"):
            self.assertEqual(self.client.get("/api/subscriptions?" + query, headers=self.headers).status_code, 400)
        for path in ("/api/subscriptions/999", "/api/subscriptions/999/invoices"):
            self.assertEqual(self.client.get(path, headers=self.headers).status_code, 404)
        self.assertEqual(self.client.get("/api/unknown").status_code, 404)
        self.assertEqual(self.client.post("/api/auth/register", json=[]).status_code, 400)


if __name__ == "__main__":
    unittest.main()
