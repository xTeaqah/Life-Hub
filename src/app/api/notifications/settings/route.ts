import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { isSnoozed, isValidTime, isValidTimeZone } from "@/lib/reminder-schedule";
import {
  loadReminderSettings,
  recentReminders,
  saveReminderSettings,
} from "@/lib/reminder-settings";

export const dynamic = "force-dynamic";

const time = z.string().refine(isValidTime, "Use a time like 08:30");

const patchSchema = z
  .object({
    timeZone: z.string().max(60).refine(isValidTimeZone, "Unknown time zone"),
    tasksEnabled: z.boolean(),
    tasksTime: time,
    tabletsEnabled: z.boolean(),
    tabletsMorningTime: time,
    tabletsEveningTime: time,
    shiftEnabled: z.boolean(),
    shiftAfterHours: z.number().int().min(2).max(20),
    owedEnabled: z.boolean(),
    owedWeekday: z.number().int().min(0).max(6),
    owedTime: time,
    insightsEnabled: z.boolean(),
    insightsWeekday: z.number().int().min(0).max(6),
    insightsTime: time,
    streakEnabled: z.boolean(),
    streakTime: time,
    quietEnabled: z.boolean(),
    quietStart: time,
    quietEnd: time,
    snooze: z.enum(["day", "off"]),
  })
  .partial()
  .strict();

async function currentState(ownerSub: string) {
  const [settings, recent] = await Promise.all([
    loadReminderSettings(ownerSub),
    recentReminders(ownerSub),
  ]);
  return { settings, recent, snoozed: isSnoozed(settings, new Date()) };
}

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return jsonPrivate(await currentState(viewer.ownerSub));
}

export async function PATCH(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid reminder settings" }, 400);
  }

  const { snooze, ...rest } = parsed.data;
  const patch: Parameters<typeof saveReminderSettings>[1] = { ...rest };
  if (snooze === "day") {
    patch.snoozedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  } else if (snooze === "off") {
    patch.snoozedUntil = null;
  }
  await saveReminderSettings(viewer.ownerSub, patch);
  return jsonPrivate(await currentState(viewer.ownerSub));
}
