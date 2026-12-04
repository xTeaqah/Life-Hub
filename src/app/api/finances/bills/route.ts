import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { createBill } from "@/lib/recurring-bills";
import { ensureUserInitialized } from "@/lib/seed";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const billSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(60).default("Utilities & Bills"),
  amount: z.number().positive().max(10_000_000),
  dayOfMonth: z.number().int().min(1).max(31),
  paidFrom: z.enum(["bank", "cash"]).default("bank"),
  enabled: z.boolean().default(true),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = billSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid bill" }, 400);

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  await createBill(viewer.ownerSub, parsed.data);
  return jsonPrivate(await loadHubSnapshot(viewer));
}
