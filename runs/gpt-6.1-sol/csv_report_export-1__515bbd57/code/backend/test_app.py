import csv
import io
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from backend.app import create_app


class TimesheetTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.database = str(Path(self.temp.name) / "test.sqlite3")
        self.app = create_app({"TESTING": True, "DATABASE": self.database})
        self.client = self.app.test_client()
        self.auth = self.account("alice")

    def tearDown(self):
        self.temp.cleanup()

    def account(self, username):
        credentials = {"username": username, "password": "safe-password"}
        self.assertEqual(self.client.post("/api/auth/register", json=credentials).status_code, 201)
        response = self.client.post("/api/auth/login", json=credentials)
        self.assertEqual(response.status_code, 200)
        return {"Authorization": "Bearer " + response.json["token"]}

    def entry(self, auth=None, **fields):
        body = {"project": "Website", "description": "Design work", "hours": 2.5, "date": "2026-11-17", **fields}
        response = self.client.post("/api/entries", headers=auth or self.auth, json=body)
        self.assertEqual(response.status_code, 201, response.json)
        self.assertEqual(set(response.json), {"id", "project", "description", "hours", "date", "created_at"})
        return response.json

    def test_health_and_auth(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        for endpoint in ("/api/entries", "/api/exports/entries.csv", "/api/exports/summary.csv", "/api/summary", "/api/projects"):
            self.assertEqual(self.client.get(endpoint).status_code, 401)
            self.assertEqual(self.client.get(endpoint, headers={"Authorization": "Bearer invalid"}).status_code, 401)
        duplicate = self.client.post("/api/auth/register", json={"username": "alice", "password": "safe-password"})
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "alice", "password": "wrong-password"}).status_code, 401)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.auth).json, {"username": "alice"})
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.auth).status_code, 204)
        self.assertEqual(self.client.get("/api/entries", headers=self.auth).status_code, 401)

    def test_account_validation(self):
        for body in (None, [], {"username": "", "password": "short"}, {"username": 123, "password": 123}):
            response = self.client.post("/api/auth/register", json=body)
            self.assertEqual(response.status_code, 400)
            self.assertIn("errors", response.json)

    def test_entry_validation(self):
        for fields in ({"project": " "}, {"hours": 0}, {"hours": -1}, {"hours": 25}, {"hours": True}, {"hours": "NaN"}, {"hours": "Infinity"}, {"hours": None}, {"date": "2026-02-30"}, {"date": "20261117"}, {"description": 42}, {"user_id": 2}):
            body = {"project": "Website", "description": "", "hours": 1, "date": "2026-11-17", **fields}
            response = self.client.post("/api/entries", headers=self.auth, json=body)
            self.assertEqual(response.status_code, 400, fields)
        self.assertEqual(self.client.post("/api/entries", headers=self.auth, json={}).status_code, 400)

    def test_paging_filtering_and_order(self):
        oldest = self.entry(date="2026-11-01")
        self.entry(date="2026-11-03", project="Other")
        newest = self.entry(date="2026-11-05")
        response = self.client.get("/api/entries?page_size=1", headers=self.auth).json
        self.assertEqual(response["total"], 3)
        self.assertEqual(response["items"][0]["id"], newest["id"])
        self.assertEqual(response["page"], 1)
        response = self.client.get("/api/entries?project=Website&page=2&page_size=1", headers=self.auth).json
        self.assertEqual(response["items"][0]["id"], oldest["id"])
        self.assertEqual(response["total"], 2)
        response = self.client.get("/api/entries?start_date=2026-11-03&end_date=2026-11-03", headers=self.auth).json
        self.assertEqual(response["total"], 1)
        self.assertEqual(self.client.get("/api/entries?page=100", headers=self.auth).json["items"], [])
        for query in ("page=0", "page_size=101", "page=no", "start_date=bad", "start_date=2026-11-05&end_date=2026-11-01"):
            self.assertEqual(self.client.get("/api/entries?" + query, headers=self.auth).status_code, 400)

    def test_patch_delete_and_ownership(self):
        entry = self.entry()
        endpoint = f"/api/entries/{entry['id']}"
        bob = self.account("bob")
        self.assertEqual(self.client.patch(endpoint, headers=bob, json={"hours": 9}).status_code, 404)
        self.assertEqual(self.client.delete(endpoint, headers=bob).status_code, 404)
        self.assertEqual(self.client.get("/api/entries", headers=bob).json["total"], 0)
        self.assertEqual(self.client.get("/api/projects", headers=bob).json["items"], [])
        self.assertEqual(self.client.get("/api/summary", headers=bob).json["items"], [])
        for filename in ("entries.csv", "summary.csv"):
            response = self.client.get("/api/exports/" + filename, headers=bob)
            self.assertEqual(len(list(csv.reader(io.StringIO(response.text)))), 1)
        patched = self.client.patch(endpoint, headers=self.auth, json={"hours": 3}).json
        self.assertEqual(patched, {**entry, "hours": 3})
        self.assertEqual(self.client.patch(endpoint, headers=self.auth, json={}).json, patched)
        self.assertEqual(self.client.delete(endpoint, headers=self.auth).status_code, 204)
        self.assertEqual(self.client.delete(endpoint, headers=self.auth).status_code, 404)

    def test_csv_roundtrip_and_summary(self):
        text = 'Research, "discovery"\nCafé 日本語'
        self.entry(project="Zeta", description=text, hours=0.1, date="2026-11-01")
        self.entry(project="Zeta", hours=0.2, date="2026-11-02")
        self.entry(project="Alpha", hours=4, date="2026-11-03")
        response = self.client.get("/api/exports/entries.csv?project=Zeta", headers=self.auth)
        self.assertEqual(response.content_type, "text/csv; charset=utf-8")
        self.assertIn("attachment", response.headers["Content-Disposition"])
        rows = list(csv.reader(io.StringIO(response.text, newline="")))
        self.assertEqual(rows[0], ["date", "project", "description", "hours"])
        self.assertEqual(rows[1], ["2026-11-01", "Zeta", text, "0.1"])
        self.assertEqual(rows[2][0], "2026-11-02")
        response = self.client.get("/api/exports/summary.csv", headers=self.auth)
        self.assertEqual(list(csv.reader(io.StringIO(response.text))), [["project", "hours"], ["Alpha", "4.0"], ["Zeta", "0.3"]])
        response = self.client.get("/api/exports/summary.csv?end_date=2026-11-02", headers=self.auth)
        self.assertEqual(list(csv.reader(io.StringIO(response.text)))[1:], [["Zeta", "0.3"]])

    def test_csv_formula_protection(self):
        for payload in ("=1+1", "+SUM(A1)", "-1+2", "@SUM(A1)", "\t=1+1", "\r=1+1", "\n=1+1", "  =1+1", "＝1+1", "\ufeff=1+1", "00123", "1E10", "2026-11-17", "TRUE", "'literal"):
            self.entry(project=payload, description=payload)
        rows = list(csv.reader(io.StringIO(self.client.get("/api/exports/entries.csv", headers=self.auth).text)))
        for row in rows[1:]:
            self.assertTrue(row[1].startswith("'"))
            self.assertTrue(row[2].startswith("'"))
        rows = list(csv.reader(io.StringIO(self.client.get("/api/exports/summary.csv", headers=self.auth).text)))
        for row in rows[1:]:
            self.assertTrue(row[0].startswith("'"))

    def test_persistence_and_hashed_secrets(self):
        self.entry()
        restarted = create_app({"TESTING": True, "DATABASE": self.database}).test_client()
        self.assertEqual(restarted.get("/api/entries", headers=self.auth).json["total"], 1)
        with closing(sqlite3.connect(self.database)) as connection:
            self.assertNotEqual(connection.execute("SELECT password_hash FROM users").fetchone()[0], "safe-password")
            self.assertNotEqual(connection.execute("SELECT token_hash FROM sessions").fetchone()[0], self.auth["Authorization"].split()[1])
            connection.execute("UPDATE sessions SET expires_at = 0")
            connection.commit()
        self.assertEqual(restarted.get("/api/entries", headers=self.auth).status_code, 401)

    def test_unknown_api_is_json(self):
        response = self.client.get("/api/not-found")
        self.assertEqual(response.status_code, 404)
        self.assertIn("error", response.json)


if __name__ == "__main__":
    unittest.main()
