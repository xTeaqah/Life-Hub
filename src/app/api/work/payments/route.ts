import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("mark_paid"),
    sessionIds: z.array(z.string().uuid()).max(500).default([]),
    expenseIds: z.array(z.string().uuid()).max(500).default([]),
    incomeIds: z.array(z.string().uuid()).max(500).default([]),
  }),
  z.object({ action: z.literal("undo_last") }),
]);

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid payment request" }, 400);
  }

  const data = parsed.data;

  if (data.action === "mark_paid") {
    if (
      data.sessionIds.length === 0 &&
      data.expenseIds.length === 0 &&
      data.incomeIds.length === 0
    ) {
      return jsonPrivate({ error: "Nothing to mark as paid" }, 400);
    }
    const paidAt = new Date().toISOString();
    await sql(
      `update work_sessions set paid_at = $3::timestamptz
       where owner_sub = $1
         and id = any($2::uuid[])
         and clock_out is not null
         and paid_at is null`,
      [viewer.ownerSub, data.sessionIds, paidAt],
    );
    await sql(
      `update finance_transactions set reimbursed_at = $3::timestamptz
       where owner_sub = $1
         and id = any($2::uuid[])
         and source = 'work_expense'
         and type = 'expense'
         and reimbursed_at is null`,
      [viewer.ownerSub, data.expenseIds, paidAt],
    );
    await sql(
      `update finance_transactions set reimbursed_at = $3::timestamptz
       where owner_sub = $1
         and id = any($2::uuid[])
         and type = 'income'
         and source <> 'work_session'
         and counts_toward_owed = true
         and reimbursed_at is null`,
      [viewer.ownerSub, data.incomeIds, paidAt],
    );
  } else {
    const latest = await sql<{ latest: unknown }>(
      `select greatest(
         (select max(paid_at) from work_sessions where owner_sub = $1),
         (select max(reimbursed_at) from finance_transactions where owner_sub = $1)
       )::text as latest`,
      [viewer.ownerSub],
    );
    const at = latest[0]?.latest;
    if (at) {
      const iso = String(at);
      await sql(
        `update work_sessions set paid_at = null where owner_sub = $1 and paid_at = $2::timestamptz`,
        [viewer.ownerSub, iso],
      );
      await sql(
        `update finance_transactions set reimbursed_at = null where owner_sub = $1 and reimbursed_at = $2::timestamptz`,
        [viewer.ownerSub, iso],
      );
    }
  }

  return jsonPrivate(await loadHubSnapshot(viewer));
}
