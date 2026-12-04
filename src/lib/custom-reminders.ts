import { sql } from "./db";
import type { CustomReminder } from "./weekly-plan";

interface Row {
  id: string;
  title: string;
  note: string;
  remind_time: string;
  days: number[];
  enabled: boolean;
}

function toReminder(row: Row): CustomReminder {
  return {
    id: row.id,
    title: row.title,
    note: row.note,
    time: row.remind_time,
    days: [...row.days].map(Number).sort((a, b) => a - b),
    enabled: row.enabled,
  };
}

export async function listCustomReminders(ownerSub: string): Promise<CustomReminder[]> {
  const rows = await sql<Row>(
    `select id, title, note, remind_time, days, enabled
     from custom_reminders where owner_sub = $1 order by remind_time asc, created_at asc`,
    [ownerSub],
  );
  return rows.map(toReminder);
}

export type CustomReminderInput = Omit<CustomReminder, "id">;

export async function createCustomReminder(
  ownerSub: string,
  input: CustomReminderInput,
): Promise<CustomReminder> {
  const [row] = await sql<Row>(
    `insert into custom_reminders (owner_sub, title, note, remind_time, days, enabled)
     values ($1, $2, $3, $4, $5::int[], $6)
     returning id, title, note, remind_time, days, enabled`,
    [ownerSub, input.title, input.note, input.time, input.days, input.enabled],
  );
  return toReminder(row);
}

export async function updateCustomReminder(
  ownerSub: string,
  id: string,
  patch: Partial<CustomReminderInput>,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update custom_reminders set
       title = coalesce($3, title),
       note = coalesce($4, note),
       remind_time = coalesce($5, remind_time),
       days = coalesce($6::int[], days),
       enabled = coalesce($7, enabled)
     where id = $1 and owner_sub = $2
     returning id`,
    [
      id,
      ownerSub,
      patch.title ?? null,
      patch.note ?? null,
      patch.time ?? null,
      patch.days ?? null,
      patch.enabled ?? null,
    ],
  );
  return rows.length > 0;
}

export async function deleteCustomReminder(ownerSub: string, id: string): Promise<void> {
  await sql("delete from custom_reminders where id = $1 and owner_sub = $2", [id, ownerSub]);
}
