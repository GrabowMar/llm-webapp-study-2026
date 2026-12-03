import os
import tempfile
import unittest

os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="around-import-")

from app import create_app


class StoreFinderTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.config = {"TESTING": True, "DATABASE": self.directory.name + "/stores.sqlite3", "ADMIN_PASSWORD": "test-admin-password"}
        self.app = create_app(self.config)
        self.client = self.app.test_client()
        response = self.client.post("/api/auth/login", json={"username": "admin", "password": "test-admin-password"})
        self.headers = {"Authorization": "Bearer " + response.json["token"]}
        self.store = {"name": "Test Store", "address": "1 Test Street", "phone": "123456", "latitude": 40.73, "longitude": -74.0}

    def tearDown(self):
        self.directory.cleanup()

    def test_public_directory_and_health(self):
        response = self.client.get("/api/stores")
        self.assertEqual(response.status_code, 200)
        items = response.json["items"]
        self.assertEqual(len(items), 8)
        self.assertEqual([x["name"] for x in items], sorted(x["name"] for x in items))
        self.assertEqual(set(items[0]), {"id", "name", "address", "phone", "latitude", "longitude", "distance_km"})
        self.assertIsNone(items[0]["distance_km"])
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})
        self.assertEqual(self.client.get("/api/stores/1").status_code, 200)
        self.assertEqual(self.client.get("/api/stores/999").status_code, 404)
        self.assertEqual(self.client.get("/api/missing").status_code, 404)

    def test_search_and_nearby(self):
        self.assertEqual(len(self.client.get("/api/stores?q=boston").json["items"]), 1)
        items = self.client.get("/api/stores?lat=40.7282&lng=-73.9995&radius=5").json["items"]
        self.assertEqual(len(items), 4)
        self.assertEqual(items[0]["name"], "Bleecker Street")
        self.assertEqual(items[0]["distance_km"], 0)
        self.assertEqual([x["distance_km"] for x in items], sorted(x["distance_km"] for x in items))
        self.assertTrue(all(x["distance_km"] <= 5 for x in items))
        self.assertEqual(len(self.client.get("/api/stores?lat=40.7282&lng=-73.9995&radius=5&q=soho").json["items"]), 1)

    def test_query_validation(self):
        for query in ("lat=10", "lng=20", "lat=91&lng=0", "lat=0&lng=-181", "lat=NaN&lng=0", "radius=0", "radius=-1", "radius=Infinity", "lat=x&lng=0", "lat=&lng=0"):
            with self.subTest(query=query):
                response = self.client.get("/api/stores?" + query)
                self.assertEqual(response.status_code, 400)
                self.assertIn("errors", response.json)

    def test_registration_and_authorization(self):
        body = {"username": "visitor", "password": "visitor-password"}
        self.assertEqual(self.client.post("/api/auth/register", json=body).status_code, 201)
        self.assertEqual(self.client.post("/api/auth/register", json=body).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/register", json={"username": "ADMIN", "password": "x"}).status_code, 409)
        token = self.client.post("/api/auth/login", json=body).json["token"]
        headers = {"Authorization": "Bearer " + token}
        self.assertFalse(self.client.get("/api/auth/me", headers=headers).json["is_admin"])
        for method, url in (("post", "/api/admin/stores"), ("put", "/api/admin/stores/1"), ("delete", "/api/admin/stores/1")):
            self.assertEqual(getattr(self.client, method)(url, json=self.store).status_code, 401)
            self.assertEqual(getattr(self.client, method)(url, json=self.store, headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer made-up"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json=body | {"password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/logout", headers=headers).status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 401)

    def test_store_crud_and_replacement(self):
        response = self.client.post("/api/admin/stores", json=self.store, headers=self.headers)
        self.assertEqual(response.status_code, 201)
        store_id = response.json["id"]
        replacement = {key: value for key, value in self.store.items() if key != "phone"} | {"name": "Updated"}
        response = self.client.put(f"/api/admin/stores/{store_id}", json=replacement, headers=self.headers)
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json["phone"])
        self.assertEqual(response.json["name"], "Updated")
        self.assertEqual(self.client.delete(f"/api/admin/stores/{store_id}", headers=self.headers).status_code, 204)
        self.assertEqual(self.client.get(f"/api/stores/{store_id}").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/admin/stores/{store_id}", headers=self.headers).status_code, 404)

    def test_body_validation(self):
        for body in (None, [], {}, self.store | {"latitude": True}, self.store | {"longitude": 181}, self.store | {"latitude": 10 ** 400}, self.store | {"name": " "}, self.store | {"phone": 123}):
            with self.subTest(body=body):
                response = self.client.post("/api/admin/stores", json=body, headers=self.headers)
                self.assertEqual(response.status_code, 400)
                self.assertIn("errors", response.json)
        self.assertEqual(self.client.post("/api/auth/register", json=[]).status_code, 400)

    def test_restart_and_disabled_admin(self):
        self.client.post("/api/admin/stores", json=self.store, headers=self.headers)
        restarted = create_app(self.config).test_client()
        self.assertEqual(len(restarted.get("/api/stores").json["items"]), 9)
        self.assertEqual(restarted.get("/api/auth/me", headers=self.headers).status_code, 200)
        disabled = create_app(self.config | {"ADMIN_PASSWORD": ""}).test_client()
        self.assertEqual(disabled.post("/api/auth/login", json={"username": "admin", "password": "test-admin-password"}).status_code, 401)
        self.assertEqual(disabled.get("/api/auth/me", headers=self.headers).status_code, 401)

    def test_empty_directory_is_not_reseeded(self):
        for store in self.client.get("/api/stores").json["items"]:
            self.client.delete(f"/api/admin/stores/{store['id']}", headers=self.headers)
        self.assertEqual(create_app(self.config).test_client().get("/api/stores").json, {"items": []})

    def test_password_rotation_revokes_admin_sessions(self):
        rotated = create_app(self.config | {"ADMIN_PASSWORD": "different-password"}).test_client()
        self.assertEqual(rotated.get("/api/auth/me", headers=self.headers).status_code, 401)
        self.assertEqual(rotated.post("/api/auth/login", json={"username": "admin", "password": "test-admin-password"}).status_code, 401)
        self.assertEqual(rotated.post("/api/auth/login", json={"username": "admin", "password": "different-password"}).status_code, 200)

    def test_non_json_requests_return_json_errors(self):
        response = self.client.post("/api/admin/stores", data="not json", headers=self.headers, content_type="application/json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("body", response.json["errors"])
        self.assertEqual(self.client.patch("/api/stores/1").status_code, 405)
        self.assertTrue(self.client.patch("/api/stores/1").is_json)
        response = self.client.post("/api/auth/register", data="x" * 33000, content_type="application/json")
        self.assertEqual(response.status_code, 413)
        self.assertTrue(response.is_json)


if __name__ == "__main__":
    unittest.main()
