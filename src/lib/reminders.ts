import { sql } from "./db";
import { formatCurrencyExact } from "./format";
import { type PushPayload, sendPushToOwner } from "./push";
import {
  dueSlots,
  isQuietTime,
  isSnoozed,
  localTime,
  type ReminderKind,
  type ReminderSettings,
  shiftNudgeStep,
} from "./reminder-schedule";
import { listCustomReminders } from "./custom-reminders";
import { buildInsights, loadInsightData, pickInsightToPush } from "./insights";
import { loadStreak } from "./streak";
import { loadReminderSettings } from "./reminder-settings";
import { isCustomDue } from "./weekly-plan";
import type { CurrencyCode } from "./types";

export type { ReminderKind } from "./reminder-schedule";

type LoggedKind = ReminderKind | "custom";

const PAGE_FOR: Record<LoggedKind, string> = {
  custom: "/",
  tasks: "/?tab=todos",
  tablets: "/?tab=health",
  shift: "/?tab=work",
  owed: "/?tab=work",
  insights: "/",
  streak: "/?tab=todos",
};

const DAY_MS = 24 * 60 * 60 * 1000;

async function buildOwedReminder(ownerSub: string, now: Date): Promise<PushPayload | null> {
  const [row] = await sql<{
    shifts: string;
    earnings: string;
    expenses: string;
    extra: string;
    last_paid: string | null;
    currency: string | null;
  }>(
    `select
       (select count(*) from work_sessions
         where owner_sub = $1 and clock_out is not null and paid_at is null) as shifts,
       (select coalesce(sum(earnings), 0) from work_sessions
         where owner_sub = $1 and clock_out is not null and paid_at is null) as earnings,
       (select coalesce(sum(amount), 0) from finance_transactions
         where owner_sub = $1 and source = 'work_expense' and type = 'expense'
           and reimbursed_at is null) as expenses,
       (select coalesce(sum(amount), 0) from finance_transactions
         where owner_sub = $1 and type = 'income' and source <> 'work_session'
           and counts_toward_owed = true and reimbursed_at is null) as extra,
       (select max(paid_at) from work_sessions where owner_sub = $1) as last_paid,
       (select currency from user_settings where owner_sub = $1) as currency`,
    [ownerSub],
  );
  if (!row) return null;

  const cents = (value: string) => Math.round(Number(value) * 100);
  const total = (cents(row.earnings) + cents(row.expenses) + cents(row.extra)) / 100;
  if (total <= 0) return null;

  const currency = (row.currency === "USD" || row.currency === "EUR" ? row.currency : "GBP") as CurrencyCode;
  const money = (amount: number) => formatCurrencyExact(amount, currency);
  const shifts = Number(row.shifts);
  const parts = [
    shifts > 0 ? `${shifts} shift${shifts === 1 ? "" : "s"} (${money(cents(row.earnings) / 100)})` : null,
    cents(row.expenses) > 0 ? `${money(cents(row.expenses) / 100)} expenses` : null,
    cents(row.extra) > 0 ? `${money(cents(row.extra) / 100)} extra pay` : null,
  ].filter(Boolean);
  const lastPaid = row.last_paid
    ? Math.floor((now.getTime() - new Date(String(row.last_paid)).getTime()) / DAY_MS)
    : null;
  const since =
    lastPaid === null
      ? ""
      : lastPaid <= 0
        ? " Last paid today."
        : ` Last paid ${lastPaid} day${lastPaid === 1 ? "" : "s"} ago.`;

  return {
    title: `${money(total)} waiting to be paid`,
    body: `${parts.join(", ")}.${since}`,
    tag: "owed",
  };
}

interface Built {
  payload: PushPayload;
  ref?: string;
}

async function buildInsightReminder(ownerSub: string, timeZone: string, today: string): Promise<Built | null> {
  const data = await loadInsightData(ownerSub, timeZone, today);
  const sent = await sql<{ ref: string }>(
    "select ref from reminder_log where owner_sub = $1 and kind = 'insights' and ref <> ''",
    [ownerSub],
  );
  const pick = pickInsightToPush(
    buildInsights(data),
    new Set(sent.map((row) => row.ref)),
  );
  if (!pick) return null;
  return {
    ref: pick.id,
    payload: {
      title: pick.title,
      body: pick.detail,
      tag: "insights",
      url: pick.tab === "overview" ? "/" : `/?tab=${pick.tab}`,
    },
  };
}

