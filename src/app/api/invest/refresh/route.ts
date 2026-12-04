import { jsonPrivate, requireViewer } from "@/lib/auth";
import { buildInvestState, refreshQuotes } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  await refreshQuotes(viewer.ownerSub).catch(() => 0);
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}
