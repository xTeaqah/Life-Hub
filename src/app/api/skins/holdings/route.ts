import { jsonPrivate, requireViewer } from "@/lib/auth";
import { loadHubSnapshot } from "@/lib/snapshot";
import { ensureUserInitialized } from "@/lib/seed";
import { holdingSchema } from "@/lib/skins/schemas";
import { buildSkinsState, createSkinHolding } from "@/lib/skins/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = holdingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Check the skin details" }, 400);

  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  await createSkinHolding(viewer.ownerSub, parsed.data);
  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(await buildSkinsState(viewer.ownerSub, snapshot.settings.currency));
}