async function buildStreakReminder(ownerSub: string, timeZone: string, today: string): Promise<PushPayload | null> {
  const streak = await loadStreak(ownerSub, timeZone, today);
  if (!streak.atRisk || streak.current < 2) return null;
  return {
    title: `Keep your ${streak.current}-day streak alive`,
    body: "Finish a task or clock in before midnight.",
    tag: "streak",
  };
}

async function buildReminder(
  kind: Exclude<ReminderKind, "shift" | "insights">,
  ownerSub: string,
  today: string,
  now: Date,
  timeZone: string,
): Promise<PushPayload | null> {
  if (kind === "owed") return buildOwedReminder(ownerSub, now);
  if (kind === "streak") return buildStreakReminder(ownerSub, timeZone, today);

  if (kind === "tasks") {
    const rows = await sql<{ title: string; due_date: string }>(
      `select title, to_char(due_date, 'YYYY-MM-DD') as due_date
       from todos
       where owner_sub = $1 and completed_at is null and due_date <= $2::date
       order by due_date asc, created_at asc`,
      [ownerSub, today],
    );
    if (rows.length === 0) return null;
    const overdue = rows.filter((r) => r.due_date < today).length;
    const titles = rows.slice(0, 3).map((r) => r.title).join(", ");
    return {
      title: rows.length === 1 ? "1 task due today" : `${rows.length} tasks need attention`,
      body: overdue > 0 ? `${overdue} overdue. ${titles}` : titles,
      tag: "tasks",
    };
  }

  const rows = await sql<{ name: string }>(
    `select s.name from supplements s
     where s.owner_sub = $1 and s.active = true
       and not exists (
         select 1 from supplement_logs l
         where l.supplement_id = s.id and l.log_date = $2::date and l.taken = true
       )
     order by s.created_at asc`,
    [ownerSub, today],
  );
  if (rows.length === 0) return null;
  return {
    title: rows.length === 1 ? "1 tablet still to take" : `${rows.length} tablets still to take`,
    body: rows.slice(0, 4).map((r) => r.name).join(", "),
    tag: "tablets",
  };
}

async function buildAny(
  kind: Exclude<ReminderKind, "shift">,
  ownerSub: string,
  today: string,
  now: Date,
  timeZone: string,
): Promise<Built | null> {
  if (kind === "insights") return buildInsightReminder(ownerSub, timeZone, today);
  const payload = await buildReminder(kind, ownerSub, today, now, timeZone);
  return payload ? { payload } : null;
}

/** Records that a reminder is going out. Returns false if it already went out. */
async function claim(
  ownerSub: string,
  kind: LoggedKind,
  slot: string,
  localDate: string,
  payload: PushPayload,
  ref: string,
): Promise<string | null> {
  const rows = await sql<{ id: string }>(
    `insert into reminder_log (owner_sub, kind, slot, local_date, title, body, ref)
     values ($1, $2, $3, $4::date, $5, $6, $7)
     on conflict (owner_sub, kind, local_date, slot) do nothing
     returning id`,
    [ownerSub, kind, slot, localDate, payload.title, payload.body, ref],
  );
  const id = rows[0]?.id ?? null;
  if (id) {
    await sql(`delete from reminder_log where owner_sub = $1 and sent_at < now() - interval '60 days'`, [
      ownerSub,
    ]);
  }
  return id;
}

async function deliver(
  ownerSub: string,
  kind: LoggedKind,
  slot: string,
  localDate: string,
  payload: PushPayload | null,
  ref = "",
): Promise<number> {
  if (!payload) return 0;
  const id = await claim(ownerSub, kind, slot, localDate, payload, ref);
  if (!id) return 0;
  const result = await sendPushToOwner(ownerSub, { ...payload, url: payload.url ?? PAGE_FOR[kind] });
  await sql("update reminder_log set delivered = $2 where id = $1", [id, result.sent]);
  return result.sent;
}

function canNotify(settings: ReminderSettings, at: Date, minutes: number): boolean {
  return !isSnoozed(settings, at) && !isQuietTime(settings, minutes);
}

async function pushOwners(): Promise<string[]> {
  const rows = await sql<{ owner_sub: string }>("select distinct owner_sub from push_subscriptions");
  return rows.map((row) => row.owner_sub);
}

export interface ReminderRun {
  owners: number;
  notified: number;
  sent: number;
}

