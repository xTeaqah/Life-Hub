import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ensureVapid } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const publicKey = await ensureVapid();
  const rows = await sql<{ count: string }>(
    "select count(*)::text as count from push_subscriptions where owner_sub = $1",
    [viewer.ownerSub],
  );
  return jsonPrivate({ publicKey, deviceCount: Number(rows[0]?.count ?? 0) });
}
