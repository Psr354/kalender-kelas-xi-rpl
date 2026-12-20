import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from werkzeug.security import generate_password_hash


class TestKalenderBackend(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.temp_dir.name) / "test_kalender.sqlite3"
        os.environ["PSR354_DATABASE_PATH"] = str(cls.db_path)
        os.environ["SECRET_KEY"] = "test-secret-key-12345"
        os.environ["ADMIN_EMAIL"] = "admin@example.com"
        os.environ["ADMIN_PASSWORD"] = "admin-password-123"
        os.environ["ALLOWED_ORIGINS"] = "https://kalender.sekeluarga.web.id,http://localhost:5050"

        from server.app import app, init_db
        cls.app = app
        init_db()

    @classmethod
    def tearDownClass(cls):
        cls.temp_dir.cleanup()

    def setUp(self):
        self.client = self.app.test_client()

    def login_admin(self):
        res = self.client.post("/api/login", json={"email": "admin@example.com", "password": "admin-password-123"})
        self.assertEqual(res.status_code, 200)

    def test_health_check(self):
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json(), {"ok": True})

    def test_pwa_static_resources(self):
        with self.client.get("/") as frontend:
            self.assertEqual(frontend.status_code, 200)
            self.assertIn(b'href="/manifest.webmanifest"', frontend.data)
            self.assertIn(b'navigator.serviceWorker.register("/assets/js/service-worker.js"', frontend.data)
            self.assertIn(b'id="notificationToggle"', frontend.data)

        with self.client.get("/manifest.webmanifest") as manifest:
            self.assertEqual(manifest.status_code, 200)
            self.assertIn(manifest.mimetype, ("application/manifest+json", "application/json"))
            self.assertEqual(manifest.get_json()["short_name"], "Kalender Kelas")

        with self.client.get("/assets/js/service-worker.js") as service_worker:
            self.assertEqual(service_worker.status_code, 200)
            self.assertIn(service_worker.mimetype, ("text/javascript", "application/javascript"))
            self.assertEqual(service_worker.headers.get("Service-Worker-Allowed"), "/")
            script = service_worker.get_data(as_text=True)
            self.assertIn('addEventListener("push"', script)
            self.assertIn('addEventListener("notificationclick"', script)

        with self.client.get("/assets/js/notification-helpers.mjs") as helpers:
            self.assertEqual(helpers.status_code, 200)
            self.assertIn(helpers.mimetype, ("text/javascript", "application/javascript"))

        with self.client.get("/assets/js/weekly-template.mjs") as template_module:
            self.assertEqual(template_module.status_code, 200)
            self.assertIn(template_module.mimetype, ("text/javascript", "application/javascript"))

        for icon_path in ("/assets/icons/icon-192.png", "/assets/icons/icon-512.png"):
            with self.client.get(icon_path) as icon:
                self.assertEqual(icon.status_code, 200)
                self.assertEqual(icon.mimetype, "image/png")

    def test_push_config_uses_runtime_public_key_only(self):
        with patch.dict(os.environ, {"VAPID_PUBLIC_KEY": "runtime-public-key"}):
            response = self.client.get("/api/push-config")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"publicKey": "runtime-public-key"})
        self.assertEqual(response.headers.get("Cache-Control"), "no-store")

        with patch.dict(os.environ, {"VAPID_PUBLIC_KEY": ""}):
            response = self.client.get("/api/push-config")
        self.assertEqual(response.get_json(), {"publicKey": None})

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for frontend helper tests")
    def test_notification_helpers(self):
        helper_path = (Path(__file__).resolve().parent.parent / "assets/js/notification-helpers.mjs").as_uri()
        script = """
import assert from "node:assert/strict";
const { notificationStatus, dueReminderCopy } = await import(process.argv[1]);
const unsupported = notificationStatus({ supported: false, permission: "unsupported", available: false, subscribed: false });
const denied = notificationStatus({ supported: true, permission: "denied", available: true, subscribed: false });
const granted = notificationStatus({ supported: true, permission: "granted", available: true, subscribed: false });
const unavailable = notificationStatus({ supported: true, permission: "default", available: false, subscribed: false });
assert.equal(new Set([unsupported, denied, granted, unavailable]).size, 4);
assert.match(unsupported, /tidak didukung/i);
assert.match(denied, /ditolak/i);
assert.match(granted, /Izin notifikasi sudah diberikan/i);
assert.match(unavailable, /tidak tersedia/i);
assert.equal(dueReminderCopy("Presentasi proyek"), "Mulai dalam 15 menit: Presentasi proyek");
"""
        result = subprocess.run(
            ["node", "--input-type=module", "-e", script, helper_path],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_cors_restriction(self):
        # Origin yang tidak diizinkan tidak boleh menerima header Access-Control-Allow-Origin
        res = self.client.get("/api/health", headers={"Origin": "https://attacker.com"})
        self.assertIsNone(res.headers.get("Access-Control-Allow-Origin"))
        res = self.client.get("/api/health", headers={"Origin": "http://kalender.sekeluarga.web.id"})
        self.assertIsNone(res.headers.get("Access-Control-Allow-Origin"))

        # Origin yang diizinkan harus diterima dengan kredensial
        res = self.client.get("/api/health", headers={"Origin": "https://kalender.sekeluarga.web.id"})
        self.assertEqual(res.headers.get("Access-Control-Allow-Origin"), "https://kalender.sekeluarga.web.id")
        self.assertEqual(res.headers.get("Access-Control-Allow-Credentials"), "true")

    def test_sqlite_foreign_keys_enabled(self):
        from server.app import db
        with db() as conn:
            fk = conn.execute("PRAGMA foreign_keys;").fetchone()[0]
            self.assertEqual(fk, 1)

    def test_auth_and_session(self):
        # Status login awal (belum login)
        res = self.client.get("/api/me")
        self.assertEqual(res.status_code, 200)
        self.assertIsNone(res.get_json()["user"])

        # Login gagal dengan kredensial salah
        res = self.client.post("/api/login", json={"email": "admin@example.com", "password": "wrong"})
        self.assertEqual(res.status_code, 401)

        # Login berhasil dengan akun admin
        res = self.client.post("/api/login", json={"email": "admin@example.com", "password": "admin-password-123"})
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["email"], "admin@example.com")
        self.assertTrue(data["isAdmin"])

        # Status login setelah login
        res = self.client.get("/api/me")
        self.assertEqual(res.status_code, 200)
        user = res.get_json()["user"]
        self.assertIsNotNone(user)
        self.assertEqual(user["email"], "admin@example.com")
        self.assertTrue(user["isAdmin"])

    def test_admin_events_crud(self):
        # Tanpa login admin harus ditolak
        res = self.client.post("/api/events", json={"date": "2026-12-01", "title": "Ujian"})
        self.assertEqual(res.status_code, 403)

        self.login_admin()
        # Create event
        res = self.client.post("/api/events", json={"date": "2026-12-01", "title": "Ujian Akhir Semester"})
        self.assertEqual(res.status_code, 201)
        event_id = res.get_json()["id"]

        # Read events (publik)
        public_client = self.app.test_client()
        res = public_client.get("/api/events")
        self.assertEqual(res.status_code, 200)
        events = res.get_json()
        self.assertTrue(any(e["id"] == event_id for e in events))

        # Delete event
        res = self.client.delete(f"/api/events/{event_id}")
        self.assertEqual(res.status_code, 200)

        # Verify deletion
        res = public_client.get("/api/events")
        events = res.get_json()
        self.assertFalse(any(e["id"] == event_id for e in events))

    def test_admin_announcements_crud(self):
        # Tanpa login admin harus ditolak
        res = self.client.post("/api/announcements", json={"text": "Upacara"})
        self.assertEqual(res.status_code, 403)

        self.login_admin()
        # Create announcement
        res = self.client.post("/api/announcements", json={"text": "Upacara bendera hari Senin pukul 06.45 WIB."})
        self.assertEqual(res.status_code, 201)
        item_id = res.get_json()["id"]

        # Read announcements
        res = self.client.get("/api/announcements")
        self.assertEqual(res.status_code, 200)
        items = res.get_json()
        self.assertTrue(any(i["id"] == item_id for i in items))

        # Delete announcement
        res = self.client.delete(f"/api/announcements/{item_id}")
        self.assertEqual(res.status_code, 200)

    def test_user_data_sync(self):
        # Tanpa login harus 401
        payload = {
            "personalTasks": {"2026-11-25": ["Tugas Basis Data"]},
            "dailyPlans": {"2026-11-25": [{"id": "1", "start": "07:00", "end": "08:00", "activity": "Belajar", "completed": True}]},
            "dailyNotes": {"2026-11-25": [{"id": "1", "type": "Ide", "text": "Membuat aplikasi kalender"}]},
            "dataVersion": 1700000000000,
        }
        res = self.client.put("/api/user-data", json=payload)
        self.assertEqual(res.status_code, 401)

        self.login_admin()
        # Simpan data pengguna
        res = self.client.put("/api/user-data", json=payload)
        self.assertEqual(res.status_code, 200)

        # Ambil data pengguna
        res = self.client.get("/api/user-data")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["personalTasks"]["2026-11-25"], ["Tugas Basis Data"])
        self.assertEqual(data["dataVersion"], 1700000000000)

    def test_push_subscription_auth_and_upsert(self):
        subscription = {
            "endpoint": "https://fcm.googleapis.com/send/abc123",
            "keys": {
                "p256dh": "B" + "A" * 86,
                "auth": "A" * 22,
            },
        }

        for method, path, payload in (
            (self.client.put, "/api/push-subscriptions", subscription),
            (self.client.delete, "/api/push-subscriptions", {"endpoint": subscription["endpoint"]}),
            (self.client.get, "/api/push-subscriptions/status", None),
        ):
            response = method(path, json=payload) if payload is not None else method(path)
            self.assertEqual(response.status_code, 401)

        self.login_admin()
        response = self.client.put("/api/push-subscriptions", json=subscription)
        self.assertEqual(response.status_code, 200)

        status = self.client.get("/api/push-subscriptions/status")
        self.assertEqual(status.status_code, 200)
        self.assertEqual(status.get_json(), {"subscribed": True})

        replacement = {
            **subscription,
            "keys": {"p256dh": "BB" + "A" * 85, "auth": "B" * 22},
        }
        response = self.client.put("/api/push-subscriptions", json=replacement)
        self.assertEqual(response.status_code, 200)

        from server.app import db
        with db() as conn:
            rows = conn.execute(
                "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
                (self.client.get("/api/me").get_json()["user"]["id"],),
            ).fetchall()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["p256dh"], replacement["keys"]["p256dh"])
        self.assertEqual(rows[0]["auth"], replacement["keys"]["auth"])

        response = self.client.delete(
            "/api/push-subscriptions",
            json={"endpoint": subscription["endpoint"]},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.client.get("/api/push-subscriptions/status").get_json(),
            {"subscribed": False},
        )

    def test_push_subscription_validation_and_user_isolation(self):
        self.login_admin()
        valid = {
            "endpoint": "https://fcm.googleapis.com/send/abc123",
            "keys": {"p256dh": "B" + "A" * 86, "auth": "A" * 22},
        }
        for payload in (
            {},
            {**valid, "endpoint": "http://fcm.googleapis.com/send/abc123"},
            {**valid, "keys": {"p256dh": "bad", "auth": "A" * 22}},
            {**valid, "keys": {"p256dh": "B" + "A" * 86, "auth": "bad"}},
        ):
            response = self.client.put("/api/push-subscriptions", json=payload)
            self.assertEqual(response.status_code, 400)

        oversized = self.client.put(
            "/api/push-subscriptions",
            data=b"x" * (16 * 1024 + 1),
            content_type="application/json",
        )
        self.assertEqual(oversized.status_code, 413)

        self.assertEqual(self.client.put("/api/push-subscriptions", json=valid).status_code, 200)
        other_client = self.app.test_client()
        from server.app import db
        with db() as conn:
            conn.execute(
                "INSERT INTO users (id, email, password_hash, is_admin, created_at) "
                "VALUES (?, ?, ?, 0, 0)",
                ("other-user", "other@example.com", generate_password_hash("unused")),
            )
        self.assertEqual(
            other_client.post(
                "/api/login",
                json={"email": "other@example.com", "password": "unused"},
            ).status_code,
            200,
        )
        self.assertEqual(
            other_client.get("/api/push-subscriptions/status").get_json(),
            {"subscribed": False},
        )
        self.assertEqual(
            other_client.delete(
                "/api/push-subscriptions",
                json={"endpoint": valid["endpoint"]},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get("/api/push-subscriptions/status").get_json(),
            {"subscribed": True},
        )

    def test_due_notifications_rules(self):
        from datetime import datetime
        from server.app import LOCAL_TZ, due_notifications

        now = datetime(2026, 12, 21, 9, 0, tzinfo=LOCAL_TZ)
        plans = {
            "2026-12-21": [
                {"id": "soon", "start": "09:10", "activity": "Belajar", "completed": False},
                {"id": "edge", "start": "09:15", "activity": "Edge", "completed": False},
                {"id": "far", "start": "09:16", "activity": "Far", "completed": False},
                {"id": "past", "start": "08:50", "activity": "Past", "completed": False},
                {"id": "now", "start": "09:00", "activity": "Now", "completed": False},
                {"id": "done", "start": "09:05", "activity": "Done", "completed": True},
                {"id": "bad", "start": "xx", "activity": "Bad", "completed": False},
                {"id": "quiet", "start": "09:12", "activity": "Quiet", "completed": False, "remind": False},
            ]
        }
        ids = [item_id for _, item_id, kind, _ in due_notifications(plans, now) if kind == "reminder"]
        self.assertEqual(sorted(ids), ["edge", "soon"])
        reminder = next(p for _, i, _, p in due_notifications(plans, now) if i == "soon")
        self.assertEqual(reminder["body"], "Mulai dalam 15 menit: Belajar")

        # Ringkasan besok hanya setelah pukul 20:00 dan hanya jika ada aktivitas.
        plans["2026-12-22"] = [{"id": "a", "start": "07:30"}, {"id": "b", "start": "06:45"}]
        self.assertFalse([d for d in due_notifications(plans, now) if d[2] == "summary"])
        evening = datetime(2026, 12, 21, 20, 5, tzinfo=LOCAL_TZ)
        summary = [d for d in due_notifications(plans, evening) if d[2] == "summary"]
        self.assertEqual(len(summary), 1)
        self.assertEqual(summary[0][3]["body"], "2 aktivitas, mulai pukul 06:45.")

    def test_next_activity_status_notification(self):
        from datetime import datetime
        from server.app import LOCAL_TZ, due_notifications

        plans = {"2026-12-21": [
            {"id": "a", "start": "09:00", "end": "10:00", "activity": "Belajar", "completed": False},
            {"id": "b", "start": "11:00", "end": "12:00", "activity": "Olahraga", "completed": False},
        ]}

        def nxt(hour, minute, data=plans):
            now = datetime(2026, 12, 21, hour, minute, tzinfo=LOCAL_TZ)
            return [d for d in due_notifications(data, now) if d[2] == "next"]

        self.assertEqual(nxt(4, 0), [])  # terlalu pagi
        before = nxt(8, 0)[0]
        self.assertEqual((before[1], before[3]["body"]), ("a:up", "Belajar • mulai 09:00"))
        self.assertEqual(before[3]["tag"], "next-activity")
        self.assertTrue(before[3]["silent"])
        during = nxt(9, 30)[0]
        self.assertEqual((during[1], during[3]["body"]), ("a:now", "Belajar • berlangsung sampai 10:00"))
        self.assertEqual(nxt(10, 30)[0][1], "b:up")  # a sudah berakhir
        done = {"2026-12-21": [dict(plans["2026-12-21"][0], completed=True)]}
        self.assertEqual(nxt(8, 0, done)[0][1], "all-done")
        self.assertEqual(nxt(8, 0, {}), [])

    def test_notification_sweep_sends_once_and_requires_secret(self):
        from datetime import datetime
        from server.app import LOCAL_TZ, run_notification_sweep

        with patch.dict(os.environ, {"NOTIFICATION_SWEEP_SECRET": "s3cret"}):
            self.assertEqual(self.client.post("/api/internal/notification-sweep").status_code, 403)
            self.assertEqual(
                self.client.post("/api/internal/notification-sweep", headers={"X-Sweep-Secret": "wrong"}).status_code,
                403,
            )
        with patch.dict(os.environ, {"NOTIFICATION_SWEEP_SECRET": ""}):
            self.assertEqual(self.client.post("/api/internal/notification-sweep").status_code, 503)

        self.login_admin()
        subscription = {
            "endpoint": "https://fcm.googleapis.com/send/sweep",
            "keys": {
                "p256dh": "BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A",
                "auth": "AAECAwQFBgcICQoLDA0ODw",
            },
        }
        self.assertEqual(self.client.put("/api/push-subscriptions", json=subscription).status_code, 200)
        self.client.put("/api/user-data", json={
            "dailyPlans": {"2026-12-21": [
                {"id": "sweep-1", "start": "10:10", "activity": "Latihan", "completed": False},
                {"id": "sweep-2", "start": "10:12", "activity": "Selesai", "completed": True},
            ]},
            "dataVersion": 1,
        })

        now_utc = datetime(2026, 12, 21, 10, 0, tzinfo=LOCAL_TZ)
        with patch("server.app.send_push", return_value="sent") as sender:
            first = run_notification_sweep(now_utc)
            second = run_notification_sweep(now_utc)
        self.assertEqual(first["sent"], 2)
        self.assertEqual(sender.call_count, 2)
        bodies = sorted(call[0][1]["body"] for call in sender.call_args_list)
        self.assertEqual(bodies, ["Latihan • mulai 10:10", "Mulai dalam 15 menit: Latihan"])
        self.assertEqual(second["sent"], 0)

        # Kegagalan sementara tidak mengunci notifikasi: sweep berikutnya mencoba lagi.
        later = datetime(2026, 12, 21, 10, 1, tzinfo=LOCAL_TZ)
        with patch("server.app.send_push", return_value="error"):
            self.assertEqual(run_notification_sweep(datetime(2026, 12, 22, 9, 0, tzinfo=LOCAL_TZ))["sent"], 0)

        # Langganan kedaluwarsa dihapus.
        self.client.put("/api/user-data", json={
            "dailyPlans": {"2026-12-21": [{"id": "sweep-3", "start": "10:10", "activity": "Baru"}]},
            "dataVersion": 2,
        })
        with patch("server.app.send_push", return_value="gone"):
            run_notification_sweep(later)
        self.assertEqual(self.client.get("/api/push-subscriptions/status").get_json(), {"subscribed": False})

    def test_weekly_template_roundtrip_and_old_client_keeps_it(self):
        self.login_admin()
        template = {"days": {"1": [{"id": "a", "start": "17:00", "end": "18:00", "activity": "Olahraga"}]}, "autoFill": True}
        res = self.client.put("/api/user-data", json={"weeklyTemplate": template, "dataVersion": 50})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.client.get("/api/user-data").get_json()["weeklyTemplate"], template)

        # Klien lama tidak mengirim weeklyTemplate: template tetap utuh.
        res = self.client.put("/api/user-data", json={"dailyPlans": {}, "dataVersion": 51})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.client.get("/api/user-data").get_json()["weeklyTemplate"], template)

    def test_session_cookie_is_long_lived(self):
        res = self.client.post("/api/login", json={"email": "admin@example.com", "password": "admin-password-123"})
        cookie = res.headers.get("Set-Cookie", "")
        self.assertIn("Expires=", cookie)
        self.assertGreaterEqual(self.app.config["PERMANENT_SESSION_LIFETIME"].days, 365)

    def test_migrates_user_data_without_weekly_template_column(self):
        import sqlite3
        import server.app as backend
        from pathlib import Path as P
        with tempfile.TemporaryDirectory() as tmp:
            old_path = P(tmp) / "old.sqlite3"
            conn = sqlite3.connect(old_path)
            conn.execute("CREATE TABLE user_data (user_id TEXT PRIMARY KEY, personal_tasks TEXT NOT NULL, daily_plans TEXT NOT NULL, daily_notes TEXT NOT NULL, data_version INTEGER NOT NULL, updated_at INTEGER NOT NULL)")
            conn.execute("INSERT INTO user_data VALUES ('u','{}','{}','{}',1,1)")
            conn.commit(); conn.close()
            with patch.object(backend, "DATABASE_PATH", old_path):
                backend.init_db()
                with backend.db() as c:
                    row = c.execute("SELECT weekly_template FROM user_data WHERE user_id = 'u'").fetchone()
            self.assertEqual(row["weekly_template"], "{}")

    def test_push_endpoint_allowlist_blocks_internal_targets(self):
        import server.app as backend

        def clear_subscriptions():
            with backend.db() as conn:
                conn.execute("DELETE FROM push_subscriptions")

        self.addCleanup(clear_subscriptions)
        self.login_admin()
        keys = {
            "p256dh": "BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A",
            "auth": "AAECAwQFBgcICQoLDA0ODw",
        }
        blocked = [
            "https://127.0.0.1:8443/x", "https://10.172.210.53:9200/_cat", "https://localhost/x",
            "https://169.254.169.254/latest/meta-data", "https://evil.example.com/x",
            "https://fcm.googleapis.com.evil.example.com/x", "https://notfcm.googleapis.com/x",
            "https://push.services.mozilla.com.evil.io/x",
        ]
        for endpoint in blocked:
            res = self.client.put("/api/push-subscriptions", json={"endpoint": endpoint, "keys": keys})
            self.assertEqual(res.status_code, 400, endpoint)
        allowed = [
            "https://fcm.googleapis.com/fcm/send/abc",
            "https://updates.push.services.mozilla.com/wpush/v2/abc",
            "https://wns2-par02p.notify.windows.com/w/?token=abc",
            "https://web.push.apple.com/abc",
        ]
        for endpoint in allowed:
            res = self.client.put("/api/push-subscriptions", json={"endpoint": endpoint, "keys": keys})
            self.assertEqual(res.status_code, 200, endpoint)

    def test_send_push_drops_disallowed_legacy_endpoint(self):
        from server.app import send_push
        with patch.dict(os.environ, {"VAPID_PRIVATE_KEY": "x"}):
            result = send_push({"endpoint": "https://127.0.0.1:9200/x", "p256dh": "a", "auth": "b"}, {})
        self.assertEqual(result, "gone")

    def test_login_is_throttled_per_ip_and_per_email(self):
        import server.app as backend
        def wipe():
            with backend.db() as conn:
                conn.execute("DELETE FROM login_failures")
        wipe()
        try:
            # Per email: 10 gagal dari IP berbeda-beda, lalu password benar pun ditolak.
            for i in range(backend.LOGIN_MAX_PER_EMAIL):
                res = self.client.post("/api/login", json={"email": "korban@example.com", "password": "salah"},
                                       environ_overrides={"REMOTE_ADDR": f"203.0.113.{i + 1}"})
                self.assertEqual(res.status_code, 401)
            res = self.client.post("/api/login", json={"email": "korban@example.com", "password": "salah"},
                                   environ_overrides={"REMOTE_ADDR": "203.0.113.200"})
            self.assertEqual(res.status_code, 429)
            self.assertIn("Retry-After", res.headers)

            # Per IP: banyak email berbeda dari satu IP; akun admin dari IP itu ikut dikunci.
            wipe()
            for i in range(backend.LOGIN_MAX_PER_IP):
                self.client.post("/api/login", json={"email": f"x{i}@example.com", "password": "salah"},
                                 environ_overrides={"REMOTE_ADDR": "198.51.100.7"})
            res = self.client.post("/api/login", json={"email": "admin@example.com", "password": "admin-password-123"},
                                   environ_overrides={"REMOTE_ADDR": "198.51.100.7"})
            self.assertEqual(res.status_code, 429)
            # IP lain tidak terpengaruh, dan login sukses menghapus catatan gagalnya.
            res = self.client.post("/api/login", json={"email": "admin@example.com", "password": "admin-password-123"},
                                   environ_overrides={"REMOTE_ADDR": "198.51.100.8"})
            self.assertEqual(res.status_code, 200)
        finally:
            wipe()

    def test_security_headers_present(self):
        res = self.client.get("/api/health")
        self.assertEqual(res.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(res.headers["X-Frame-Options"], "SAMEORIGIN")
        self.assertIn("frame-ancestors 'self'", res.headers["Content-Security-Policy"])
        self.assertNotIn("Strict-Transport-Security", res.headers)  # http biasa
        secure = self.client.get("/api/health", headers={"X-Forwarded-Proto": "https"})
        self.assertIn("max-age=31536000", secure.headers["Strict-Transport-Security"])

    def test_sessions_are_revocable(self):
        creds = {"email": "admin@example.com", "password": "admin-password-123"}
        phone, laptop = self.app.test_client(), self.app.test_client()
        phone.post("/api/login", json=creds)
        laptop.post("/api/login", json=creds)

        # Salinan cookie laptop (misalnya dicuri) berhenti berlaku setelah logout di laptop.
        stolen = self.app.test_client()
        stolen.set_cookie("session", laptop.get_cookie("session").value)
        self.assertIsNotNone(stolen.get("/api/me").get_json()["user"])
        laptop.post("/api/logout")
        self.assertIsNone(stolen.get("/api/me").get_json()["user"])
        self.assertEqual(stolen.get("/api/user-data").status_code, 401)
        # Perangkat lain tidak ikut keluar.
        self.assertIsNotNone(phone.get("/api/me").get_json()["user"])

        # Logout semua perangkat mencabut semua sesi.
        tablet = self.app.test_client()
        tablet.post("/api/login", json=creds)
        phone.put("/api/push-subscriptions", json={
            "endpoint": "https://fcm.googleapis.com/fcm/send/logoutall",
            "keys": {
                "p256dh": "BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A",
                "auth": "AAECAwQFBgcICQoLDA0ODw",
            },
        })
        self.assertEqual(phone.post("/api/logout-all").status_code, 200)
        import server.app as backend
        with backend.db() as conn:
            left = conn.execute("SELECT COUNT(*) FROM push_subscriptions WHERE endpoint LIKE '%logoutall'").fetchone()[0]
        self.assertEqual(left, 0)
        self.assertIsNone(tablet.get("/api/me").get_json()["user"])
        self.assertEqual(self.client.post("/api/logout-all").status_code, 401)

    def test_cookie_without_server_session_is_rejected(self):
        forged = self.app.test_client()
        with forged.session_transaction() as sess:
            sess["user_id"] = "00000000-0000-0000-0000-000000000000"
            sess["is_admin"] = True
        self.assertIsNone(forged.get("/api/me").get_json()["user"])
        self.assertEqual(forged.post("/api/events", json={"date": "2027-01-01", "title": "x"}).status_code, 403)

    def test_admin_rights_follow_database_and_password_change_revokes_sessions(self):
        import server.app as backend
        admin = self.app.test_client()
        admin.post("/api/login", json={"email": "admin@example.com", "password": "admin-password-123"})
        self.assertEqual(admin.post("/api/events", json={"date": "2027-01-01", "title": "ok"}).status_code, 201)
        with backend.db() as conn:
            conn.execute("UPDATE users SET is_admin = 0 WHERE email = 'admin@example.com'")
        try:
            self.assertEqual(admin.post("/api/events", json={"date": "2027-01-01", "title": "x"}).status_code, 403)
        finally:
            with backend.db() as conn:
                conn.execute("UPDATE users SET is_admin = 1 WHERE email = 'admin@example.com'")

        # Admin mengimpor ulang pengguna dengan password baru: sesi lama pengguna itu dicabut.
        admin.post("/api/admin/import-users", json={"users": [{"id": "u-rev", "email": "rev@example.com", "password": "lama-12345"}]})
        user = self.app.test_client()
        self.assertEqual(user.post("/api/login", json={"email": "rev@example.com", "password": "lama-12345"}).status_code, 200)
        self.assertIsNotNone(user.get("/api/me").get_json()["user"])
        admin.post("/api/admin/import-users", json={"users": [{"id": "u-rev", "email": "rev@example.com", "password": "baru-67890"}]})
        self.assertIsNone(user.get("/api/me").get_json()["user"])
        self.assertIsNotNone(admin.get("/api/me").get_json()["user"])  # sesi admin sendiri aman

    def test_logout(self):
        self.login_admin()
        res = self.client.post("/api/logout")
        self.assertEqual(res.status_code, 200)

        # Verifikasi status setelah logout
        res = self.client.get("/api/me")
        self.assertIsNone(res.get_json()["user"])

        # Akses endpoint yang memerlukan login harus ditolak
        res = self.client.get("/api/user-data")
        self.assertEqual(res.status_code, 401)


if __name__ == "__main__":
    unittest.main()
