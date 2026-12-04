import { runDueReminders } from "./reminders";

const globalForScheduler = globalThis as unknown as { __lifeHubScheduler?: boolean };

const TICK_MS = 30_000;

export function startReminderScheduler(): void {
  if (globalForScheduler.__lifeHubScheduler) return;
  if (process.env.REMINDERS_DISABLED === "true") return;
  if (!process.env.DATABASE_URL) return;
  if (process.env.CURSOR_APP_ID || process.env.VERCEL) return;

  globalForScheduler.__lifeHubScheduler = true;

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const result = await runDueReminders();
      if (result.sent > 0) console.log("[reminders] sent", JSON.stringify(result));
    } catch (error) {
      console.error("[reminders] check failed", error);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), TICK_MS);
  timer.unref();
  console.log("[reminders] built-in scheduler running");
}
