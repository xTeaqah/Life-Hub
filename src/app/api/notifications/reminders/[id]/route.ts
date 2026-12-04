import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import {
  deleteCustomReminder,
  listCustomReminders,
  updateCustomReminder,
} from "@/lib/custom-reminders";
import { isValidTime } from "@/lib/reminder-schedule";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(80),
    note: z.string().trim().max(200),
    time: z.string().refine(isValidTime, "Use a time like 08:30"),
    days: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
    enabled: z.boolean(),
  })
  .partial()
  .strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonPrivate({ error: "Invalid reminder id" }, 400);

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid reminder" }, 400);

  const found = await updateCustomReminder(viewer.ownerSub, id, parsed.data);
  if (!found) return jsonPrivate({ error: "Reminder not found" }, 404);
  return jsonPrivate({ reminders: await listCustomReminders(viewer.ownerSub) });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonPrivate({ error: "Invalid reminder id" }, 400);

  await deleteCustomReminder(viewer.ownerSub, id);
  return jsonPrivate({ reminders: await listCustomReminders(viewer.ownerSub) });
}
