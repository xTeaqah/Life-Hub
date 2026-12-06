import { jsonPrivate, requireViewer } from "@/lib/auth";
import { loadHubSnapshot } from "@/lib/snapshot";
import { ensureUserInitialized } from "@/lib/seed";
import { buildSkinsState, refreshSkinPrices } from "@/lib/skins/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const snapshot = await loadHubSnapshot(viewer);
  if (new URL(request.url).searchParams.get("refresh") === "1") {
    await refreshSkinPrices(viewer.ownerSub, snapshot.settings.currency).catch(() => 0);
  }
  return jsonPrivate(await buildSkinsState(viewer.ownerSub, snapshot.settings.currency));
}
