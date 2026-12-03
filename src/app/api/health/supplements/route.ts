import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  action: z.literal("create"),
  name: z.string().trim().min(1).max(80),
  dosage: z.string().trim().max(50).default(""),
  timing: z.string().trim().min(1).max(40).default("Morning"),
});

const toggleSchema = z.object({
  action: z.literal("toggle_log"),
  supplementId: z.string().uuid(),
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  taken: z.boolean(),
});

const bodySchema = z.discriminatedUnion("action", [createSchema, toggleSchema]);

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid supplement payload" }, 400);
  }

  const d = parsed.data;
  if (d.action === "create") {
    await sql(
      `insert into supplements (id, owner_sub, name, dosage, timing, active, is_sample)
       values ($1, $2, $3, $4, $5, true, false)`,
      [crypto.randomUUID(), viewer.ownerSub, d.name, d.dosage, d.timing],
    );
  } else {
    // Verify supplement belongs to viewer before inserting log
    const owned = await sql<{ id: string }>(
      "select id from supplements where id = $1 and owner_sub = $2",
      [d.supplementId, viewer.ownerSub],
    );
    if (owned.length === 0) {
      return jsonPrivate({ error: "Supplement not found" }, 404);
    }

    if (d.taken) {
      await sql(
        `insert into supplement_logs (id, owner_sub, supplement_id, log_date, taken, is_sample)
         values ($1, $2, $3, $4, true, false)
         on conflict (owner_sub, supplement_id, log_date)
         do update set taken = true, is_sample = false`,
        [crypto.randomUUID(), viewer.ownerSub, d.supplementId, d.logDate],
      );
    } else {
      await sql(
        `delete from supplement_logs
         where owner_sub = $1 and supplement_id = $2 and log_date = $3`,
        [viewer.ownerSub, d.supplementId, d.logDate],
      );
    }
  }

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
