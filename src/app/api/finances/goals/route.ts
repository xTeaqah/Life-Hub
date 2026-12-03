import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const goalSchema = z.object({
  name: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(60).default("Savings"),
  currentAmount: z.number().min(0).max(100_000_000),
  targetAmount: z.number().positive().max(100_000_000),
  monthlyContribution: z.number().min(0).max(10_000_000).default(0),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = goalSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid wealth goal payload" }, 400);
  }

  const d = parsed.data;
  await sql(
    `insert into wealth_goals (
      id, owner_sub, name, category, current_amount, target_amount, monthly_contribution, is_sample
    ) values ($1, $2, $3, $4, $5, $6, $7, false)`,
    [
      crypto.randomUUID(),
      viewer.ownerSub,
      d.name,
      d.category,
      d.currentAmount,
      d.targetAmount,
      d.monthlyContribution,
    ],
  );

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
