import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { setRecurringTodoEnabled, stopRecurringTodo, todayFor } from "@/lib/recurring-todos";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();
const patchSchema = z.object({ enabled: z.boolean() });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid repeating task id" }, 400);
  }
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid repeating task update" }, 400);
  }

  await setRecurringTodoEnabled(
    viewer.ownerSub,
    id,
    parsed.data.enabled,
    await todayFor(viewer.ownerSub),
  );
  return jsonPrivate(await loadHubSnapshot(viewer));
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return jsonPrivate({ error: "Invalid repeating task id" }, 400);
  }

  await stopRecurringTodo(viewer.ownerSub, id, await todayFor(viewer.ownerSub));
  return jsonPrivate(await loadHubSnapshot(viewer));
}
