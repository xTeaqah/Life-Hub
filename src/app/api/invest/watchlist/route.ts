import { jsonPrivate, requireViewer } from "@/lib/auth";
import { watchSchema } from "@/lib/invest/schemas";
import { addWatch, buildInvestState, refreshQuotes } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = watchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid watchlist entry" }, 400);

  await addWatch(viewer.ownerSub, parsed.data);
  await refreshQuotes(viewer.ownerSub).catch(() => 0);
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}
