import { jsonPrivate, requireViewer } from "@/lib/auth";
import { loadHubSnapshot } from "@/lib/snapshot";
import { holdingPatchSchema } from "@/lib/skins/schemas";
import { buildSkinsState, deleteSkinHolding, updateSkinHolding } from "@/lib/skins/store";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await params;
  const parsed = holdingPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid skin update" }, 400);

  const ok = await updateSkinHolding(viewer.ownerSub, id, parsed.data);
  if (!ok) return jsonPrivate({ error: "Skin not found" }, 404);

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(await buildSkinsState(viewer.ownerSub, snapshot.settings.currency));
}

export async function DELETE(request: Request, { params }: Params) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await params;
  const ok = await deleteSkinHolding(viewer.ownerSub, id);
  if (!ok) return jsonPrivate({ error: "Skin not found" }, 404);

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(await buildSkinsState(viewer.ownerSub, snapshot.settings.currency));
}
