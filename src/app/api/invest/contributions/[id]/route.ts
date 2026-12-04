import { jsonPrivate, requireViewer } from "@/lib/auth";
import { idSchema } from "@/lib/invest/schemas";
import { buildInvestState, deleteContribution } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonPrivate({ error: "Invalid contribution id" }, 400);

  await deleteContribution(viewer.ownerSub, id);
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}
