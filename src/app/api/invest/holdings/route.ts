import { jsonPrivate, requireViewer } from "@/lib/auth";
import { holdingSchema } from "@/lib/invest/schemas";
import { buildInvestState, createHolding, refreshQuotes } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = holdingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid holding" }, 400);

  await createHolding(viewer.ownerSub, parsed.data);
  if (parsed.data.symbol) await refreshQuotes(viewer.ownerSub).catch(() => 0);
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}
