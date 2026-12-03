import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";
import { TODO_AREAS } from "@/lib/types";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

const patchSchema = z.object({
  completed: z.boolean().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  priority: z.enum(["low", "normal", "high"]).optional(),
  area: z.enum(TODO_AREAS).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid task id" }, 400);
  }

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid task update" }, 400);
  }

  const d = parsed.data;
  await sql(
    `update todos set
       title = coalesce($3, title),
       due_date = case when $4::boolean then $5::date else due_date end,
       priority = coalesce($6, priority),
       area = coalesce($7, area),
       completed_at = case
         when not $8::boolean then completed_at
         when $9::boolean then coalesce(completed_at, now())
         else null
       end
     where id = $1 and owner_sub = $2`,
    [
      id,
      viewer.ownerSub,
      d.title ?? null,
      d.dueDate !== undefined,
      d.dueDate ?? null,
      d.priority ?? null,
      d.area ?? null,
      d.completed !== undefined,
      d.completed ?? false,
    ],
  );

  return jsonPrivate(await loadHubSnapshot(viewer));
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid task id" }, 400);
  }

  await sql("delete from todos where id = $1 and owner_sub = $2", [id, viewer.ownerSub]);

  return jsonPrivate(await loadHubSnapshot(viewer));
}
