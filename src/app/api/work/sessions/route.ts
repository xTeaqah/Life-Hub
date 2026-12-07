import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { num, sql } from "@/lib/db";
import { toISODate } from "@/lib/format";
import { loadHubSnapshot } from "@/lib/snapshot";
import { computeSessionEarnings } from "@/lib/work-pay";

export const dynamic = "force-dynamic";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const clockInSchema = z.object({
  action: z.literal("clock_in"),
  client: z.string().trim().min(1).max(100),
  project: z.string().trim().max(120).optional().default(""),
  hourlyRate: z.number().min(0).max(10000),
  notes: z.string().trim().max(500).optional().default(""),
});

const clockOutSchema = z.object({
  action: z.literal("clock_out"),
  sessionId: z.string().uuid(),
  notes: z.string().trim().max(500).optional(),
});

const manualSchema = z.object({
  action: z.literal("log_manual"),
  client: z.string().trim().min(1).max(100),
  project: z.string().trim().max(120).optional().default(""),
  hourlyRate: z.number().min(0).max(10000),
  durationMinutes: z.number().int().min(1).max(1440),
  date: z.string().regex(isoDateRegex),
  notes: z.string().trim().max(500).optional().default(""),
});

const bodySchema = z.discriminatedUnion("action", [
  clockInSchema,
  clockOutSchema,
  manualSchema,
]);

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid work session payload" }, 400);
  }

  const data = parsed.data;

  if (data.action === "clock_in") {
    const active = await sql<{ id: string }>(
      "select id from work_sessions where owner_sub = $1 and clock_out is null",
      [viewer.ownerSub],
    );
    if (active.length > 0) {
      return jsonPrivate(
        { error: "You already have an active shift running. Clock out first." },
        409,
      );
    }

    await sql(
      `insert into work_sessions (
        id, owner_sub, client, project, notes, hourly_rate, clock_in, clock_out, duration_minutes, earnings, is_sample
      ) values ($1, $2, $3, $4, $5, $6, now(), null, 0, 0, false)`,
      [
        crypto.randomUUID(),
        viewer.ownerSub,
        data.client,
        data.project,
        data.notes,
        data.hourlyRate,
      ],
    );
  } else if (data.action === "clock_out") {
    const rows = await sql<Record<string, unknown>>(
      `select id, client, project, notes, hourly_rate, clock_in
       from work_sessions
       where id = $1 and owner_sub = $2 and clock_out is null`,
      [data.sessionId, viewer.ownerSub],
    );
    if (rows.length === 0) {
      return jsonPrivate({ error: "Active shift not found" }, 404);
    }

    const row = rows[0];
    const clockIn = new Date(String(row.clock_in));
    const clockOut = new Date();
    const elapsedMinutes = Math.max(
      1,
      Math.round((clockOut.getTime() - clockIn.getTime()) / 60_000),
    );
    const rate = num(row.hourly_rate);
    const pay = computeSessionEarnings(elapsedMinutes, rate);
    const finalNotes = data.notes !== undefined ? data.notes : String(row.notes ?? "");

    await sql(
      `update work_sessions
       set clock_out = $1, duration_minutes = $2, earnings = $3, notes = $4
       where id = $5 and owner_sub = $6`,
      [
        clockOut.toISOString(),
        elapsedMinutes,
        pay.earnings,
        finalNotes,
        data.sessionId,
        viewer.ownerSub,
      ],
    );

    const client = String(row.client ?? "General");
    const project = String(row.project ?? "");
    const desc = project ? `${client} — ${project}` : client;
    const incomeDesc = pay.longShift ? `${desc} (incl. £50 long-shift bonus)` : desc;

    if (pay.earnings > 0) {
      await sql(
        `insert into finance_transactions (
          id, owner_sub, type, source, work_session_id, category, description, amount, tx_date, tax_deductible, is_sample
        ) values ($1, $2, 'income', 'work_session', $3, 'Work Income', $4, $5, $6, false, false)`,
        [
          crypto.randomUUID(),
          viewer.ownerSub,
          data.sessionId,
          incomeDesc,
          pay.earnings,
          toISODate(clockOut),
        ],
      );
    }
  } else if (data.action === "log_manual") {
    const id = crypto.randomUUID();
    const clockIn = new Date(`${data.date}T12:00:00.000Z`);
    const clockOut = new Date(clockIn.getTime() + data.durationMinutes * 60_000);
    const pay = computeSessionEarnings(data.durationMinutes, data.hourlyRate);

    await sql(
      `insert into work_sessions (
        id, owner_sub, client, project, notes, hourly_rate, clock_in, clock_out, duration_minutes, earnings, is_sample
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false)`,
      [
        id,
        viewer.ownerSub,
        data.client,
        data.project,
        data.notes,
        data.hourlyRate,
        clockIn.toISOString(),
        clockOut.toISOString(),
        data.durationMinutes,
        pay.earnings,
      ],
    );

    const desc = data.project ? `${data.client} — ${data.project}` : data.client;
    const incomeDesc = pay.longShift ? `${desc} (incl. £50 long-shift bonus)` : desc;
    if (pay.earnings > 0) {
      await sql(
        `insert into finance_transactions (
          id, owner_sub, type, source, work_session_id, category, description, amount, tx_date, tax_deductible, is_sample
        ) values ($1, $2, 'income', 'work_session', $3, 'Work Income', $4, $5, $6, false, false)`,
        [crypto.randomUUID(), viewer.ownerSub, id, incomeDesc, pay.earnings, data.date],
      );
    }
  }

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
