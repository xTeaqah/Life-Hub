import { jsonPrivate, requireViewer } from "@/lib/auth";
import { buildForexState, runBotTick } from "@/lib/forex/store";
import { ensureUserInitialized } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const autoTick = new URL(request.url).searchParams.get("tick") === "1";
  const lastTick = autoTick ? await runBotTick(viewer.ownerSub).catch(() => null) : null;
  return jsonPrivate(await buildForexState(viewer.ownerSub, lastTick));
}
