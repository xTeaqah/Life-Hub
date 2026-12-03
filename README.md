# Life Hub

Your personal daily operating system connecting **My Work**, **Finances**, **Gym Progress**, and **Physical Health** — built as a responsive Next.js Progressive Web App (PWA) you can install on your iPhone Home Screen and sync across devices.

## What's Inside

- **Overview (Main Screen)**: Daily Momentum score, live Clock-In / Clock-Out shift strip, 4 live domain cards, one-tap tablet check-ins, quick weigh-in, and cross-domain smart insights.
- **My Work**: Self-employed time clock with live ticking earnings, manual shift logging, tax-deductible work expenses, weekly/monthly revenue insights, client breakdown, and estimated tax set-aside. Clocking out automatically creates a linked income entry in Finances.
- **Finances**: Receives Work Income & Work Expenses automatically, tracks personal spending & passive income, monthly category budgets with pace alerts, wealth goals (emergency runway, index fund, tax pot, property deposit) with projected timelines, and monthly savings rate.
- **Gym Progress**: Reusable workout routine builder, gym-floor live workout logger with previous-session weight autofill and built-in rest timer, automatic Personal Record (PR) detection, estimated 1RM progression charts, and weekly volume trends.
- **Physical Health**: Syncs with Gym Progress — body weight & 7-day rolling trend curve with training-day markers, daily calorie & macro tracker with 1-tap meal presets, recovery (sleep & hydration), and daily tablet/supplement stack (Creatine, Vitamin D3, Omega-3, Magnesium, etc.) with streak tracking.
- **To-Do**: Quick-add tasks with an area, priority and optional due date. Overdue, Today, Upcoming and No-date groups, one-tap completion, and a "Today's Tasks" card on the Overview.

## Install on iPhone

Open the published app in Safari on iPhone, tap **Share**, and choose **Add to Home Screen** to run Life Hub full-screen with its own Home Screen icon.

## Run Locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Local development runs against an in-memory PGlite Postgres database automatically (no database setup required). When `DATABASE_URL` is configured in production, it connects to Postgres and applies SQL migrations in `migrations/` during `npm run build`.

## Sign-in

Life Hub is a single-owner app, and every API route requires a signed-in viewer. How you sign in depends on where it runs:

- **Cursor hosting**: Cursor's own sign-in is used automatically.
- **Anywhere else (Railway, a VPS, etc.)**: set `APP_PASSWORD`. Visitors see a password screen, and a successful login sets a signed, HttpOnly session cookie that lasts 30 days. Changing `APP_PASSWORD` signs every device out. Optionally set `SESSION_SECRET` (any long random string) to add an extra signing secret. Repeated wrong passwords are throttled.
- **Local dev** (`npm run dev`): no sign-in; a simulated viewer is used.
- **A production server with no `APP_PASSWORD` set** refuses to serve any data (HTTP 503) rather than running open.

Use a long, unique password: it is the only thing protecting your data.

## Deploy on Railway

1. Create a Railway project, add a **PostgreSQL** database, and add this repo (GitHub deploy, or `railway up`) as a service. `railway.json` already sets the build, start and health-check commands, and runs `scripts/migrate.mjs` before each deploy.
2. On the app service, set variables:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `APP_PASSWORD` = your sign-in password
   - `CRON_SECRET` = a long random string (for scheduled reminders)
   - optional: `SESSION_SECRET`, `VAPID_SUBJECT` (for example `mailto:you@example.com`)
3. Under Settings, then Networking, generate a public domain. Open it on your iPhone in Safari and use Add to Home Screen.
4. For reminders, add a Railway Cron service per reminder kind that runs:

   ```bash
   curl -fsS -X POST "https://YOUR-DOMAIN/api/notifications/run?kind=tasks" -H "Authorization: Bearer $CRON_SECRET"
   ```

   (repeat with `kind=tablets` and `kind=shift` on their own schedules).

## Push Notifications

The bell icon opens **Notifications**, where each device can turn push on, send a test, or turn it off. On iPhone this only works once Life Hub has been added to the Home Screen (iOS 16.4+) and opened from that icon.

Push keys (VAPID) are generated on first use and stored in the database, so they survive redeploys. A device registers itself through `/api/notifications/subscribe`.

Reminders run on their own when the app is running as a long-lived server with `DATABASE_URL` set (for example on Railway): tasks at 08:00, tablets at 09:00 and 20:00, and a long-shift check every hour at :30, in `REMINDER_TIMEZONE` (default `Europe/London`). Set `REMINDERS_DISABLED=true` to turn that off. No extra cron service is needed.

You can also trigger a reminder yourself by calling `POST /api/notifications/run?kind=tasks|tablets|shift` with `Authorization: Bearer $CRON_SECRET`. Without `CRON_SECRET` set, the endpoint is disabled.

- `tasks`: open tasks due today or overdue.
- `tablets`: active supplements not yet ticked off today.
- `shift`: a shift that has been running for 10 hours or more.
