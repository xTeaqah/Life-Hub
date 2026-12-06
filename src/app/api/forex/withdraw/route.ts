import { jsonPrivate, requireViewer } from "@/lib/auth";
import { fundSchema } from "@/lib/forex/schemas";
import { buildForexState, withdrawAccount } from "@/lib/forex/store";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = fundSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Enter a positive amount to withdraw" }, 400);

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const result = await withdrawAccount(viewer.ownerSub, parsed.data.amount);
  if (!result.ok) return jsonPrivate({ error: result.error }, 400);
  return jsonPrivate(await buildForexState(viewer.ownerSub));
}
