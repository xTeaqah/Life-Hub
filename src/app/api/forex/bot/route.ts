import { jsonPrivate, requireViewer } from "@/lib/auth";
import { botSchema } from "@/lib/forex/schemas";
import { buildForexState, updateBot } from "@/lib/forex/store";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = botSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid bot settings" }, 400);

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  await updateBot(viewer.ownerSub, {
    enabled: parsed.data.enabled,
    strategy: parsed.data.strategy,
    riskPercent: parsed.data.riskPercent,
    maxPositions: parsed.data.maxPositions,
  });
  return jsonPrivate(await buildForexState(viewer.ownerSub));
}
