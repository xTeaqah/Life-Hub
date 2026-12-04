import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

const owedSchema = z.object({
  countsTowardOwed: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid transaction id" }, 400);
  }

  const parsed = owedSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid transaction update" }, 400);
  }

  const updated = await sql(
    `update finance_transactions
     set counts_toward_owed = $3,
         reimbursed_at = case when $3 then null else reimbursed_at end
     where id = $1
       and owner_sub = $2
       and type = 'income'
       and source = 'personal'
     returning id`,
    [id, viewer.ownerSub, parsed.data.countsTowardOwed],
  );
  if (updated.length === 0) {
    return jsonPrivate({ error: "Income entry not found" }, 404);
  }

  return jsonPrivate(await loadHubSnapshot(viewer));
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid transaction id" }, 400);
  }

  await sql(
    "delete from finance_transactions where id = $1 and owner_sub = $2",
    [id, viewer.ownerSub],
  );

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
