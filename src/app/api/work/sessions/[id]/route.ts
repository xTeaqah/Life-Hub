import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid session id" }, 400);
  }

  // Delete linked finance income entry as well so Finances stays in sync
  await sql(
    "delete from finance_transactions where work_session_id = $1 and owner_sub = $2",
    [id, viewer.ownerSub],
  );
  await sql("delete from work_sessions where id = $1 and owner_sub = $2", [
    id,
    viewer.ownerSub,
  ]);

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
