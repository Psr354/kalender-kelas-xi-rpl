# Rundown Notifications and Android Widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add opt-in PWA reminders for daily rundowns and a native Android widget for the next scheduled activity.

**Architecture:** The existing Flask API gains push-subscription storage and a scheduled due-reminder sweep; the browser gains a manifest, service worker, and notification settings UI. A separate Android project reuses the existing HTTPS API and provides an AppWidget that opens the calendar.

**Tech Stack:** Flask, SQLite, Web Push, browser Service Worker, Android Kotlin/Gradle

**Spec:** `docs/superpowers/specs/2026-12-20-rundown-notifications-widget-design.md`

## Global Constraints

- Never request notification permission during initial page load.
- Never send reminder pushes for completed activities.
- Keep push credentials in environment variables, never in source or local storage.
- Keep rundown data isolated by logged-in account.
- PWA behavior is additive: existing guest/localStorage behavior remains usable.
- Android widget updates are best-effort and may be delayed by Android OS battery policies.

## Review Focus

- A past activity must not create a notification. Owned by the due-reminder sweep task.
- A duplicate delivery sweep must not emit duplicate notifications. Owned by the push delivery task.
- A user with notifications denied must see a clear retry explanation, not silent failure. Owned by the PWA settings task.
- A signed-out user must not register or receive account-specific pushes. Owned by the subscription task.
- An Android widget with no activities must show an empty state, not stale data. Owned by the Android widget task.

---

### Task 1: PWA Install Metadata

**Files:**
- Create: `manifest.webmanifest`
- Create: `assets/icons/icon-192.png`
- Create: `assets/icons/icon-512.png`
- Create: `assets/js/service-worker.js`
- Modify: `index.html`
- Test: `server/test_app.py`

**Interfaces:**
- Consumes: existing static asset routes.
- Produces: `/manifest.webmanifest`, `/assets/js/service-worker.js`, and installable PWA metadata.

- [ ] **Step 1: Add a backend static test for manifest and service-worker paths**

Add assertions that `/manifest.webmanifest` and `/assets/js/service-worker.js`
return 200 and content types suitable for PWA resources.

- [ ] **Step 2: Run the test and verify it fails**

Run: `python3 -m unittest server/test_app.py`

Expected: FAIL because the PWA resources are not yet implemented.

- [ ] **Step 3: Add manifest and service-worker static routes**

Create the manifest, icons, service worker, and link it from `index.html`.
The service worker may cache only static shell assets and must handle
`push`/`notificationclick` events.

- [ ] **Step 4: Run tests and verify pass**

Run: `python3 -m unittest server/test_app.py`

Expected: PASS.

### Task 2: Push Subscription API

**Files:**
- Modify: `server/app.py`
- Modify: `server/requirements.txt`
- Modify: `server/test_app.py`

**Interfaces:**
- Consumes: authenticated Flask session and `personalUserData`.
- Produces: `PUT /api/push-subscriptions`, `DELETE /api/push-subscriptions`,
  and `GET /api/push-subscriptions/status`.
- Subscription payload contains `endpoint`, `keys.p256dh`, and `keys.auth`.

- [ ] **Step 1: Add failing tests for signed-out and signed-in subscription access**

Assert that signed-out subscription writes return 401, and signed-in writes
create or replace one subscription for the current user.

- [ ] **Step 2: Run tests and verify failure**

Run: `python3 -m unittest server/test_app.py`

Expected: FAIL because subscription endpoints do not exist.

- [ ] **Step 3: Add SQLite subscription storage and routes**

Create a `push_subscriptions` table keyed by user ID and endpoint. Validate
payload size and required fields. Require `@require_login`.

- [ ] **Step 4: Run tests and verify pass**

Run: `python3 -m unittest server/test_app.py`

Expected: PASS.

### Task 3: PWA Notification Settings

**Files:**
- Modify: `index.html`
- Modify: `assets/js/app.js`
- Modify: `assets/css/styles.css`
- Test: `server/test_app.py`

**Interfaces:**
- Consumes: subscription API and `Notification`, `PushManager`, service worker.
- Produces: notification enable/disable actions and status text.

- [ ] **Step 1: Add unit-testable helpers for notification status and due-item copy**

Test that denied, unsupported, and granted states produce distinct status
messages and that reminder copy uses the activity name.

- [ ] **Step 2: Run a small frontend check and verify failure**

Run: `node --check assets/js/app.js`

Expected: FAIL or not applicable until helpers are implemented.

- [ ] **Step 3: Add the settings UI and opt-in flow**

Request permission only after the enable toggle is clicked. Subscribe through
PushManager, send the subscription to the API, and disable/remove it on opt-out.

- [ ] **Step 4: Verify syntax and behavior**

Run: `node --check assets/js/app.js`

Expected: PASS.

### Task 4: Due Reminder Delivery

**Files:**
- Modify: `server/app.py`
- Modify: `server/requirements.txt`
- Modify: `server/test_app.py`

**Interfaces:**
- Consumes: `dailyPlans`, user push subscriptions, and server VAPID credentials.
- Produces: a protected sweep function that sends 15-minute and daily-summary reminders.

- [ ] **Step 1: Add tests for due, past, completed, duplicate, and timezone values**

Define one due-item key per user/date/item and assert duplicate sweeps do not
send again.

- [ ] **Step 2: Run tests and verify failure**

Run: `python3 -m unittest server/test_app.py`

Expected: FAIL because delivery records and sweep logic do not exist.

- [ ] **Step 3: Implement delivery state and sweep**

Create `notification_deliveries` keyed by user/date/item/type and send due
reminders through Web Push. Add a protected `/api/internal/notification-sweep`
endpoint callable by a scheduled process with a random shared secret.

- [ ] **Step 4: Run tests and verify pass**

Run: `python3 -m unittest server/test_app.py`

Expected: PASS.

### Task 5: Scheduled Execution

**Files:**
- Modify: `server/docker-compose.yml`
- Modify: `server/Dockerfile`
- Create: `server/notification-sweep.sh`

**Interfaces:**
- Consumes: deployed Flask `/api/internal/notification-sweep`.
- Produces: one sweep request per minute.

- [ ] **Step 1: Add a failing Compose/config check**

Assert the sweep script is present and `NOTIFICATION_SWEEP_SECRET` is included
as an environment variable.

- [ ] **Step 2: Implement the scheduler**

Run the sweep script through a small system-level scheduler or container cron
outside the Gunicorn worker pool.

- [ ] **Step 3: Verify configuration syntax**

Run: `docker compose -f server/docker-compose.yml config`

Expected: PASS.

### Task 6: Android Widget Project

**Files:**
- Create: `android/`
- Create: `android/app/src/main/java/.../RundownWidget.kt`
- Create: `android/app/src/main/res/xml/rundown_widget_info.xml`

**Interfaces:**
- Consumes: authenticated existing `/api/me` and `/api/user-data` API.
- Produces: a home-screen widget showing next activity and a deep-link to the PWA.

- [ ] **Step 1: Add a widget state parser test**

Assert the next incomplete item is selected, past items are ignored, and an
empty rundown produces an explicit empty state.

- [ ] **Step 2: Implement the Android project skeleton and parser**

Create an Android Gradle project with a WebView entry point and AppWidget
provider. Widget refresh must use WorkManager or the Android alarm framework
without using a persistent polling loop.

- [ ] **Step 3: Verify Android unit tests**

Run: `cd android && ./gradlew test`

Expected: PASS.

- [ ] **Step 4: Verify Android build**

Run: `cd android && ./gradlew assembleDebug`

Expected: PASS in an Android-capable build environment.
