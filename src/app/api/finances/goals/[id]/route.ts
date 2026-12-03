import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();
const patchSchema = z.object({
  addAmount: z.number().min(-10_000_000).max(10_000_000).optional(),
  currentAmount: z.number().min(0).max(100_000_000).optional(),
  monthlyContribution: z.number().min(0).max(10_000_000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid goal id" }, 400);
  }

  const raw = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid update payload" }, 400);
  }

  const d = parsed.data;
  if (d.addAmount !== undefined) {
    await sql(
      `update wealth_goals
       set current_amount = greatest(0, current_amount + $1)
       where id = $2 and owner_sub = $3`,
      [d.addAmount, id, viewer.ownerSub],
    );
  } else {
    await sql(
      `update wealth_goals
       set current_amount = coalesce($1, current_amount),
           monthly_contribution = coalesce($2, monthly_contribution)
       where id = $3 and owner_sub = $4`,
      [d.currentAmount ?? null, d.monthlyContribution ?? null, id, viewer.ownerSub],
    );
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
    return jsonPrivate({ error: "Invalid goal id" }, 400);
  }

  await sql("delete from wealth_goals where id = $1 and owner_sub = $2", [
    id,
    viewer.ownerSub,
  ]);

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
