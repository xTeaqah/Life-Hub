import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { logTransaction, MoneyError } from "@/lib/money";
import { ensureUserInitialized } from "@/lib/seed";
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

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  try {
    await logTransaction(viewer.ownerSub, parsed.data);
  } catch (error) {
    if (error instanceof MoneyError) return jsonPrivate({ error: error.message }, error.status);
    throw error;
  }

  return jsonPrivate(await loadHubSnapshot(viewer));
}
