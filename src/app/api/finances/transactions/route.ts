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
  paidFrom: z.enum(["bank", "cash"]).optional(),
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
  if (d.type === "expense" && !d.paidFrom) {
    return jsonPrivate({ error: "Choose bank or cash for this payment" }, 400);
  }
  const effectiveTaxDeductible =
    d.source === "work_expense" ? true : Boolean(d.taxDeductible);
  const countsTowardOwed = d.type === "income" && d.source === "personal" && d.countsTowardOwed;
  const paidFrom = d.type === "expense" ? d.paidFrom ?? null : null;
  const amount = Math.round(d.amount * 100) / 100;

  await sql(
    `with inserted as (
      insert into finance_transactions (
        id, owner_sub, type, source, category, description, amount, tx_date, tax_deductible,
        counts_toward_owed, paid_from, is_sample
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, false)
      returning amount, paid_from
    )
    update user_settings as settings
    set bank_balance = settings.bank_balance - case when inserted.paid_from = 'bank' then inserted.amount else 0 end,
        cash_balance = settings.cash_balance - case when inserted.paid_from = 'cash' then inserted.amount else 0 end,
        updated_at = now()
    from inserted
    where settings.owner_sub = $2`,
    [
      crypto.randomUUID(),
      viewer.ownerSub,
      d.type,
      d.source,
      d.category,
      d.description,
      amount,
      d.txDate,
      effectiveTaxDeductible,
      countsTowardOwed,
      paidFrom,
    ],
  );

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
