import { jsonPrivate, requireViewer } from "@/lib/auth";
import { buildForexState, runBotTick } from "@/lib/forex/store";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const lastTick = await runBotTick(viewer.ownerSub);
  return jsonPrivate(await buildForexState(viewer.ownerSub, lastTick));
}
