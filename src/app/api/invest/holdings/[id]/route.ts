import { jsonPrivate, requireViewer } from "@/lib/auth";
import { holdingPatchSchema, idSchema } from "@/lib/invest/schemas";
import { buildInvestState, deleteHolding, updateHolding } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonPrivate({ error: "Invalid holding id" }, 400);
  const parsed = holdingPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid holding update" }, 400);

  await updateHolding(viewer.ownerSub, id, parsed.data);
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}

export async function DELETE(request: Request, context: Context) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonPrivate({ error: "Invalid holding id" }, 400);

  await deleteHolding(viewer.ownerSub, id);
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}
