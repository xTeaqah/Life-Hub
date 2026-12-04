import crypto from "node:crypto";
import { addDays } from "./dates";
import { sql } from "./db";
import { localTime } from "./reminder-schedule";
import { loadReminderSettings } from "./reminder-settings";
import { normalizeDays, occurrenceDates } from "./task-schedule";
import type { RecurringTodo, TodoPriority } from "./types";

/** How far ahead repeating tasks are put on the calendar. */
export const GENERATE_AHEAD_DAYS = 35;
/** How far back a missed day is still filled in, so a long break does not pile up overdue tasks. */
export const BACKFILL_DAYS = 7;

interface SeriesRow {
  id: string;
  title: string;
  priority: TodoPriority;
  area: string;
  days: number[];
  enabled: boolean;
  start_date: string;
  generated_through: string;
}

const COLUMNS = `id, title, priority, area, days, enabled,
                 to_char(start_date, 'YYYY-MM-DD') as start_date,
                 to_char(generated_through, 'YYYY-MM-DD') as generated_through`;

export async function todayFor(ownerSub: string): Promise<string> {
  const settings = await loadReminderSettings(ownerSub);
  return localTime(settings.timeZone).date;
}

export async function listRecurringTodos(ownerSub: string): Promise<RecurringTodo[]> {
  const rows = await sql<SeriesRow>(
    `select ${COLUMNS} from recurring_todos where owner_sub = $1 order by created_at asc`,
    [ownerSub],
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    priority: row.priority,
    area: row.area,
    days: normalizeDays(row.days.map(Number)),
    enabled: row.enabled,
    startDate: row.start_date,
  }));
}

export interface RecurringTodoInput {
  title: string;
  priority: TodoPriority;
  area: string;
  days: number[];
  startDate: string;
}

export async function createRecurringTodo(ownerSub: string, input: RecurringTodoInput): Promise<string> {
  const id = crypto.randomUUID();
  await sql(
    `insert into recurring_todos (id, owner_sub, title, priority, area, days, start_date, generated_through)
     values ($1, $2, $3, $4, $5, $6, $7::date, $8::date)`,
    [
      id,
      ownerSub,
      input.title,
      input.priority,
      input.area,
      normalizeDays(input.days),
      input.startDate,
      addDays(input.startDate, -1),
    ],
  );
  return id;
}

async function removeFutureOccurrences(ownerSub: string, id: string, today: string): Promise<void> {
  await sql(
    `delete from todos
     where owner_sub = $1 and recurring_id = $2 and completed_at is null and due_date >= $3::date`,
    [ownerSub, id, today],
  );
}

export async function setRecurringTodoEnabled(
  ownerSub: string,
  id: string,
  enabled: boolean,
  today: string,
): Promise<void> {
  const rows = await sql<{ id: string }>(
    `update recurring_todos
     set enabled = $3,
         generated_through = case when $3::boolean then greatest(generated_through, $4::date - 1) else $4::date - 1 end
     where id = $1 and owner_sub = $2
     returning id`,
    [id, ownerSub, enabled, today],
  );
  if (rows.length > 0 && !enabled) await removeFutureOccurrences(ownerSub, id, today);
}

/** Stops a repeating task. Finished and past occurrences stay in the history. */
export async function stopRecurringTodo(ownerSub: string, id: string, today: string): Promise<void> {
  await removeFutureOccurrences(ownerSub, id, today);
  await sql("delete from recurring_todos where id = $1 and owner_sub = $2", [id, ownerSub]);
}

/**
 * Puts each repeating task onto the calendar as ordinary tasks, so they can be ticked off one day at a time.
 * Only dates after `generated_through` are added, so a day you deleted or cleared never comes back.
 */
export async function materializeRecurringTodos(ownerSub: string, today?: string): Promise<void> {
  const now = today ?? (await todayFor(ownerSub));
  const series = await sql<SeriesRow>(
    `select ${COLUMNS} from recurring_todos where owner_sub = $1 and enabled`,
    [ownerSub],
  );
  const last = addDays(now, GENERATE_AHEAD_DAYS);
  const earliest = addDays(now, -BACKFILL_DAYS);

  for (const row of series) {
    const next = addDays(row.generated_through, 1);
    const from = next > earliest ? next : earliest;
    if (from > last) continue;
    for (const date of occurrenceDates(row.days.map(Number), from, last)) {
      await sql(
        `insert into todos (id, owner_sub, title, due_date, priority, area, is_sample, recurring_id)
         values ($1, $2, $3, $4::date, $5, $6, false, $7)
         on conflict (recurring_id, due_date) where recurring_id is not null do nothing`,
        [crypto.randomUUID(), ownerSub, row.title, date, row.priority, row.area, row.id],
      );
    }
    await sql("update recurring_todos set generated_through = $2::date where id = $1", [row.id, last]);
  }
}
