import { jsonPrivate, requireViewer } from "@/lib/auth";
import { buildInvestState, refreshQuotes } from "@/lib/invest/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  if (new URL(request.url).searchParams.get("refresh") === "1") {
    await refreshQuotes(viewer.ownerSub).catch(() => 0);
  }
  return jsonPrivate(await buildInvestState(viewer.ownerSub));
}
