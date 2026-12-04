import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const txSchema = z.object({
  type: z.enum(["income", "expense"]),
  source: z.enum(["personal", "work_expense"]).default("personal"),
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().max(180).default(""),
  amount: z.number().positive().max(10_000_000),
  txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  taxDeductible: z.boolean().optional().default(false),
  countsTowardOwed: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = txSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid transaction payload" }, 400);
  }

  const d = parsed.data;
  const effectiveTaxDeductible =
    d.source === "work_expense" ? true : Boolean(d.taxDeductible);
  const countsTowardOwed = d.type === "income" && d.source === "personal" && d.countsTowardOwed;

  await sql(
    `insert into finance_transactions (
      id, owner_sub, type, source, category, description, amount, tx_date, tax_deductible,
      counts_toward_owed, is_sample
    ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false)`,
    [
      crypto.randomUUID(),
      viewer.ownerSub,
      d.type,
      d.source,
      d.category,
      d.description,
      d.amount,
      d.txDate,
      effectiveTaxDeductible,
      countsTowardOwed,
    ],
  );

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
