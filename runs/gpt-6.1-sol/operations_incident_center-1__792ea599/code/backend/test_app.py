import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from app import TARGETS, create_app, timestamp, utcnow


class IncidentApiTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.database = str(Path(self.directory.name) / "test.sqlite3")
        self.app = create_app({"TESTING": True, "DATABASE": self.database})
        self.client = self.app.test_client()
        self.register("alice")
        self.headers = self.login("alice")

    def tearDown(self):
        self.directory.cleanup()

    def register(self, username):
        return self.client.post("/api/auth/register", json={"username": username, "password": "safe-password-123"})

    def login(self, username):
        response = self.client.post("/api/auth/login", json={"username": username, "password": "safe-password-123"})
        self.assertEqual(response.status_code, 200)
        return {"Authorization": "Bearer " + response.json["token"]}

    def open(self, **changes):
        data = {"title": "Elevated API errors", "service": "Payments API", "severity": "sev2", **changes}
        response = self.client.post("/api/incidents", headers=self.headers, json=data)
        self.assertEqual(response.status_code, 201, response.json)
        return response.json

    def patch(self, incident_id, **changes):
        return self.client.patch(f"/api/incidents/{incident_id}", headers=self.headers, json=changes)

    def test_authentication_and_validation(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        self.assertEqual(self.register("Alice").status_code, 409)
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "", "password": "x"}).status_code, 400)
        self.assertEqual(self.client.post("/api/auth/login", json={"username": "alice", "password": "wrong"}).status_code, 401)
        for method, path in (("get", "/api/incidents"), ("post", "/api/incidents"),
                             ("get", "/api/incidents/1"), ("patch", "/api/incidents/1"),
                             ("get", "/api/incidents/1/timeline"), ("post", "/api/incidents/1/timeline")):
            self.assertEqual(getattr(self.client, method)(path).status_code, 401)
            self.assertEqual(getattr(self.client, method)(path, headers={"Authorization": "Bearer fake"}).status_code, 401)
        invalid = self.client.post("/api/incidents", headers=self.headers, json={"title": "", "severity": "sev0"})
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(set(invalid.json["errors"]), {"title", "service", "severity"})
        self.assertEqual(self.client.get("/api/nonexistent").status_code, 404)

    def test_resolution_targets_and_partial_updates(self):
        for severity, minutes in TARGETS.items():
            incident = self.open(severity=severity)
            self.assertEqual(datetime.fromisoformat(incident["sla_due_at"]) - datetime.fromisoformat(incident["opened_at"]), timedelta(minutes=minutes))
            self.assertFalse(incident["sla_breached"])
            self.assertEqual(incident["status"], "investigating")
            self.assertEqual(incident["opened_by"], "alice")
        updated = self.patch(incident["id"], commander="bob", severity="sev1").json
        self.assertEqual(updated["title"], incident["title"])
        self.assertEqual(updated["commander"], "bob")
        self.assertEqual(updated["opened_at"], incident["opened_at"])
        self.assertEqual(datetime.fromisoformat(updated["sla_due_at"]) - datetime.fromisoformat(updated["opened_at"]), timedelta(minutes=60))
        self.assertEqual(self.patch(incident["id"], opened_at="fake").status_code, 400)
        self.assertEqual(self.patch(incident["id"], severity=[]).status_code, 400)

    def test_status_timeline_reopening_and_team_permissions(self):
        incident = self.open()
        self.register("bob")
        self.headers = self.login("bob")
        updated = self.patch(incident["id"], status="identified").json
        self.assertIsNone(updated["resolved_at"])
        event = self.client.post(f"/api/incidents/{incident['id']}/timeline", headers=self.headers,
                                 json={"type": "update", "message": "Rolling back the deployment."})
        self.assertEqual(event.status_code, 201)
        self.assertEqual(event.json["author"], "bob")
        self.assertEqual(self.client.get(f"/api/incidents/{incident['id']}", headers=self.headers).json["status"], "identified")
        resolved = self.patch(incident["id"], status="resolved").json
        self.assertIsNotNone(resolved["resolved_at"])
        same = self.patch(incident["id"], status="resolved").json
        self.assertEqual(same["resolved_at"], resolved["resolved_at"])
        reopened = self.patch(incident["id"], status="investigating").json
        self.assertIsNone(reopened["resolved_at"])
        self.assertEqual(reopened["reopen_count"], 1)
        self.assertEqual(reopened["opened_at"], incident["opened_at"])
        timeline = self.client.get(f"/api/incidents/{incident['id']}/timeline", headers=self.headers).json["items"]
        self.assertEqual(len(timeline), 4)
        self.assertEqual(timeline[0]["type"], "status_change")
        self.assertIn("investigating to identified", timeline[0]["message"])
        self.assertEqual([event["created_at"] for event in timeline], sorted(event["created_at"] for event in timeline))
        self.assertEqual(self.client.delete(f"/api/incidents/{incident['id']}", headers=self.headers).status_code, 405)

    def test_filters_paging_and_missing_records(self):
        first = self.open(title="First outage", severity="sev1")
        second = self.open(title="Second outage", severity="sev2")
        self.patch(first["id"], status="resolved")
        page = self.client.get("/api/incidents?page_size=1", headers=self.headers).json
        self.assertEqual(page["total"], 2)
        self.assertEqual(page["items"][0]["id"], second["id"])
        page2 = self.client.get("/api/incidents?page_size=1&page=2", headers=self.headers).json
        self.assertEqual(page2["items"][0]["id"], first["id"])
        for query in ("severity=sev1", "status=resolved", "open=false", "q=First"):
            results = self.client.get("/api/incidents?" + query, headers=self.headers).json
            self.assertEqual(results["items"][0]["id"], first["id"])
            self.assertEqual(results["total"], 1)
        self.assertEqual(self.client.get("/api/incidents?open=true", headers=self.headers).json["total"], 1)
        self.assertEqual(self.client.get("/api/incidents?q=%25", headers=self.headers).json["total"], 0)
        for query in ("page=0", "page=x", "page_size=101", "severity=sev0", "status=bad", "open=maybe"):
            self.assertEqual(self.client.get("/api/incidents?" + query, headers=self.headers).status_code, 400)
        self.assertEqual(self.client.get("/api/incidents/999", headers=self.headers).status_code, 404)
        self.assertEqual(self.client.get("/api/incidents/999/timeline", headers=self.headers).status_code, 404)

    def test_stats_breach_and_persistence(self):
        import sqlite3
        first = self.open(severity="sev1")
        second = self.open(severity="sev3")
        with sqlite3.connect(self.database) as connection:
            connection.execute("UPDATE incidents SET opened_at = ? WHERE id = ?", (timestamp(utcnow() - timedelta(hours=2)), first["id"]))
        connection.close()
        self.assertTrue(self.client.get(f"/api/incidents/{first['id']}", headers=self.headers).json["sla_breached"])
        self.patch(second["id"], status="resolved")
        stats = self.client.get("/api/public/stats").json
        self.assertEqual(stats, {"open_total": 1, "open_by_severity": {"sev1": 1, "sev2": 0, "sev3": 0, "sev4": 0},
                                 "sla_breached_open": 1, "resolved_last_30_days": 1})
        resolved = self.patch(first["id"], status="resolved").json
        self.assertTrue(resolved["sla_breached"])
        fresh = create_app({"TESTING": True, "DATABASE": self.database}).test_client()
        self.assertEqual(fresh.get(f"/api/incidents/{first['id']}", headers=self.headers).json["status"], "resolved")
        self.assertEqual(fresh.get("/api/public/stats").json["resolved_last_30_days"], 2)
        self.assertEqual(fresh.post("/api/auth/logout", headers=self.headers).status_code, 200)
        self.assertEqual(fresh.get("/api/incidents", headers=self.headers).status_code, 401)

    def test_sla_boundaries_and_resolution_window(self):
        fixed = utcnow()
        with patch("app.utcnow", return_value=fixed):
            incident = self.open(severity="sev1")
        path = f"/api/incidents/{incident['id']}"
        with patch("app.utcnow", return_value=fixed + timedelta(minutes=60)):
            self.assertFalse(self.client.get(path, headers=self.headers).json["sla_breached"])
        with patch("app.utcnow", return_value=fixed + timedelta(minutes=60, seconds=1)):
            self.assertTrue(self.client.get(path, headers=self.headers).json["sla_breached"])
            self.assertEqual(self.client.get("/api/public/stats").json["sla_breached_open"], 1)
        with patch("app.utcnow", return_value=fixed + timedelta(minutes=59)):
            self.patch(incident["id"], status="resolved")
        with patch("app.utcnow", return_value=fixed + timedelta(days=31)):
            self.headers = self.login("alice")
            self.assertFalse(self.client.get(path, headers=self.headers).json["sla_breached"])
            self.assertEqual(self.client.get("/api/public/stats").json["resolved_last_30_days"], 0)
        self.patch(incident["id"], severity="sev4")
        self.assertFalse(self.client.get(path, headers=self.headers).json["sla_breached"])

    def test_invalid_payloads_and_event_author(self):
        incident = self.open()
        for payload in (None, [], "invalid"):
            response = self.client.patch(f"/api/incidents/{incident['id']}", headers=self.headers, json=payload)
            self.assertEqual(response.status_code, 400)
        for value in (None, [], {}, 5):
            self.assertEqual(self.patch(incident["id"], severity=value).status_code, 400)
            self.assertEqual(self.patch(incident["id"], title=value).status_code, 400)
        timeline_path = f"/api/incidents/{incident['id']}/timeline"
        self.assertEqual(self.client.post(timeline_path, headers=self.headers, json={"message": " "}).status_code, 400)
        self.assertEqual(self.client.post(timeline_path, headers=self.headers, json={"message": "Status observation", "type": "status_change"}).status_code, 201)
        event = self.client.post(timeline_path, headers=self.headers, json={"message": "Observed impact", "author": "bob", "status": "resolved"}).json
        self.assertEqual(event["author"], "alice")
        self.assertEqual(event["type"], "note")
        self.assertEqual(self.client.get(f"/api/incidents/{incident['id']}", headers=self.headers).json["status"], "investigating")
        self.assertEqual(self.patch(incident["id"]).json["title"], incident["title"])


if __name__ == "__main__":
    unittest.main()
