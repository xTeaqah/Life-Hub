import { type ReminderKind, runReminders } from "./reminders";

interface Slot {
  kind: ReminderKind;
  hour: number;
  minute: number;
}

const SLOTS: Slot[] = [
  { kind: "tasks", hour: 8, minute: 0 },
  { kind: "tablets", hour: 9, minute: 0 },
  { kind: "tablets", hour: 20, minute: 0 },
  ...Array.from({ length: 16 }, (_, i) => ({ kind: "shift" as const, hour: 8 + i, minute: 30 })),
];

const globalForScheduler = globalThis as unknown as { __lifeHubScheduler?: boolean };

function localParts(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
    minute: Number(get("minute")),
  };
}

export function startReminderScheduler(): void {
  if (globalForScheduler.__lifeHubScheduler) return;
  if (process.env.REMINDERS_DISABLED === "true") return;
  if (!process.env.DATABASE_URL) return;
  if (process.env.CURSOR_APP_ID || process.env.VERCEL) return;

  globalForScheduler.__lifeHubScheduler = true;
  const timeZone = process.env.REMINDER_TIMEZONE?.trim() || "Europe/London";
  try {
    localParts(timeZone);
  } catch {
    console.error(`[reminders] invalid REMINDER_TIMEZONE "${timeZone}", scheduler not started`);
    return;
  }

  const fired = new Set<string>();

  const tick = async () => {
    const now = localParts(timeZone);
    for (const slot of SLOTS) {
      if (slot.hour !== now.hour || slot.minute !== now.minute) continue;
      const key = `${now.date}|${slot.kind}|${slot.hour}:${slot.minute}`;
      if (fired.has(key)) continue;
      fired.add(key);
      try {
        const result = await runReminders(slot.kind, now.date);
        console.log(`[reminders] ${slot.kind}`, JSON.stringify(result));
      } catch (error) {
        console.error(`[reminders] ${slot.kind} failed`, error);
      }
    }
    if (fired.size > 200) fired.clear();
  };

  const timer = setInterval(() => void tick(), 30_000);
  timer.unref();
  console.log(`[reminders] built-in scheduler running (${timeZone})`);
}
