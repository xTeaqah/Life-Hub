import { jsonPrivate, requireViewer } from "@/lib/auth";
import { loadHubSnapshot } from "@/lib/snapshot";
import { ensureUserInitialized } from "@/lib/seed";
import { steamSchema } from "@/lib/skins/schemas";
import { buildSkinsState, refreshSkinPrices, syncSteamInventory } from "@/lib/skins/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = steamSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Enter a Steam trade URL, SteamID64, or profile link" }, 400);
  }

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  const snapshot = await loadHubSnapshot(viewer);
  const result = await syncSteamInventory(viewer.ownerSub, parsed.data.steamId);
  if (result.error) {
    return jsonPrivate(
      {
        error: result.error,
        ...(await buildSkinsState(viewer.ownerSub, snapshot.settings.currency)),
      },
      400,
    );
  }
  await refreshSkinPrices(viewer.ownerSub, snapshot.settings.currency).catch(() => 0);
  return jsonPrivate({
    ...(await buildSkinsState(viewer.ownerSub, snapshot.settings.currency)),
    sync: { added: result.added, total: result.total },
  });
}
