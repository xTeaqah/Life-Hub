import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { MoneyError, setBalances } from "@/lib/money";
import { loadHubSnapshot } from "@/lib/snapshot";
import { ensureUserInitialized } from "@/lib/seed";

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

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  try {
    await setBalances(viewer.ownerSub, parsed.data);
  } catch (error) {
    if (error instanceof MoneyError) return jsonPrivate({ error: error.message }, error.status);
    throw error;
  }

  return jsonPrivate(await loadHubSnapshot(viewer));
}
