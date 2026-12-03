import tempfile
import unittest
from pathlib import Path

from backend.app import create_app


class WeatherAPITest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.path = Path(self.directory.name) / "weather.sqlite3"
        self.app = create_app(self.path)
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()
        self.credentials = {"username": "weatherkeeper", "password": "secure-password"}
        self.client.post("/api/auth/register", json=self.credentials)
        token = self.client.post("/api/auth/login", json=self.credentials).json["token"]
        self.headers = {"Authorization": f"Bearer {token}"}
        self.report = {"city": "Berlin", "country": "Germany", "temperature_c": 14.5, "condition": "Cloudy", "humidity": 70, "wind_kph": 10}

    def tearDown(self):
        self.directory.cleanup()

    def test_health_and_seed_pagination(self):
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        response = self.client.get("/api/weather?page=2&page_size=2").json
        self.assertGreaterEqual(response["total"], 5)
        self.assertEqual(response["page"], 2)
        self.assertEqual(response["page_size"], 2)
        cities = [row["city"] for row in self.client.get("/api/weather").json["items"]]
        self.assertEqual(cities, sorted(cities, key=str.casefold))

    def test_authentication_and_logout(self):
        self.assertEqual(self.client.post("/api/auth/register", json=self.credentials).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/login", json={**self.credentials, "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.headers).json["username"], self.credentials["username"])
        self.assertEqual(self.client.post("/api/weather", json=self.report).status_code, 401)
        self.assertEqual(self.client.put("/api/weather/1", json=self.report).status_code, 401)
        self.assertEqual(self.client.delete("/api/weather/1").status_code, 401)
        self.assertEqual(self.client.post("/api/weather", json=self.report, headers={"Authorization": "Bearer invalid"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.headers).status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.headers).status_code, 401)

    def test_crud_replacement_and_duplicate_city(self):
        created = self.client.post("/api/weather", json={**self.report, "observed_at": "fake"}, headers=self.headers)
        self.assertEqual(created.status_code, 201)
        report = created.json
        self.assertNotEqual(report["observed_at"], "fake")
        self.assertEqual(set(report), {"id", "city", "country", "temperature_c", "condition", "humidity", "wind_kph", "observed_at"})
        self.assertEqual(self.client.post("/api/weather", json={**self.report, "city": "bERLIN"}, headers=self.headers).status_code, 409)
        replaced = self.client.put(f"/api/weather/{report['id']}", json={"city": "Berlin", "temperature_c": 20, "condition": "Sunny"}, headers=self.headers)
        self.assertEqual(replaced.status_code, 200)
        for field in ["country", "humidity", "wind_kph"]:
            self.assertIsNone(replaced.json[field])
        self.assertNotEqual(report["observed_at"], replaced.json["observed_at"])
        self.assertEqual(self.client.get(f"/api/weather/{report['id']}").json, replaced.json)
        self.assertEqual(self.client.delete(f"/api/weather/{report['id']}", headers=self.headers).status_code, 204)
        self.assertEqual(self.client.get(f"/api/weather/{report['id']}").status_code, 404)

    def test_lookups_found_missing_and_recent_order(self):
        self.assertEqual(self.client.get("/api/weather/recent").json, {"items": []})
        self.assertEqual(self.client.get("/api/weather?city=lONDON").json["total"], 1)
        self.assertEqual(self.client.get("/api/weather?city=Atlantis").json["items"], [])
        lookups = self.client.get("/api/weather/recent?limit=2").json["items"]
        self.assertEqual([row["city"] for row in lookups], ["Atlantis", "lONDON"])
        self.assertIs(lookups[0]["found"], False)
        self.assertIs(lookups[1]["found"], True)
        self.assertGreater(lookups[0]["id"], lookups[1]["id"])

    def test_unicode_case_insensitive_uniqueness(self):
        self.assertEqual(self.client.post("/api/weather", json={**self.report, "city": "Straße"}, headers=self.headers).status_code, 201)
        self.assertEqual(self.client.post("/api/weather", json={**self.report, "city": "STRASSE"}, headers=self.headers).status_code, 409)
        self.assertEqual(self.client.get("/api/weather?city=STRASSE").json["total"], 1)

    def test_validation(self):
        for changes, field in [({"humidity": 101}, "humidity"), ({"wind_kph": -1}, "wind_kph"), ({"temperature_c": True}, "temperature_c"), ({"temperature_c": "warm"}, "temperature_c"), ({"temperature_c": 10**400}, "temperature_c"), ({"city": " "}, "city"), ({"condition": ""}, "condition")]:
            response = self.client.post("/api/weather", json={**self.report, **changes}, headers=self.headers)
            self.assertEqual(response.status_code, 400)
            self.assertIn(field, response.json["errors"])
        self.assertEqual(self.client.post("/api/weather", json=[], headers=self.headers).status_code, 400)
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "a", "password": "b"}).status_code, 400)
        for query in ["page=0", "page=x", "page_size=101", "page_size=-1", "city="]:
            self.assertEqual(self.client.get("/api/weather?" + query).status_code, 400)
        self.assertEqual(self.client.get("/api/weather/recent?limit=0").status_code, 400)
        self.assertEqual(self.client.get("/api/unknown").status_code, 404)
        self.assertTrue(self.client.get("/api/unknown").is_json)

    def test_persistence_and_no_reseeding(self):
        self.client.post("/api/weather", json=self.report, headers=self.headers)
        self.client.get("/api/weather?city=Berlin")
        for report in self.client.get("/api/weather").json["items"]:
            self.client.delete(f"/api/weather/{report['id']}", headers=self.headers)
        restarted = create_app(self.path).test_client()
        self.assertEqual(restarted.get("/api/weather").json["total"], 0)
        self.assertEqual(restarted.get("/api/weather/recent").json["items"][0]["city"], "Berlin")
        self.assertEqual(restarted.get("/api/auth/me", headers=self.headers).status_code, 200)


if __name__ == "__main__":
    unittest.main()
