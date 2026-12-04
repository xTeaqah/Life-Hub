import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { createCustomReminder, listCustomReminders } from "@/lib/custom-reminders";
import { isValidTime } from "@/lib/reminder-schedule";

export const dynamic = "force-dynamic";

const daysSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .transform((days) => [...new Set(days)].sort((a, b) => a - b));

const createSchema = z.object({
  title: z.string().trim().min(1).max(80),
  note: z.string().trim().max(200).default(""),
  time: z.string().refine(isValidTime, "Use a time like 08:30"),
  days: daysSchema,
  enabled: z.boolean().default(true),
});

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return jsonPrivate({ reminders: await listCustomReminders(viewer.ownerSub) });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonPrivate({ error: "Invalid reminder" }, 400);

  await createCustomReminder(viewer.ownerSub, parsed.data);
  return jsonPrivate({ reminders: await listCustomReminders(viewer.ownerSub) }, 201);
}
