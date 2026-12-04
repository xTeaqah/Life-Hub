import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { markPaid, undoLastPayment } from "@/lib/money";
import { loadHubSnapshot } from "@/lib/snapshot";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("mark_paid"),
    sessionIds: z.array(z.string().uuid()).max(500).default([]),
    expenseIds: z.array(z.string().uuid()).max(500).default([]),
    incomeIds: z.array(z.string().uuid()).max(500).default([]),
    account: z.enum(["bank", "cash"]),
  }),
  z.object({ action: z.literal("undo_last") }),
]);

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Choose bank or cash for this payment" }, 400);
  }

  const data = parsed.data;

  if (data.action === "mark_paid") {
    if (
      data.sessionIds.length === 0 &&
      data.expenseIds.length === 0 &&
      data.incomeIds.length === 0
    ) {
      return jsonPrivate({ error: "Nothing to mark as paid" }, 400);
    }
    await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
    await markPaid(viewer.ownerSub, data);
  } else {
    await undoLastPayment(viewer.ownerSub);
  }

  return jsonPrivate(await loadHubSnapshot(viewer));
}
