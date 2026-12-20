# Rundown Notifications and Android Widget Design

## Intent

Make existing personal rundowns easier to follow consistently through a
home-screen-installable PWA and Android reminder delivery. The system must
support a daily summary and a reminder 15 minutes before every rundown item.

## Goals

- Let users install the calendar as a PWA on supported Android devices.
- Ask for notification permission explicitly after the user enables reminders.
- Show a daily rundown summary.
- Show one notification 15 minutes before each planned activity.
- Add an Android home-screen widget that shows the next activity and opens the
  matching rundown.
- Keep notification behavior tied to the signed-in account and personal data.

## Non-goals

- Notification delivery cannot be guaranteed while the device is offline,
  battery-optimization is enabled, or notifications are disabled by the user.
- The widget is not guaranteed to update on every Android device by the
  browser alone.
- The existing web calendar will not become a full native phone application.

## Approach

Use Web Push plus a service worker for PWA reminders. Store push subscriptions
per logged-in user and calculate due reminders from their existing
`dailyPlans` data. A single server-side delivery sweep queues only undelivered
notifications for each day/item, preventing duplicate delivery.

Use a small Android native wrapper/project for the home-screen widget. The
native app and PWA share the existing HTTPS API and the signed-in user's
personal data. The widget reads the next activity, renders its title/time,
and deep-links back to the PWA rundown page. The native project is separate
from the existing Flask/static deployment and uses no third-party backend.

## UX

- A notification settings card in the login/account area has:
  - an enable/disable reminder toggle,
  - a daily summary toggle,
  - status text for denied, unavailable, or active notifications.
- PWA reminders use the text `Mulai dalam 15 menit: <activity>`.
- The daily summary uses the next day's activity count and next start time.
- Disabled or completed activities do not receive a future reminder.

## Constraints

- Notification delivery requires HTTPS and a user opt-in.
- Personal rundown data remains isolated per account.
- Existing localStorage data remains the offline fallback.
- VAPID private key and push credentials stay in server environment variables.
- Push subscription fields and delivery state remain server-side database data.
- Android widget support requires a separate Android project and signing/build
  configuration.

## Remaining Decisions

- Notification permission is requested only after an explicit toggle.
- Delivery sweeps run on a scheduled server process or platform cron.
- Android widget refresh uses a periodic WorkManager refresh plus app-open
  refresh; exact update cadence is constrained by Android battery policies.
