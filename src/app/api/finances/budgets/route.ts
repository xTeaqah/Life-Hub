import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const budgetSchema = z.object({
  category: z.string().trim().min(1).max(60),
  monthlyLimit: z.number().positive().max(1_000_000),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = budgetSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid budget payload" }, 400);
  }

  await sql(
    `insert into finance_budgets (id, owner_sub, category, monthly_limit, is_sample)
     values ($1, $2, $3, $4, false)
     on conflict (owner_sub, category)
     do update set monthly_limit = excluded.monthly_limit, is_sample = false`,
    [
      crypto.randomUUID(),
      viewer.ownerSub,
      parsed.data.category,
      parsed.data.monthlyLimit,
    ],
  );

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
