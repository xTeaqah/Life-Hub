import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const money = z.number().finite().min(-10_000_000).max(10_000_000);

const bodySchema = z
  .object({
    bankBalance: money.optional(),
    cashBalance: money.optional(),
  })
  .refine((value) => value.bankBalance !== undefined || value.cashBalance !== undefined, {
    message: "Provide a bank or cash balance",
  });

export async function PATCH(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid balance" }, 400);
  }

  const { bankBalance, cashBalance } = parsed.data;
  await sql(
    `update user_settings set
      bank_balance = coalesce($2, bank_balance),
      cash_balance = coalesce($3, cash_balance),
      updated_at = now()
     where owner_sub = $1`,
    [viewer.ownerSub, bankBalance ?? null, cashBalance ?? null],
  );

  return jsonPrivate(await loadHubSnapshot(viewer));
}
