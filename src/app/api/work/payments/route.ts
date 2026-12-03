import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("mark_paid"),
    sessionIds: z.array(z.string().uuid()).min(1).max(500),
  }),
  z.object({ action: z.literal("undo_last") }),
]);

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid payment request" }, 400);
  }

  const data = parsed.data;

  if (data.action === "mark_paid") {
    await sql(
      `update work_sessions set paid_at = $3::timestamptz
       where owner_sub = $1
         and id = any($2::uuid[])
         and clock_out is not null
         and paid_at is null`,
      [viewer.ownerSub, data.sessionIds, new Date().toISOString()],
    );
  } else {
    await sql(
      `update work_sessions set paid_at = null
       where owner_sub = $1
         and paid_at = (select max(paid_at) from work_sessions where owner_sub = $1)`,
      [viewer.ownerSub],
    );
  }

  return jsonPrivate(await loadHubSnapshot(viewer));
}
