import { sql } from "./db";
import {
  DEFAULT_TIME_ZONE,
  defaultReminderSettings,
  isValidTimeZone,
  type ReminderSettings,
} from "./reminder-schedule";

interface SettingsRow {
  time_zone: string;
  tasks_enabled: boolean;
  tasks_time: string;
  tablets_enabled: boolean;
  tablets_morning_time: string;
  tablets_evening_time: string;
  shift_enabled: boolean;
  shift_after_hours: number;
  owed_enabled: boolean;
  owed_weekday: number;
  owed_time: string;
  insights_enabled: boolean;
  insights_weekday: number;
  insights_time: string;
  streak_enabled: boolean;
  streak_time: string;
  quiet_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
  snoozed_until: string | null;
}

function fallbackTimeZone(): string {
  const configured = process.env.REMINDER_TIMEZONE?.trim() ?? "";
  return configured !== "" && isValidTimeZone(configured) ? configured : DEFAULT_TIME_ZONE;
}

export async function loadReminderSettings(ownerSub: string): Promise<ReminderSettings> {
  const [row] = await sql<SettingsRow>(
    `select time_zone, tasks_enabled, tasks_time, tablets_enabled, tablets_morning_time,
            tablets_evening_time, shift_enabled, shift_after_hours, owed_enabled, owed_weekday,
            owed_time, insights_enabled, insights_weekday, insights_time, streak_enabled,
            streak_time, quiet_enabled, quiet_start, quiet_end, snoozed_until
     from reminder_settings where owner_sub = $1`,
    [ownerSub],
  );
  if (!row) return defaultReminderSettings(fallbackTimeZone());
  return {
    timeZone: isValidTimeZone(row.time_zone) ? row.time_zone : fallbackTimeZone(),
    tasksEnabled: row.tasks_enabled,
    tasksTime: row.tasks_time,
    tabletsEnabled: row.tablets_enabled,
    tabletsMorningTime: row.tablets_morning_time,
    tabletsEveningTime: row.tablets_evening_time,
    shiftEnabled: row.shift_enabled,
    shiftAfterHours: Number(row.shift_after_hours),
    owedEnabled: row.owed_enabled,
    owedWeekday: Number(row.owed_weekday),
    owedTime: row.owed_time,
    insightsEnabled: row.insights_enabled,
    insightsWeekday: Number(row.insights_weekday),
    insightsTime: row.insights_time,
    streakEnabled: row.streak_enabled,
    streakTime: row.streak_time,
    quietEnabled: row.quiet_enabled,
    quietStart: row.quiet_start,
    quietEnd: row.quiet_end,
    snoozedUntil: row.snoozed_until ? new Date(String(row.snoozed_until)).toISOString() : null,
  };
}

export async function saveReminderSettings(
  ownerSub: string,
  patch: Partial<ReminderSettings>,
): Promise<ReminderSettings> {
  const next = { ...(await loadReminderSettings(ownerSub)), ...patch };
  await sql(
    `insert into reminder_settings (
       owner_sub, time_zone, tasks_enabled, tasks_time, tablets_enabled, tablets_morning_time,
       tablets_evening_time, shift_enabled, shift_after_hours, owed_enabled, owed_weekday,
       owed_time, quiet_enabled, quiet_start, quiet_end, snoozed_until, insights_enabled,
       insights_weekday, insights_time, streak_enabled, streak_time, updated_at
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, now())
     on conflict (owner_sub) do update set
       time_zone = excluded.time_zone,
       tasks_enabled = excluded.tasks_enabled,
       tasks_time = excluded.tasks_time,
       tablets_enabled = excluded.tablets_enabled,
       tablets_morning_time = excluded.tablets_morning_time,
       tablets_evening_time = excluded.tablets_evening_time,
       shift_enabled = excluded.shift_enabled,
       shift_after_hours = excluded.shift_after_hours,
       owed_enabled = excluded.owed_enabled,
       owed_weekday = excluded.owed_weekday,
       owed_time = excluded.owed_time,
       quiet_enabled = excluded.quiet_enabled,
       quiet_start = excluded.quiet_start,
       quiet_end = excluded.quiet_end,
       snoozed_until = excluded.snoozed_until,
       insights_enabled = excluded.insights_enabled,
       insights_weekday = excluded.insights_weekday,
       insights_time = excluded.insights_time,
       streak_enabled = excluded.streak_enabled,
       streak_time = excluded.streak_time,
       updated_at = now()`,
    [
      ownerSub,
      next.timeZone,
      next.tasksEnabled,
      next.tasksTime,
      next.tabletsEnabled,
      next.tabletsMorningTime,
      next.tabletsEveningTime,
      next.shiftEnabled,
      next.shiftAfterHours,
      next.owedEnabled,
      next.owedWeekday,
      next.owedTime,
      next.quietEnabled,
      next.quietStart,
      next.quietEnd,
      next.snoozedUntil,
      next.insightsEnabled,
      next.insightsWeekday,
      next.insightsTime,
      next.streakEnabled,
      next.streakTime,
    ],
  );
  return next;
}

export interface SentReminder {
  id: string;
  kind: string;
  title: string;
  body: string;
  delivered: number;
  sentAt: string;
}

export async function recentReminders(ownerSub: string, limit = 6): Promise<SentReminder[]> {
  const rows = await sql<{
    id: string;
    kind: string;
    title: string;
    body: string;
    delivered: number;
    sent_at: string;
  }>(
    `select id, kind, title, body, delivered, sent_at
     from reminder_log where owner_sub = $1 order by seq desc limit $2`,
    [ownerSub, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    delivered: Number(row.delivered),
    sentAt: new Date(String(row.sent_at)).toISOString(),
  }));
}
