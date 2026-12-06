import { jsonPrivate, requireViewer } from "@/lib/auth";
import { fundSchema } from "@/lib/forex/schemas";
import { buildForexState, fundAccount } from "@/lib/forex/store";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = fundSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Enter a positive amount to fund" }, 400);

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  await fundAccount(viewer.ownerSub, parsed.data.amount);
  return jsonPrivate(await buildForexState(viewer.ownerSub));
}
