import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { num, sql } from "@/lib/db";
import { toISODate } from "@/lib/format";
import { loadHubSnapshot } from "@/lib/snapshot";
import { computeSessionEarnings } from "@/lib/work-pay";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

const patchSchema = z.object({
  client: z.string().trim().min(1).max(100).optional(),
  project: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
  hourlyRate: z.number().min(0).max(10000).optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid session id" }, 400);
  }

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid shift update" }, 400);
  }
  const patch = parsed.data;
  if (Object.keys(patch).length === 0) {
    return jsonPrivate({ error: "Nothing to update" }, 400);
  }

  const rows = await sql<Record<string, unknown>>(
    `select id, client, project, notes, hourly_rate, clock_in, clock_out, duration_minutes, earnings, paid_at
     from work_sessions
     where id = $1 and owner_sub = $2`,
    [id, viewer.ownerSub],
  );
  if (rows.length === 0) {
    return jsonPrivate({ error: "Shift not found" }, 404);
  }

  const row = rows[0]!;
  if (row.clock_out == null) {
    return jsonPrivate({ error: "Clock out first, then edit the finished shift." }, 409);
  }
  if (row.paid_at != null) {
    return jsonPrivate(
      { error: "This shift is already marked paid. Undo payment first if you need to edit it." },
      409,
    );
  }

  const client = patch.client ?? String(row.client ?? "General");
  const project = patch.project ?? String(row.project ?? "");
  const notes = patch.notes ?? String(row.notes ?? "");
  const hourlyRate = patch.hourlyRate ?? num(row.hourly_rate);
  const durationMinutes = patch.durationMinutes ?? Number(row.duration_minutes);
  const clockIn = new Date(String(row.clock_in));
  const clockOut = new Date(clockIn.getTime() + durationMinutes * 60_000);
  const pay = computeSessionEarnings(durationMinutes, hourlyRate);
  const descBase = project ? `${client} — ${project}` : client;
  const incomeDesc = pay.longShift ? `${descBase} (incl. £50 long-shift bonus)` : descBase;

  await sql(
    `update work_sessions set
       client = $3,
       project = $4,
       notes = $5,
       hourly_rate = $6,
       duration_minutes = $7,
       clock_out = $8,
       earnings = $9
     where id = $1 and owner_sub = $2`,
    [
      id,
      viewer.ownerSub,
      client,
      project,
      notes,
      hourlyRate,
      durationMinutes,
      clockOut.toISOString(),
      pay.earnings,
    ],
  );

  const linked = await sql<{ id: string }>(
    `select id from finance_transactions
     where owner_sub = $1 and work_session_id = $2 and source = 'work_session'`,
    [viewer.ownerSub, id],
  );

  if (pay.earnings > 0) {
    if (linked.length > 0) {
      await sql(
        `update finance_transactions set
           description = $3,
           amount = $4,
           tx_date = $5
         where id = $1 and owner_sub = $2`,
        [linked[0]!.id, viewer.ownerSub, incomeDesc, pay.earnings, toISODate(clockIn)],
      );
    } else {
      await sql(
        `insert into finance_transactions (
          id, owner_sub, type, source, work_session_id, category, description, amount, tx_date, tax_deductible, is_sample
        ) values (gen_random_uuid(), $1, 'income', 'work_session', $2, 'Work Income', $3, $4, $5, false, false)`,
        [viewer.ownerSub, id, incomeDesc, pay.earnings, toISODate(clockIn)],
      );
    }
  } else if (linked.length > 0) {
    await sql(`delete from finance_transactions where id = $1 and owner_sub = $2`, [
      linked[0]!.id,
      viewer.ownerSub,
    ]);
  }

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid session id" }, 400);
  }

  // Delete linked finance income entry as well so Finances stays in sync
  await sql(
    "delete from finance_transactions where work_session_id = $1 and owner_sub = $2",
    [id, viewer.ownerSub],
  );
  await sql("delete from work_sessions where id = $1 and owner_sub = $2", [
    id,
    viewer.ownerSub,
  ]);

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