/** Sends whatever each person's own schedule says is due at this moment. */
export async function runDueReminders(at: Date = new Date()): Promise<ReminderRun> {
  const owners = await pushOwners();
  let notified = 0;
  let sent = 0;

  for (const ownerSub of owners) {
    const settings = await loadReminderSettings(ownerSub);
    const local = localTime(settings.timeZone, at);
    if (isSnoozed(settings, at)) continue;
    const quiet = isQuietTime(settings, local.minutes);

    for (const { kind, slot } of quiet ? [] : dueSlots(settings, local)) {
      if (kind === "shift") continue;
      const built = await buildAny(kind, ownerSub, local.date, at, settings.timeZone);
      const count = await deliver(ownerSub, kind, slot, local.date, built?.payload ?? null, built?.ref);
      if (count > 0) notified += 1;
      sent += count;
    }

    if (settings.shiftEnabled && !quiet) {
      const [open] = await sql<{ id: string; clock_in: string }>(
        `select id, clock_in from work_sessions
         where owner_sub = $1 and clock_out is null order by clock_in asc limit 1`,
        [ownerSub],
      );
      if (open) {
        const clockIn = new Date(String(open.clock_in));
        const minutes = Math.floor((at.getTime() - clockIn.getTime()) / 60000);
        const step = shiftNudgeStep(minutes, settings.shiftAfterHours);
        if (step) {
          const payload: PushPayload = {
            title: "Still clocked in",
            body: `Your shift has been running for ${Math.floor(minutes / 60)}h ${minutes % 60}m. Remember to clock out.`,
            tag: "shift",
          };
          const count = await deliver(
            ownerSub,
            "shift",
            `shift:${open.id}:${step}`,
            localTime(settings.timeZone, clockIn).date,
            payload,
          );
          if (count > 0) notified += 1;
          sent += count;
        }
      }
    }

    // A reminder the person timed themselves still goes out during quiet hours.
    for (const reminder of await listCustomReminders(ownerSub)) {
      if (!isCustomDue(reminder, local)) continue;
      const payload: PushPayload = {
        title: reminder.title,
        body: reminder.note || "Your reminder",
        tag: `custom-${reminder.id}`,
      };
      const count = await deliver(
        ownerSub,
        "custom",
        `custom:${reminder.id}@${reminder.time}`,
        local.date,
        payload,
      );
      if (count > 0) notified += 1;
      sent += count;
    }
  }
  return { owners: owners.length, notified, sent };
}

const ENABLED_FLAG: Record<ReminderKind, keyof ReminderSettings> = {
  tasks: "tasksEnabled",
  tablets: "tabletsEnabled",
  shift: "shiftEnabled",
  owed: "owedEnabled",
  insights: "insightsEnabled",
  streak: "streakEnabled",
};

/** Sends one kind of reminder now, for an outside scheduler. It still honours each person's switches. */
export async function runReminders(kind: ReminderKind, at: Date = new Date()): Promise<ReminderRun> {
  const owners = await pushOwners();
  let notified = 0;
  let sent = 0;

  for (const ownerSub of owners) {
    const settings = await loadReminderSettings(ownerSub);
    const local = localTime(settings.timeZone, at);
    if (!settings[ENABLED_FLAG[kind]] || !canNotify(settings, at, local.minutes)) continue;

    let payload: PushPayload | null;
    let ref = "";
    if (kind === "shift") {
      const [open] = await sql<{ clock_in: string }>(
        "select clock_in from work_sessions where owner_sub = $1 and clock_out is null limit 1",
        [ownerSub],
      );
      const minutes = open
        ? Math.floor((at.getTime() - new Date(String(open.clock_in)).getTime()) / 60000)
        : 0;
      payload =
        open && shiftNudgeStep(minutes, settings.shiftAfterHours)
          ? {
              title: "Still clocked in",
              body: `Your shift has been running for ${Math.floor(minutes / 60)}h ${minutes % 60}m. Remember to clock out.`,
              tag: "shift",
            }
          : null;
    } else {
      const built = await buildAny(kind, ownerSub, local.date, at, settings.timeZone);
      payload = built?.payload ?? null;
      ref = built?.ref ?? "";
    }

    const minuteOfDay = `${String(Math.floor(local.minutes / 60)).padStart(2, "0")}:${String(local.minutes % 60).padStart(2, "0")}`;
    const count = await deliver(ownerSub, kind, `cron@${minuteOfDay}`, local.date, payload, ref);
    if (count > 0) notified += 1;
    sent += count;
  }
  return { owners: owners.length, notified, sent };
}
