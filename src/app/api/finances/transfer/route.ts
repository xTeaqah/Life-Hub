import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { MoneyError, transferBetweenAccounts } from "@/lib/money";
import { ensureUserInitialized } from "@/lib/seed";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  from: z.enum(["bank", "cash"]),
  to: z.enum(["bank", "cash"]),
  amount: z.number().positive().max(10_000_000),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid transfer" }, 400);
  }

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  try {
    await transferBetweenAccounts(viewer.ownerSub, parsed.data);
  } catch (error) {
    if (error instanceof MoneyError) return jsonPrivate({ error: error.message }, error.status);
    throw error;
  }

  return jsonPrivate(await loadHubSnapshot(viewer));
}
