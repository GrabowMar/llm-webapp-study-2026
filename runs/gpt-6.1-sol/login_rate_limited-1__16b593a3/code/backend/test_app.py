import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

from backend.app import create_app


class AccountTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.now = 1_800_000_000.0
        self.config = {
            "TESTING": True,
            "DATABASE": str(Path(self.directory.name) / "accounts.sqlite3"),
            "ADMIN_PASSWORD": "admin-test-password",
            "CLOCK": lambda: self.now,
        }
        self.app = create_app(self.config)
        self.client = self.app.test_client()
        self.register()

    def register(self, username="alice", password="correct-password"):
        return self.client.post(
            "/api/auth/register", json={"username": username, "password": password}
        )

    def login(self, username="alice", password="correct-password", client="127.0.0.1"):
        return self.client.post(
            "/api/auth/login",
            json={"username": username, "password": password},
            environ_overrides={"REMOTE_ADDR": client},
        )

    def authorization(self, username="alice", password="correct-password"):
        return {
            "Authorization": f"Bearer {self.login(username, password).json['token']}"
        }

    def lock(self, username="alice"):
        for _ in range(4):
            self.assertEqual(self.login(username, "wrong").status_code, 401)
        response = self.login(username, "wrong")
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["Retry-After"], "900")
        return response

    def test_registration_and_bearer_account(self):
        response = self.register("bob", "a-password")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.register().status_code, 409)
        self.assertEqual(self.register("admin").status_code, 409)
        headers = self.authorization()
        account = self.client.get("/api/me", headers=headers)
        self.assertEqual(account.status_code, 200)
        self.assertEqual(set(account.json), {"id", "username", "last_login_at"})
        self.assertEqual(account.json["username"], "alice")
        self.assertTrue(account.json["last_login_at"].endswith("Z"))
        for path in ("/api/me", "/api/me/login-attempts", "/api/admin/locks"):
            self.assertEqual(self.client.get(path).status_code, 401)
            self.assertEqual(
                self.client.get(
                    path, headers={"Authorization": "Bearer invalid"}
                ).status_code,
                401,
            )
        with closing(sqlite3.connect(self.config["DATABASE"])) as db:
            digest = db.execute(
                "SELECT password_hash FROM accounts WHERE username='alice'"
            ).fetchone()[0]
            self.assertNotEqual(digest, "correct-password")
            self.assertTrue(digest.startswith("scrypt:"))

    def test_lock_expires_without_extension(self):
        self.lock()
        self.now += 1.25
        response = self.login()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json["code"], "account_locked")
        self.assertEqual(response.headers["Retry-After"], "899")
        self.now += 898.75
        self.assertEqual(self.login().status_code, 200)

    def test_success_resets_consecutive_failures(self):
        for _ in range(4):
            self.login(password="wrong")
        self.assertEqual(self.login().status_code, 200)
        self.lock()

    def test_expired_lock_resets_failures_and_disappears_from_admin_list(self):
        headers = self.authorization("admin", "admin-test-password")
        self.lock()
        self.now += 900
        self.assertEqual(
            self.client.get("/api/admin/locks", headers=headers).json,
            {"items": []},
        )
        self.lock()

    def test_malformed_requests_count_toward_client_limit(self):
        for _ in range(20):
            self.assertEqual(
                self.client.post("/api/auth/login", json={}).status_code, 400
            )
        response = self.login()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json["code"], "rate_limited")
        self.assertEqual(response.headers["Retry-After"], "60")

    def test_locked_attempts_are_in_history_without_extending_lock(self):
        headers = self.authorization()
        self.lock()
        self.now += 10
        response = self.login()
        self.assertEqual(response.headers["Retry-After"], "890")
        history = self.client.get("/api/me/login-attempts", headers=headers).json
        self.assertEqual(len(history["items"]), 7)
        self.assertIs(history["items"][0]["success"], False)
        self.assertIs(history["items"][-1]["success"], True)

    def test_unknown_user_is_locked_and_registration_does_not_bypass(self):
        self.lock("unknown")
        self.assertEqual(self.register("unknown").status_code, 201)
        self.assertEqual(self.login("unknown").status_code, 429)

    def test_client_limit_all_usernames_successes_and_forwarded_headers(self):
        for index in range(20):
            self.assertEqual(self.login(f"missing-{index}", "wrong").status_code, 401)
        response = self.client.post(
            "/api/auth/login",
            json={"username": "alice", "password": "correct-password"},
            headers={"X-Forwarded-For": "8.8.8.8"},
        )
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json["code"], "rate_limited")
        self.assertEqual(response.headers["Retry-After"], "60")
        self.assertEqual(self.login(client="127.0.0.2").status_code, 200)
        self.now += 59.5
        self.assertEqual(self.login().headers["Retry-After"], "1")
        self.now += 0.5
        for _ in range(20):
            self.assertEqual(self.login().status_code, 200)
        self.assertEqual(self.login().status_code, 429)

    def test_history_is_private_newest_first_and_limited(self):
        headers = self.authorization()
        self.register("bob")
        self.login("bob")
        for index in range(25):
            self.now += 61
            self.login(password="wrong" if index % 2 else "correct-password")
        response = self.client.get("/api/me/login-attempts", headers=headers)
        items = response.json["items"]
        self.assertEqual(len(items), 20)
        self.assertEqual(set(items[0]), {"at", "success"})
        self.assertIs(items[0]["success"], True)
        self.assertIs(items[1]["success"], False)
        self.assertEqual(
            [item["at"] for item in items],
            sorted([item["at"] for item in items], reverse=True),
        )

    def test_admin_unlock_and_permissions(self):
        user_headers = self.authorization()
        admin_headers = self.authorization("admin", "admin-test-password")
        self.lock()
        self.assertEqual(
            self.client.get("/api/admin/locks", headers=user_headers).status_code, 403
        )
        self.assertEqual(
            self.client.post(
                "/api/admin/locks/alice/unlock", headers=user_headers
            ).status_code,
            403,
        )
        response = self.client.get("/api/admin/locks", headers=admin_headers)
        self.assertEqual(response.json["items"][0]["username"], "alice")
        self.assertEqual(set(response.json["items"][0]), {"username", "locked_until"})
        self.assertEqual(
            self.client.post(
                "/api/admin/locks/alice/unlock", headers=admin_headers
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get("/api/admin/locks", headers=admin_headers).json,
            {"items": []},
        )
        self.assertEqual(self.login().status_code, 200)
        self.assertEqual(self.login(password="wrong").status_code, 401)

    def test_restart_persists_tokens_locks_and_client_limit(self):
        headers = self.authorization()
        self.lock()
        for index in range(14):
            self.login(f"other-{index}", "wrong")
        restarted = create_app(self.config).test_client()
        self.assertEqual(restarted.get("/api/me", headers=headers).status_code, 200)
        response = restarted.post(
            "/api/auth/login",
            json={"username": "alice", "password": "correct-password"},
        )
        self.assertEqual(response.json["code"], "rate_limited")
        self.now += 60
        response = restarted.post(
            "/api/auth/login",
            json={"username": "alice", "password": "correct-password"},
        )
        self.assertEqual(response.json["code"], "account_locked")

    def test_admin_disabled_or_password_changed_revokes_sessions(self):
        headers = self.authorization("admin", "admin-test-password")
        for password in ("", "new-admin-password"):
            client = create_app(
                {**self.config, "ADMIN_PASSWORD": password}
            ).test_client()
            self.assertEqual(client.get("/api/me", headers=headers).status_code, 401)
            self.assertEqual(
                client.post(
                    "/api/auth/login",
                    json={"username": "admin", "password": "admin-test-password"},
                ).status_code,
                401,
            )
        disabled = create_app({**self.config, "ADMIN_PASSWORD": ""}).test_client()
        self.assertEqual(
            disabled.post(
                "/api/auth/login", json={"username": "admin", "password": ""}
            ).status_code,
            400,
        )

    def test_logout_and_expiration(self):
        headers = self.authorization()
        self.assertEqual(
            self.client.post("/api/auth/logout", headers=headers).status_code, 200
        )
        self.assertEqual(self.client.get("/api/me", headers=headers).status_code, 401)
        headers = self.authorization()
        self.now += 7 * 24 * 60 * 60
        self.assertEqual(self.client.get("/api/me", headers=headers).status_code, 401)

    def test_invalid_json_and_api_not_found(self):
        for body in (
            [],
            {},
            {"username": 42, "password": "x"},
            {"username": "bad/name", "password": "x"},
        ):
            self.assertEqual(
                self.client.post("/api/auth/register", json=body).status_code, 400
            )
            self.assertEqual(
                self.client.post("/api/auth/login", json=body).status_code, 400
            )
        self.assertEqual(self.client.get("/api/not-found").status_code, 404)
        self.assertEqual(self.client.get("/api/health").json, {"status": "ok"})

    def test_simultaneous_failures_are_atomic(self):
        def fail(index):
            with self.app.test_client() as client:
                return client.post(
                    "/api/auth/login",
                    json={"username": "alice", "password": "wrong"},
                    environ_overrides={"REMOTE_ADDR": f"127.0.0.{index + 1}"},
                ).status_code

        with ThreadPoolExecutor(max_workers=8) as executor:
            results = list(executor.map(fail, range(8)))
        self.assertEqual(results.count(401), 4)
        self.assertEqual(results.count(429), 4)
        self.assertEqual(self.login().status_code, 429)


if __name__ == "__main__":
    unittest.main()
