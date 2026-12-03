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

## Push Notifications

The bell icon opens **Notifications**, where each device can turn push on, send a test, or turn it off. On iPhone this only works once Life Hub has been added to the Home Screen (iOS 16.4+) and opened from that icon.

Push keys (VAPID) are generated on first use and stored in the database, so they survive redeploys. A device registers itself through `/api/notifications/subscribe`.

Scheduled reminders are sent by calling `POST /api/notifications/run?kind=tasks|tablets|shift` with `Authorization: Bearer $CRON_SECRET`. Nothing calls this on its own: you need a scheduler that can reach the app (a cron job, a GitHub Action, etc.). Without `CRON_SECRET` set, the endpoint is disabled.

- `tasks`: open tasks due today or overdue.
- `tablets`: active supplements not yet ticked off today.
- `shift`: a shift that has been running for 10 hours or more.
