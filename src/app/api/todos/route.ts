import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { createRecurringTodo, todayFor } from "@/lib/recurring-todos";
import { loadHubSnapshot } from "@/lib/snapshot";
import { TODO_AREAS } from "@/lib/types";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  area: z.enum(TODO_AREAS).default("Life"),
  repeatDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).nullish(),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid task" }, 400);
  }

  const d = parsed.data;
  if (d.repeatDays) {
    await createRecurringTodo(viewer.ownerSub, {
      title: d.title,
      priority: d.priority,
      area: d.area,
      days: d.repeatDays,
      startDate: d.dueDate ?? (await todayFor(viewer.ownerSub)),
    });
    return jsonPrivate(await loadHubSnapshot(viewer));
  }

  await sql(
    `insert into todos (id, owner_sub, title, due_date, priority, area, is_sample)
     values ($1, $2, $3, $4, $5, $6, false)`,
    [crypto.randomUUID(), viewer.ownerSub, d.title, d.dueDate ?? null, d.priority, d.area],
  );

  return jsonPrivate(await loadHubSnapshot(viewer));
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  await sql("delete from todos where owner_sub = $1 and completed_at is not null", [
    viewer.ownerSub,
  ]);

  return jsonPrivate(await loadHubSnapshot(viewer));
}
