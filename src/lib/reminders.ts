import { sql } from "./db";
import { toISODate } from "./format";
import { type PushPayload, sendPushToOwner } from "./push";

export type ReminderKind = "tasks" | "tablets" | "shift";

const LONG_SHIFT_HOURS = 10;

async function buildReminder(
  kind: ReminderKind,
  ownerSub: string,
  today: string,
): Promise<PushPayload | null> {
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

  if (kind === "tablets") {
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

  const rows = await sql<{ clock_in: string }>(
    "select clock_in from work_sessions where owner_sub = $1 and clock_out is null",
    [ownerSub],
  );
  if (rows.length === 0) return null;
  const minutes = Math.floor((Date.now() - new Date(String(rows[0].clock_in)).getTime()) / 60000);
  if (minutes < LONG_SHIFT_HOURS * 60) return null;
  return {
    title: "Still clocked in",
    body: `Your shift has been running for ${Math.floor(minutes / 60)}h ${minutes % 60}m. Remember to clock out.`,
    tag: "shift",
  };
}

export async function runReminders(
  kind: ReminderKind,
  localDate?: string,
): Promise<{ owners: number; notified: number; sent: number }> {
  const owners = await sql<{ owner_sub: string }>(
    "select distinct owner_sub from push_subscriptions",
  );
  const today = localDate ?? toISODate(new Date());

  let notified = 0;
  let sent = 0;
  for (const { owner_sub } of owners) {
    const reminder = await buildReminder(kind, owner_sub, today);
    if (!reminder) continue;
    const result = await sendPushToOwner(owner_sub, { ...reminder, url: "/" });
    if (result.sent > 0) notified += 1;
    sent += result.sent;
  }
  return { owners: owners.length, notified, sent };
}
