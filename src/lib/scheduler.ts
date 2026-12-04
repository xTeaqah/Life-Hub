import { applyDueBillsForEveryone } from "./recurring-bills";
import { runDueReminders } from "./reminders";

const globalForScheduler = globalThis as unknown as { __lifeHubScheduler?: boolean };

const TICK_MS = 30_000;
const BILLS_EVERY_MS = 10 * 60_000;

export function startReminderScheduler(): void {
  if (globalForScheduler.__lifeHubScheduler) return;
  if (!process.env.DATABASE_URL) return;
  if (process.env.CURSOR_APP_ID || process.env.VERCEL) return;

  globalForScheduler.__lifeHubScheduler = true;
  const remindersOn = process.env.REMINDERS_DISABLED !== "true";

  let running = false;
  let lastBills = 0;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (Date.now() - lastBills >= BILLS_EVERY_MS) {
        lastBills = Date.now();
        const taken = await applyDueBillsForEveryone().catch((error) => {
          console.error("[bills] check failed", error);
          return 0;
        });
        if (taken > 0) console.log("[bills] took", taken, "bill payment(s)");
      }
      if (remindersOn) {
        const result = await runDueReminders();
        if (result.sent > 0) console.log("[reminders] sent", JSON.stringify(result));
      }
    } catch (error) {
      console.error("[reminders] check failed", error);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), TICK_MS);
  timer.unref();
  void tick();
  console.log("[scheduler] running", remindersOn ? "reminders and bills" : "bills only");
}
