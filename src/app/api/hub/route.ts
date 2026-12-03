import { jsonPrivate, requireViewer } from "@/lib/auth";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
