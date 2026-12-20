import base64
import binascii
import hmac
import json
import os
import secrets
import sqlite3
import time
import urllib.request
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from functools import wraps
from pathlib import Path
from urllib.parse import urlsplit
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.middleware.proxy_fix import ProxyFix
from flask import Flask, g, jsonify, request, send_from_directory, session
from flask_cors import CORS


DATABASE_PATH = Path(os.environ.get("PSR354_DATABASE_PATH", "data/kalender.sqlite3"))
DAY_IDS = {"minggu", "senin", "selasa", "rabu", "kamis", "jumat", "sabtu"}
MAX_PUSH_SUBSCRIPTION_SIZE = 16 * 1024
LOCAL_TZ = timezone(timedelta(hours=7))  # WIB; rundown disimpan sebagai waktu dinding lokal kelas
REMINDER_LEAD_MINUTES = 15
# Hanya layanan push resmi browser yang boleh menjadi tujuan push (mencegah SSRF ke jaringan internal).
PUSH_HOST_SUFFIXES = (
    "fcm.googleapis.com",
    "android.googleapis.com",
    ".push.services.mozilla.com",
    ".notify.windows.com",
    ".push.apple.com",
)
PUSH_SEND_TIMEOUT = 10
SESSION_IDLE_MS = 365 * 24 * 3600 * 1000  # sesi tak dipakai setahun dianggap berakhir
SESSION_TOUCH_MS = 24 * 3600 * 1000  # perbarui last_seen paling sering sehari sekali
LOGIN_WINDOW_SECONDS = 15 * 60
LOGIN_MAX_PER_IP = 8
LOGIN_MAX_PER_EMAIL = 10
# Hash palsu agar waktu respons sama untuk email yang ada dan tidak ada.
DUMMY_PASSWORD_HASH = generate_password_hash("tidak-pernah-dipakai")
NEXT_FROM_HOUR = 5  # notifikasi "berikutnya" baru muncul mulai pukul 05:00 WIB
SUMMARY_HOUR = 20 # ringkasan rundown esok hari dikirim mulai pukul 20:00 WIB

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_prefix=1)

secret_key = os.environ.get("SECRET_KEY")
if not secret_key:
    if os.environ.get("FLASK_ENV") == "production":
        raise RuntimeError("SECRET_KEY environment variable is required in production mode.")
    secret_key = "dev-only-change-me"
app.secret_key = secret_key
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024  # 2MB max request payload
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=365)  # sekali login, bertahan setahun (diperpanjang tiap dipakai)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
if os.environ.get("FLASK_ENV") == "production" or os.environ.get("SESSION_COOKIE_SECURE", "").lower() in ("1", "true"):
    app.config["SESSION_COOKIE_SECURE"] = True

allowed_origins_raw = os.environ.get(
    "ALLOWED_ORIGINS",
    "https://kalender.sekeluarga.web.id,http://localhost:5050,http://127.0.0.1:5050",
)
allowed_origins = [o.strip() for o in allowed_origins_raw.split(",") if o.strip()]
CORS(app, supports_credentials=True, origins=allowed_origins)

frontend_env = os.environ.get("PSR354_FRONTEND_DIR")
if frontend_env and Path(frontend_env).is_dir():
    FRONTEND_DIR = Path(frontend_env).resolve()
elif Path("/app/index.html").exists():
    FRONTEND_DIR = Path("/app")
else:
    FRONTEND_DIR = Path(__file__).resolve().parent.parent


@contextmanager
def db():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DATABASE_PATH, timeout=20.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 20000;")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def now_ms():
    return int(time.time() * 1000)


def json_map(value):
    if isinstance(value, dict):
        return value
    return {}


def require_login(handler):
    @wraps(handler)
    def wrapper(*args, **kwargs):
        if not session.get("user_id"):
            return jsonify({"error": "unauthorized"}), 401
        return handler(*args, **kwargs)

    return wrapper


def require_admin(handler):
    @wraps(handler)
    def wrapper(*args, **kwargs):
        if not session.get("is_admin"):
            return jsonify({"error": "forbidden"}), 403
        return handler(*args, **kwargs)

    return wrapper


def init_db():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    init_conn = sqlite3.connect(DATABASE_PATH, timeout=20.0)
    init_conn.execute("PRAGMA journal_mode = WAL;")
    init_conn.close()
    with db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id TEXT PRIMARY KEY,
              email TEXT UNIQUE NOT NULL,
              password_hash TEXT NOT NULL,
              is_admin INTEGER NOT NULL DEFAULT 0,
              created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS events (
              id TEXT PRIMARY KEY,
              date TEXT NOT NULL,
              title TEXT NOT NULL,
              created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS schedule (
              day_id TEXT PRIMARY KEY,
              lessons TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS announcements (
              id TEXT PRIMARY KEY,
              text TEXT NOT NULL,
              created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_data (
              user_id TEXT PRIMARY KEY,
              personal_tasks TEXT NOT NULL,
              daily_plans TEXT NOT NULL,
              daily_notes TEXT NOT NULL,
              data_version INTEGER NOT NULL,
              updated_at INTEGER NOT NULL,
              FOREIGN KEY(user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS push_subscriptions (
              user_id TEXT NOT NULL,
              endpoint TEXT NOT NULL,
              p256dh TEXT NOT NULL,
              auth TEXT NOT NULL,
              updated_at INTEGER NOT NULL,
              PRIMARY KEY(user_id, endpoint),
              FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS user_sessions (
              sid TEXT PRIMARY KEY,
              user_id TEXT NOT NULL,
              created_at INTEGER NOT NULL,
              last_seen INTEGER NOT NULL,
              FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);

            CREATE TABLE IF NOT EXISTS login_failures (
              ts INTEGER NOT NULL,
              ip TEXT NOT NULL,
              email TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_login_failures_ts ON login_failures(ts);

            CREATE TABLE IF NOT EXISTS notification_deliveries (
              user_id TEXT NOT NULL,
              plan_date TEXT NOT NULL,
              item_id TEXT NOT NULL,
              kind TEXT NOT NULL,
              sent_at INTEGER NOT NULL,
              PRIMARY KEY(user_id, plan_date, item_id, kind),
              FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )
        columns = {row["name"] for row in conn.execute("PRAGMA table_info(user_data)")}
        if "weekly_template" not in columns:
            conn.execute("ALTER TABLE user_data ADD COLUMN weekly_template TEXT NOT NULL DEFAULT '{}'")
        admin_email = os.environ.get("ADMIN_EMAIL")
        admin_password = os.environ.get("ADMIN_PASSWORD")
        if admin_email and admin_password:
            existing = conn.execute("SELECT id FROM users WHERE email = ?", (admin_email,)).fetchone()
            if not existing:
                conn.execute(
                    "INSERT INTO users (id, email, password_hash, is_admin, created_at) VALUES (?, ?, ?, 1, ?)",
                    (str(uuid.uuid4()), admin_email, generate_password_hash(admin_password), now_ms()),
                )


# Inisialisasi skema database saat modul dimuat agar otomatis aktif di bawah Gunicorn
init_db()


@app.after_request
def security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    # CSP dibatasi pada hal yang tidak mengganggu CDN Tailwind/Lucide; script-src menyusul setelah aset dihosting sendiri.
    response.headers.setdefault(
        "Content-Security-Policy",
        "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
    )
    if request.is_secure:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


@app.get("/api/health")
def health():
    return jsonify({"ok": True})


@app.get("/api/push-config")
def push_config():
    response = jsonify({"publicKey": os.environ.get("VAPID_PUBLIC_KEY") or None})
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/")
def frontend_index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.get("/manifest.webmanifest")
def frontend_manifest():
    return send_from_directory(FRONTEND_DIR, "manifest.webmanifest")


@app.get("/assets/js/service-worker.js")
def frontend_service_worker():
    response = send_from_directory(FRONTEND_DIR / "assets" / "js", "service-worker.js")
    response.headers["Service-Worker-Allowed"] = "/"
    return response


@app.get("/assets/<path:filename>")
def frontend_assets(filename):
    return send_from_directory(FRONTEND_DIR / "assets", filename)


@app.get("/css/<path:filename>")
def frontend_css(filename):
    return send_from_directory(FRONTEND_DIR / "assets" / "css", filename)


@app.get("/js/<path:filename>")
def frontend_js(filename):
    return send_from_directory(FRONTEND_DIR / "assets" / "js", filename)


def login_throttled(conn, ip, email):
    since = now_ms() - LOGIN_WINDOW_SECONDS * 1000
    conn.execute("DELETE FROM login_failures WHERE ts < ?", (since,))
    by_ip = conn.execute("SELECT COUNT(*) FROM login_failures WHERE ip = ?", (ip,)).fetchone()[0]
    by_email = conn.execute("SELECT COUNT(*) FROM login_failures WHERE email = ?", (email,)).fetchone()[0]
    return by_ip >= LOGIN_MAX_PER_IP or by_email >= LOGIN_MAX_PER_EMAIL


@app.post("/api/login")
def login():
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email", "")).strip().lower()[:254]
    password = str(payload.get("password", ""))[:1024]
    ip = request.remote_addr or "?"
    with db() as conn:
        if login_throttled(conn, ip, email):
            response = jsonify({"error": "too_many_attempts"})
            response.headers["Retry-After"] = str(LOGIN_WINDOW_SECONDS)
            return response, 429
        user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        valid = check_password_hash(user["password_hash"] if user else DUMMY_PASSWORD_HASH, password)
        if not user or not valid:
            conn.execute("INSERT INTO login_failures (ts, ip, email) VALUES (?, ?, ?)", (now_ms(), ip, email))
            return jsonify({"error": "invalid_credentials"}), 401
        conn.execute("DELETE FROM login_failures WHERE ip = ? OR email = ?", (ip, email))
        sid = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO user_sessions (sid, user_id, created_at, last_seen) VALUES (?, ?, ?, ?)",
            (sid, user["id"], now_ms(), now_ms()),
        )
        # Bersihkan sesi kedaluwarsa milik pengguna ini.
        conn.execute("DELETE FROM user_sessions WHERE user_id = ? AND last_seen < ?", (user["id"], now_ms() - SESSION_IDLE_MS))
    session.clear()
    session.permanent = True  # agar login bertahan (PWA dan widget Android memakai cookie yang sama)
    session["sid"] = sid
    session["user_id"] = user["id"]
    session["email"] = user["email"]
    session["is_admin"] = bool(user["is_admin"])
    return jsonify({"id": user["id"], "email": user["email"], "isAdmin": bool(user["is_admin"])})


@app.before_request
def validate_session():
    """Cookie hanya berlaku selama sesinya masih tercatat di server (bisa dicabut)."""
    if not session.get("user_id") or not request.path.startswith("/api/"):
        return None
    sid = session.get("sid")
    with db() as conn:
        row = conn.execute(
            """
            SELECT s.last_seen, u.id, u.email, u.is_admin
            FROM user_sessions s JOIN users u ON u.id = s.user_id
            WHERE s.sid = ? AND s.user_id = ?
            """,
            (sid, session["user_id"]),
        ).fetchone() if sid else None
        if row is None or row["last_seen"] < now_ms() - SESSION_IDLE_MS:
            if sid:
                conn.execute("DELETE FROM user_sessions WHERE sid = ?", (sid,))
            session.clear()
            return None
        if now_ms() - row["last_seen"] > SESSION_TOUCH_MS:
            conn.execute("UPDATE user_sessions SET last_seen = ? WHERE sid = ?", (now_ms(), sid))
    # Hak admin selalu mengikuti database, bukan isi cookie.
    session["email"] = row["email"]
    session["is_admin"] = bool(row["is_admin"])
    return None


def revoke_sessions(conn, user_id, except_sid=None):
    if except_sid:
        conn.execute("DELETE FROM user_sessions WHERE user_id = ? AND sid != ?", (user_id, except_sid))
    else:
        conn.execute("DELETE FROM user_sessions WHERE user_id = ?", (user_id,))


@app.post("/api/logout")
def logout():
    sid = session.get("sid")
    if sid:
        with db() as conn:
            conn.execute("DELETE FROM user_sessions WHERE sid = ?", (sid,))
    session.clear()
    return jsonify({"ok": True})


@app.post("/api/logout-all")
@require_login
def logout_all():
    with db() as conn:
        revoke_sessions(conn, session["user_id"])
        # Perangkat yang dikeluarkan juga tidak boleh menerima push lagi.
        conn.execute("DELETE FROM push_subscriptions WHERE user_id = ?", (session["user_id"],))
    session.clear()
    return jsonify({"ok": True})


@app.get("/api/me")
def me():
    if not session.get("user_id"):
        return jsonify({"user": None})
    return jsonify({
        "user": {
            "id": session["user_id"],
            "email": session.get("email", ""),
            "isAdmin": bool(session.get("is_admin")),
        }
    })


HOLIDAYS_CACHE = {"data": None, "fetched_at": 0}


@app.get("/api/holidays")
def holidays_get():
    now_sec = time.time()
    if HOLIDAYS_CACHE["data"] and (now_sec - HOLIDAYS_CACHE["fetched_at"] < 86400):
        return jsonify(HOLIDAYS_CACHE["data"])
    try:
        req = urllib.request.Request(
            "https://raw.githubusercontent.com/guangrei/APIHariLibur_V2/main/holidays.json",
            headers={"User-Agent": "KalenderRPL/1.0"},
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            has_dates = isinstance(data, dict) and any(
                len(k) == 10 and k[:4].isdigit() and k[4] == "-" for k in data.keys()
            )
            if has_dates:
                HOLIDAYS_CACHE["data"] = data
                HOLIDAYS_CACHE["fetched_at"] = now_sec
                return jsonify(data)
            if HOLIDAYS_CACHE["data"]:
                return jsonify(HOLIDAYS_CACHE["data"])
            return jsonify({})
    except Exception:
        if HOLIDAYS_CACHE["data"]:
            return jsonify(HOLIDAYS_CACHE["data"])
        return jsonify({})


@app.get("/api/events")
def events_index():
    with db() as conn:
        rows = conn.execute("SELECT id, date, title, created_at FROM events ORDER BY date ASC").fetchall()
    return jsonify([dict(row) for row in rows])


@app.post("/api/events")
@require_admin
def events_create():
    payload = request.get_json(silent=True) or {}
    date = str(payload.get("date", "")).strip()
    title = str(payload.get("title", "")).strip()
    if len(date) != 10 or not title or len(title) > 120:
        return jsonify({"error": "invalid_event"}), 400
    item = {"id": str(uuid.uuid4()), "date": date, "title": title, "created_at": now_ms()}
    with db() as conn:
        conn.execute(
            "INSERT INTO events (id, date, title, created_at) VALUES (?, ?, ?, ?)",
            (item["id"], item["date"], item["title"], item["created_at"]),
        )
    return jsonify(item), 201


@app.delete("/api/events/<event_id>")
@require_admin
def events_delete(event_id):
    with db() as conn:
        conn.execute("DELETE FROM events WHERE id = ?", (event_id,))
    return jsonify({"ok": True})


@app.get("/api/schedule")
def schedule_index():
    with db() as conn:
        rows = conn.execute("SELECT day_id, lessons FROM schedule").fetchall()
    return jsonify({row["day_id"]: {"lessons": json.loads(row["lessons"])} for row in rows})


@app.put("/api/schedule/<day_id>")
@require_admin
def schedule_update(day_id):
    if day_id not in DAY_IDS:
        return jsonify({"error": "invalid_day"}), 400
    payload = request.get_json(silent=True) or {}
    lessons = payload.get("lessons", [])
    if not isinstance(lessons, list) or len(lessons) > 30:
        return jsonify({"error": "invalid_lessons"}), 400
    clean = []
    for lesson in lessons:
        if not isinstance(lesson, dict):
            continue
        clean.append({
            "teacher": str(lesson.get("teacher", ""))[:80],
            "time": str(lesson.get("time", ""))[:40],
            "subject": str(lesson.get("subject", ""))[:80],
        })
    with db() as conn:
        conn.execute(
            "INSERT INTO schedule (day_id, lessons) VALUES (?, ?) ON CONFLICT(day_id) DO UPDATE SET lessons = excluded.lessons",
            (day_id, json.dumps(clean)),
        )
    return jsonify({"lessons": clean})


@app.get("/api/announcements")
def announcements_index():
    with db() as conn:
        rows = conn.execute("SELECT id, text, created_at FROM announcements ORDER BY created_at DESC").fetchall()
    return jsonify([dict(row) for row in rows])


@app.post("/api/announcements")
@require_admin
def announcements_create():
    payload = request.get_json(silent=True) or {}
    text = str(payload.get("text", "")).strip()
    if not text or len(text) > 300:
        return jsonify({"error": "invalid_announcement"}), 400
    item = {"id": str(uuid.uuid4()), "text": text, "created_at": now_ms()}
    with db() as conn:
        conn.execute(
            "INSERT INTO announcements (id, text, created_at) VALUES (?, ?, ?)",
            (item["id"], item["text"], item["created_at"]),
        )
    return jsonify(item), 201


@app.delete("/api/announcements/<announcement_id>")
@require_admin
def announcements_delete(announcement_id):
    with db() as conn:
        conn.execute("DELETE FROM announcements WHERE id = ?", (announcement_id,))
    return jsonify({"ok": True})


@app.post("/api/admin/import-users")
@require_admin
def admin_import_users():
    payload = request.get_json(silent=True) or {}
    users = payload.get("users", [])
    if not isinstance(users, list):
        return jsonify({"error": "invalid_users"}), 400

    imported = 0
    with db() as conn:
        for item in users:
            if not isinstance(item, dict):
                continue
            user_id = str(item.get("id") or "").strip()
            email = str(item.get("email") or "").strip().lower()
            password = str(item.get("password") or "")
            if not user_id or not email or not password:
                continue
            is_admin_user = 1 if item.get("isAdmin") else 0
            existing = conn.execute("SELECT id FROM users WHERE id = ? OR email = ?", (user_id, email)).fetchone()
            if existing:
                conn.execute(
                    "UPDATE users SET email = ?, password_hash = ?, is_admin = max(is_admin, ?) WHERE id = ?",
                    (email, generate_password_hash(password), is_admin_user, existing["id"]),
                )
                user_id = existing["id"]
                own = session.get("sid") if user_id == session.get("user_id") else None
                revoke_sessions(conn, user_id, except_sid=own)
            else:
                conn.execute(
                    "INSERT INTO users (id, email, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?)",
                    (user_id, email, generate_password_hash(password), is_admin_user, now_ms()),
                )

            user_data = item.get("userData") if isinstance(item.get("userData"), dict) else None
            if user_data is not None:
                conn.execute(
                    """
                    INSERT INTO user_data (user_id, personal_tasks, daily_plans, daily_notes, data_version, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(user_id) DO UPDATE SET
                      personal_tasks = excluded.personal_tasks,
                      daily_plans = excluded.daily_plans,
                      daily_notes = excluded.daily_notes,
                      data_version = excluded.data_version,
                      updated_at = excluded.updated_at
                    """,
                    (
                        user_id,
                        json.dumps(json_map(user_data.get("personalTasks"))),
                        json.dumps(json_map(user_data.get("dailyPlans"))),
                        json.dumps(json_map(user_data.get("dailyNotes"))),
                        int(user_data.get("dataVersion") or 0),
                        now_ms(),
                    ),
                )
            imported += 1

    return jsonify({"imported": imported})


@app.get("/api/user-data")
@require_login
def user_data_show():
    user_id = session["user_id"]
    with db() as conn:
        row = conn.execute("SELECT * FROM user_data WHERE user_id = ?", (user_id,)).fetchone()
    if not row:
        return jsonify({})
    return jsonify({
        "personalTasks": json.loads(row["personal_tasks"]),
        "dailyPlans": json.loads(row["daily_plans"]),
        "dailyNotes": json.loads(row["daily_notes"]),
        "weeklyTemplate": json.loads(row["weekly_template"] or "{}"),
        "dataVersion": row["data_version"],
        "updatedAt": row["updated_at"],
    })


@app.put("/api/user-data")
@require_login
def user_data_update():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "invalid_payload"}), 400

    raw_json = json.dumps(payload)
    if len(raw_json) > 512 * 1024:
        return jsonify({"error": "payload_too_large"}), 413

    data_version = int(payload.get("dataVersion") or 0)
    record = {
        "personal_tasks": json.dumps(json_map(payload.get("personalTasks"))),
        "daily_plans": json.dumps(json_map(payload.get("dailyPlans"))),
        "daily_notes": json.dumps(json_map(payload.get("dailyNotes"))),
        "data_version": data_version,
        "updated_at": now_ms(),
    }
    with db() as conn:
        if "weeklyTemplate" in payload:
            record["weekly_template"] = json.dumps(json_map(payload.get("weeklyTemplate")))
        else:
            # Klien lama (belum mengenal template) tidak boleh menghapus template yang sudah tersimpan.
            existing = conn.execute(
                "SELECT weekly_template FROM user_data WHERE user_id = ?", (session["user_id"],)
            ).fetchone()
            record["weekly_template"] = existing["weekly_template"] if existing else "{}"
        conn.execute(
            """
            INSERT INTO user_data (user_id, personal_tasks, daily_plans, daily_notes, weekly_template, data_version, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
              personal_tasks = excluded.personal_tasks,
              daily_plans = excluded.daily_plans,
              daily_notes = excluded.daily_notes,
              weekly_template = excluded.weekly_template,
              data_version = excluded.data_version,
              updated_at = excluded.updated_at
            """,
            (
                session["user_id"],
                record["personal_tasks"],
                record["daily_plans"],
                record["daily_notes"],
                record["weekly_template"],
                record["data_version"],
                record["updated_at"],
            ),
        )
    return jsonify({"ok": True, "updatedAt": record["updated_at"]})


def push_payload():
    if request.content_length is not None and request.content_length > MAX_PUSH_SUBSCRIPTION_SIZE:
        return None, (jsonify({"error": "payload_too_large"}), 413)
    raw_payload = request.get_data(cache=True)
    if len(raw_payload) > MAX_PUSH_SUBSCRIPTION_SIZE:
        return None, (jsonify({"error": "payload_too_large"}), 413)
    try:
        payload = json.loads(raw_payload)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, (jsonify({"error": "invalid_payload"}), 400)
    if not isinstance(payload, dict):
        return None, (jsonify({"error": "invalid_payload"}), 400)
    return payload, None


def push_host_allowed(hostname):
    host = (hostname or "").lower().rstrip(".")
    return bool(host) and any(
        host == suffix or (suffix.startswith(".") and host.endswith(suffix))
        for suffix in PUSH_HOST_SUFFIXES
    )


def valid_push_endpoint(endpoint):
    if (
        not isinstance(endpoint, str)
        or not endpoint
        or len(endpoint) > 2048
        or any(char.isspace() for char in endpoint)
    ):
        return False
    try:
        parsed = urlsplit(endpoint)
        port = parsed.port
        return (
            parsed.scheme == "https"
            and push_host_allowed(parsed.hostname)
            and parsed.username is None
            and parsed.password is None
            and not parsed.fragment
            and (port is None or 1 <= port <= 65535)
        )
    except ValueError:
        return False


def valid_push_key(value, expected_length, require_uncompressed_point=False):
    if not isinstance(value, str) or not value or len(value) > 128:
        return False
    if any(char not in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_=" for char in value):
        return False
    if "=" in value.rstrip("=") or len(value) - len(value.rstrip("=")) > 2:
        return False
    try:
        decoded = base64.b64decode(
            value.rstrip("=") + "=" * (-len(value.rstrip("=")) % 4),
            altchars=b"-_",
            validate=True,
        )
    except (binascii.Error, ValueError):
        return False
    return (
        len(decoded) == expected_length
        and (not require_uncompressed_point or decoded[0] == 4)
    )


@app.put("/api/push-subscriptions")
@require_login
def push_subscriptions_put():
    payload, error = push_payload()
    if error:
        return error
    endpoint = payload.get("endpoint")
    keys = payload.get("keys")
    if (
        not valid_push_endpoint(endpoint)
        or not isinstance(keys, dict)
        or not valid_push_key(keys.get("p256dh"), 65, require_uncompressed_point=True)
        or not valid_push_key(keys.get("auth"), 16)
    ):
        return jsonify({"error": "invalid_subscription"}), 400
    with db() as conn:
        conn.execute(
            """
            INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id, endpoint) DO UPDATE SET
              p256dh = excluded.p256dh,
              auth = excluded.auth,
              updated_at = excluded.updated_at
            """,
            (session["user_id"], endpoint, keys["p256dh"], keys["auth"], now_ms()),
        )
    return jsonify({"ok": True})


@app.delete("/api/push-subscriptions")
@require_login
def push_subscriptions_delete():
    payload, error = push_payload()
    if error:
        return error
    endpoint = payload.get("endpoint")
    if not valid_push_endpoint(endpoint):
        return jsonify({"error": "invalid_subscription"}), 400
    with db() as conn:
        conn.execute(
            "DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?",
            (session["user_id"], endpoint),
        )
    return jsonify({"ok": True})


@app.get("/api/push-subscriptions/status")
@require_login
def push_subscriptions_status():
    with db() as conn:
        row = conn.execute(
            "SELECT 1 FROM push_subscriptions WHERE user_id = ? LIMIT 1",
            (session["user_id"],),
        ).fetchone()
    return jsonify({"subscribed": row is not None})


def send_push(subscription, payload):
    """Kirim satu Web Push. Mengembalikan "sent", "gone" (langganan kedaluwarsa), atau "error"."""
    private_key = os.environ.get("VAPID_PRIVATE_KEY")
    if not private_key:
        return "error"
    if not valid_push_endpoint(subscription.get("endpoint")):
        return "gone"  # langganan lama dengan tujuan tidak sah: buang, jangan dikirimi
    try:
        from pywebpush import WebPushException, webpush
    except ImportError:
        return "error"
    try:
        webpush(
            subscription_info={
                "endpoint": subscription["endpoint"],
                "keys": {"p256dh": subscription["p256dh"], "auth": subscription["auth"]},
            },
            data=json.dumps(payload),
            vapid_private_key=private_key,
            vapid_claims={"sub": os.environ.get("VAPID_SUBJECT", "mailto:admin@example.com")},
            ttl=600,
            timeout=PUSH_SEND_TIMEOUT,
        )
        return "sent"
    except WebPushException as err:
        status = getattr(err.response, "status_code", None)
        return "gone" if status in (404, 410) else "error"
    except Exception:
        return "error"


def plan_start_minutes(item):
    start = str(item.get("start", "")) if isinstance(item, dict) else ""
    try:
        hour, minute = start.split(":")
        hour, minute = int(hour), int(minute)
    except ValueError:
        return None
    if not (0 <= hour < 24 and 0 <= minute < 60):
        return None
    return hour * 60 + minute


def due_notifications(plans, now_local):
    """Tentukan notifikasi yang jatuh tempo untuk satu pengguna pada waktu lokal tertentu.

    Mengembalikan daftar (plan_date, item_id, kind, payload).
    """
    due = []
    today = now_local.strftime("%Y-%m-%d")
    now_minutes = now_local.hour * 60 + now_local.minute
    for item in plans.get(today, []) if isinstance(plans.get(today), list) else []:
        start = plan_start_minutes(item)
        item_id = str(item.get("id", "")) if isinstance(item, dict) else ""
        if start is None or not item_id or item.get("completed") or item.get("remind") is False:
            continue
        # Hanya aktivitas yang akan mulai dalam 15 menit ke depan; aktivitas yang sudah lewat diabaikan.
        if 0 < start - now_minutes <= REMINDER_LEAD_MINUTES:
            activity = str(item.get("activity", "")).strip()[:120]
            due.append((today, item_id, "reminder", {
                "title": "Rundown",
                "body": f"Mulai dalam 15 menit: {activity}",
                "url": "/#rundown",
                "tag": f"reminder-{item_id}",
            }))

    # Notifikasi status "berikutnya": satu notifikasi senyap yang selalu menggantikan yang lama (tag sama).
    if now_minutes >= NEXT_FROM_HOUR * 60:
        today_items = plans.get(today) if isinstance(plans.get(today), list) else []
        candidates = []
        for item in today_items:
            start = plan_start_minutes(item)
            item_id = str(item.get("id", "")) if isinstance(item, dict) else ""
            if start is None or not item_id or item.get("completed"):
                continue
            end = plan_start_minutes({"start": item.get("end")}) or start
            if end <= now_minutes and start < now_minutes:
                continue  # sudah berakhir
            candidates.append((start, end, item_id, item))
        if candidates:
            start, end, item_id, item = min(candidates, key=lambda c: c[0])
            activity = str(item.get("activity", "")).strip()[:120]
            if start > now_minutes:
                phase, body = "up", f"{activity} • mulai {start // 60:02d}:{start % 60:02d}"
            else:
                phase, body = "now", f"{activity} • berlangsung sampai {end // 60:02d}:{end % 60:02d}"
            due.append((today, f"{item_id}:{phase}", "next", {
                "title": "Berikutnya",
                "body": body,
                "url": "/#rundown",
                "tag": "next-activity",
                "silent": True,
                "requireInteraction": True,
            }))
        elif today_items:
            due.append((today, "all-done", "next", {
                "title": "Rundown hari ini",
                "body": "Semua aktivitas selesai atau sudah lewat.",
                "url": "/#rundown",
                "tag": "next-activity",
                "silent": True,
            }))

    if now_minutes >= SUMMARY_HOUR * 60:
        tomorrow = (now_local + timedelta(days=1)).strftime("%Y-%m-%d")
        pending = [p for p in plans.get(tomorrow, []) if isinstance(p, dict) and plan_start_minutes(p) is not None] \
            if isinstance(plans.get(tomorrow), list) else []
        if pending:
            first = min(plan_start_minutes(p) for p in pending)
            due.append((tomorrow, "summary", "summary", {
                "title": "Rundown besok",
                "body": f"{len(pending)} aktivitas, mulai pukul {first // 60:02d}:{first % 60:02d}.",
                "url": "/#rundown",
                "tag": "summary",
            }))
    return due


def run_notification_sweep(now_utc=None):
    now_utc = now_utc or datetime.now(timezone.utc)
    now_local = now_utc.astimezone(LOCAL_TZ)
    stats = {"sent": 0, "skipped": 0, "failed": 0}
    with db() as conn:
        users = conn.execute(
            """
            SELECT DISTINCT s.user_id, d.daily_plans
            FROM push_subscriptions s JOIN user_data d ON d.user_id = s.user_id
            """
        ).fetchall()
    for user in users:
        try:
            plans = json.loads(user["daily_plans"])
        except ValueError:
            continue
        if not isinstance(plans, dict):
            continue
        for plan_date, item_id, kind, payload in due_notifications(plans, now_local):
            with db() as conn:
                # Catat dulu agar sweep paralel tidak mengirim ganda.
                claimed = conn.execute(
                    "INSERT OR IGNORE INTO notification_deliveries (user_id, plan_date, item_id, kind, sent_at) VALUES (?, ?, ?, ?, ?)",
                    (user["user_id"], plan_date, item_id, kind, now_ms()),
                ).rowcount
                subs = conn.execute(
                    "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?", (user["user_id"],)
                ).fetchall() if claimed else []
            if not claimed:
                stats["skipped"] += 1
                continue
            delivered = False
            for sub in subs:
                result = send_push(dict(sub), payload)
                if result == "sent":
                    delivered = True
                elif result == "gone":
                    with db() as conn:
                        conn.execute(
                            "DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?",
                            (user["user_id"], sub["endpoint"]),
                        )
            if delivered:
                stats["sent"] += 1
            else:
                # Gagal ke semua perangkat: lepas klaim agar sweep berikutnya mencoba lagi.
                with db() as conn:
                    conn.execute(
                        "DELETE FROM notification_deliveries WHERE user_id = ? AND plan_date = ? AND item_id = ? AND kind = ?",
                        (user["user_id"], plan_date, item_id, kind),
                    )
                stats["failed"] += 1
    return stats


@app.post("/api/internal/notification-sweep")
def notification_sweep():
    expected = os.environ.get("NOTIFICATION_SWEEP_SECRET", "")
    provided = request.headers.get("X-Sweep-Secret", "")
    if not expected:
        return jsonify({"error": "sweep_disabled"}), 503
    if not hmac.compare_digest(expected, provided):
        return jsonify({"error": "forbidden"}), 403
    return jsonify(run_notification_sweep())


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5050)
