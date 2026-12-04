import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "./db";
import type { PushPayload } from "./push";
import { runDueReminders } from "./reminders";
import { createCustomReminder, deleteCustomReminder, listCustomReminders } from "./custom-reminders";
import { saveReminderSettings } from "./reminder-settings";

const sent: { ownerSub: string; payload: PushPayload }[] = [];

vi.mock("./push", () => ({
  sendPushToOwner: vi.fn(async (ownerSub: string, payload: PushPayload) => {
    sent.push({ ownerSub, payload });
    return { sent: 1, removed: 0, failed: 0 };
  }),
}));

const MONDAY = "2026-12-07";
const FRIDAY = "2026-12-04";

async function newUser() {
  const sub = `test-${crypto.randomUUID()}`;
  await sql("insert into user_settings (owner_sub) values ($1)", [sub]);
  await sql(
    "insert into push_subscriptions (id, owner_sub, endpoint, p256dh, auth) values ($1, $2, $3, 'k', 'a')",
    [crypto.randomUUID(), sub, `https://fcm.googleapis.com/${crypto.randomUUID()}`],
  );
  return sub;
}

const at = (date: string, time: string) => new Date(`${date}T${time}:00Z`);
const sentTo = (sub: string) => sent.filter((s) => s.ownerSub === sub).map((s) => s.payload);

beforeEach(() => {
  sent.length = 0;
});

describe("money owed reminder", () => {
  it("says how much is owed on the chosen day, once", async () => {
    const sub = await newUser();
    await sql(
      `insert into work_sessions (id, owner_sub, clock_in, clock_out, duration_minutes, earnings)
       values ($1, $2, '2026-12-03T09:00:00Z', '2026-12-03T13:00:00Z', 240, 100)`,
      [crypto.randomUUID(), sub],
    );
    await sql(
      `insert into finance_transactions (id, owner_sub, type, source, category, amount, tx_date)
       values ($1, $2, 'expense', 'work_expense', 'Tools', 20, '2026-12-03')`,
      [crypto.randomUUID(), sub],
    );

    await runDueReminders(at(FRIDAY, "17:00"));
    await runDueReminders(at(FRIDAY, "17:03"));

    const [reminder, ...rest] = sentTo(sub);
    expect(rest).toEqual([]);
    expect(reminder.title).toBe("£120.00 waiting to be paid");
    expect(reminder.body).toBe("1 shift (£100.00), £20.00 expenses.");
    expect(reminder.url).toBe("/?tab=work");
  });

  it("stays quiet when nothing is owed or it is not the chosen day", async () => {
    const owedNothing = await newUser();
    await runDueReminders(at(FRIDAY, "17:00"));
    expect(sentTo(owedNothing)).toEqual([]);

    const wrongDay = await newUser();
    await sql(
      `insert into work_sessions (id, owner_sub, clock_in, clock_out, duration_minutes, earnings)
       values ($1, $2, '2026-12-03T09:00:00Z', '2026-12-03T13:00:00Z', 240, 100)`,
      [crypto.randomUUID(), wrongDay],
    );
    await runDueReminders(at(MONDAY, "17:00"));
    expect(sentTo(wrongDay)).toEqual([]);
  });
});

describe("tasks and tablets", () => {
  it("lists tasks that are due and opens the tasks page", async () => {
    const sub = await newUser();
    await sql(
      `insert into todos (id, owner_sub, title, due_date) values ($1, $2, 'Call the bank', '2026-12-07')`,
      [crypto.randomUUID(), sub],
    );
    await runDueReminders(at(MONDAY, "08:00"));
    expect(sentTo(sub)).toMatchObject([{ title: "1 task due today", body: "Call the bank", url: "/?tab=todos" }]);
  });

  it("only mentions tablets that have not been taken", async () => {
    const sub = await newUser();
    const taken = crypto.randomUUID();
    const waiting = crypto.randomUUID();
    await sql(
      `insert into supplements (id, owner_sub, name) values ($1, $3, 'Creatine'), ($2, $3, 'Vitamin D')`,
      [taken, waiting, sub],
    );
    await sql(
      `insert into supplement_logs (id, owner_sub, supplement_id, log_date, taken)
       values ($1, $2, $3, $4::date, true)`,
      [crypto.randomUUID(), sub, taken, MONDAY],
    );
    await runDueReminders(at(MONDAY, "09:00"));
    expect(sentTo(sub)).toMatchObject([{ title: "1 tablet still to take", body: "Vitamin D", url: "/?tab=health" }]);
  });

  it("sends nothing once every tablet is taken", async () => {
    const sub = await newUser();
    const id = crypto.randomUUID();
    await sql(`insert into supplements (id, owner_sub, name) values ($1, $2, 'Creatine')`, [id, sub]);
    await sql(
      `insert into supplement_logs (id, owner_sub, supplement_id, log_date, taken)
       values ($1, $2, $3, $4::date, true)`,
      [crypto.randomUUID(), sub, id, MONDAY],
    );
    await runDueReminders(at(MONDAY, "09:00"));
    expect(sentTo(sub)).toEqual([]);
  });
});

describe("the person's own settings", () => {
  async function userWithDueTask() {
    const sub = await newUser();
    await sql(
      `insert into todos (id, owner_sub, title, due_date) values ($1, $2, 'Pay rent', '2026-12-07')`,
      [crypto.randomUUID(), sub],
    );
    return sub;
  }

  it("uses their reminder time and time zone", async () => {
    const sub = await userWithDueTask();
    await saveReminderSettings(sub, { tasksTime: "10:30", timeZone: "Europe/Paris" });
    await runDueReminders(at(MONDAY, "08:30"));
    expect(sentTo(sub)).toHaveLength(0);
    await runDueReminders(at(MONDAY, "09:30"));
    expect(sentTo(sub)).toHaveLength(1);
  });

  it("holds back reminders during quiet hours", async () => {
    const sub = await userWithDueTask();
    await saveReminderSettings(sub, { tasksTime: "23:00" });
    await runDueReminders(at(MONDAY, "23:00"));
    expect(sentTo(sub)).toEqual([]);
  });

  it("holds back everything while paused", async () => {
    const sub = await userWithDueTask();
    await saveReminderSettings(sub, { snoozedUntil: "2026-12-08T00:00:00.000Z" });
    await runDueReminders(at(MONDAY, "08:00"));
    expect(sentTo(sub)).toEqual([]);
  });

  it("respects a switched-off reminder", async () => {
    const sub = await userWithDueTask();
    await saveReminderSettings(sub, { tasksEnabled: false });
    await runDueReminders(at(MONDAY, "08:00"));
    expect(sentTo(sub)).toEqual([]);
  });
});

describe("forgotten clock-out", () => {
  it("nudges once, then once more two hours later, and no more", async () => {
    const sub = await newUser();
    await sql(
      `insert into work_sessions (id, owner_sub, clock_in) values ($1, $2, '2026-12-07T06:00:00Z')`,
      [crypto.randomUUID(), sub],
    );

    await runDueReminders(at(MONDAY, "15:59"));
    expect(sentTo(sub)).toHaveLength(0);

    await runDueReminders(at(MONDAY, "16:00"));
    await runDueReminders(at(MONDAY, "16:30"));
    await runDueReminders(at(MONDAY, "17:30"));
    expect(sentTo(sub)).toHaveLength(1);
    expect(sentTo(sub)[0]).toMatchObject({ title: "Still clocked in", url: "/?tab=work" });

    await runDueReminders(at(MONDAY, "18:00"));
    await runDueReminders(at(MONDAY, "19:00"));
    await runDueReminders(at(MONDAY, "20:00"));
    expect(sentTo(sub)).toHaveLength(2);
  });
});

describe("custom weekly reminders", () => {
  it("sends on the chosen days with the note, once, and links home", async () => {
    const sub = await newUser();
    await createCustomReminder(sub, {
      title: "Gym bag",
      note: "Pack trainers and a towel",
      time: "17:30",
      days: [1, 3],
      enabled: true,
    });

    await runDueReminders(at("2026-12-08", "17:30"));
    expect(sentTo(sub)).toEqual([]);

    await runDueReminders(at(MONDAY, "17:30"));
    await runDueReminders(at(MONDAY, "17:35"));
    expect(sentTo(sub)).toMatchObject([
      { title: "Gym bag", body: "Pack trainers and a towel", url: "/" },
    ]);
  });

  it("still goes out in quiet hours but not while paused or switched off", async () => {
    const sub = await newUser();
    const reminder = await createCustomReminder(sub, {
      title: "Early run",
      note: "",
      time: "06:30",
      days: [1],
      enabled: true,
    });

    await runDueReminders(at(MONDAY, "06:30"));
    expect(sentTo(sub)).toHaveLength(1);

    const tuesdayish = await newUser();
    await createCustomReminder(tuesdayish, { title: "Paused", note: "", time: "12:00", days: [1], enabled: true });
    await saveReminderSettings(tuesdayish, { snoozedUntil: "2026-12-08T00:00:00.000Z" });
    await runDueReminders(at(MONDAY, "12:00"));
    expect(sentTo(tuesdayish)).toEqual([]);

    const off = await newUser();
    await createCustomReminder(off, { title: "Off", note: "", time: "12:00", days: [1], enabled: false });
    await runDueReminders(at(MONDAY, "12:00"));
    expect(sentTo(off)).toEqual([]);

    await deleteCustomReminder(sub, reminder.id);
    expect(await listCustomReminders(sub)).toEqual([]);
  });
});

describe("weekly highlight", () => {
  const SUNDAY = "2026-12-06";
  const NEXT_SUNDAY = "2026-12-13";

  async function userWhoSaved() {
    const sub = await newUser();
    await sql(
      `insert into finance_transactions (id, owner_sub, type, source, category, amount, tx_date)
       values ($1, $2, 'income', 'personal', 'Salary', 1000, '2026-12-02'),
              ($3, $2, 'expense', 'personal', 'Food', 400, '2026-12-03')`,
      [crypto.randomUUID(), sub, crypto.randomUUID()],
    );
    return sub;
  }

  it("pushes the best highlight on the chosen day and links to its page", async () => {
    const sub = await userWhoSaved();
    await runDueReminders(at(SUNDAY, "18:00"));
    await runDueReminders(at(SUNDAY, "18:04"));
    expect(sentTo(sub)).toMatchObject([{ title: "You've saved £600.00 this month", url: "/?tab=finances" }]);
  });

  it("does not repeat a highlight it has already sent", async () => {
    const sub = await userWhoSaved();
    await runDueReminders(at(SUNDAY, "18:00"));
    await runDueReminders(at(NEXT_SUNDAY, "18:00"));
    expect(sentTo(sub)).toHaveLength(1);
  });

  it("stays quiet on other days, with nothing to say, or when switched off", async () => {
    const saver = await userWhoSaved();
    await runDueReminders(at(MONDAY, "18:00"));
    expect(sentTo(saver)).toEqual([]);

    const blank = await newUser();
    await runDueReminders(at(SUNDAY, "18:00"));
    expect(sentTo(blank)).toEqual([]);

    const off = await userWhoSaved();
    await saveReminderSettings(off, { insightsEnabled: false });
    await runDueReminders(at(NEXT_SUNDAY, "18:00"));
    expect(sentTo(off)).toEqual([]);
  });
});

describe("streak reminder", () => {
  async function userWithStreak(days: string[]) {
    const sub = await newUser();
    for (const day of days) {
      await sql(
        `insert into todos (id, owner_sub, title, completed_at) values ($1, $2, 'Done', $3::timestamptz)`,
        [crypto.randomUUID(), sub, `${day}T12:00:00Z`],
      );
    }
    return sub;
  }

  it("warns in the evening when a streak is about to end", async () => {
    const sub = await userWithStreak(["2026-12-05", "2026-12-06"]);
    await runDueReminders(at(MONDAY, "19:00"));
    expect(sentTo(sub)).toMatchObject([
      { title: "Keep your 2-day streak alive", url: "/?tab=todos" },
    ]);
  });

  it("says nothing when today is done, the streak is short, or it is switched off", async () => {
    const done = await userWithStreak(["2026-12-06", "2026-12-07"]);
    const short = await userWithStreak(["2026-12-06"]);
    const off = await userWithStreak(["2026-12-05", "2026-12-06"]);
    await saveReminderSettings(off, { streakEnabled: false });
    await runDueReminders(at(MONDAY, "19:00"));
    expect(sentTo(done)).toEqual([]);
    expect(sentTo(short)).toEqual([]);
    expect(sentTo(off)).toEqual([]);
  });

  it("counts a clock-in as activity", async () => {
    const sub = await newUser();
    for (const day of ["2026-12-06", "2026-12-07"]) {
      await sql(
        `insert into work_sessions (id, owner_sub, clock_in, clock_out, duration_minutes, earnings)
         values ($1, $2, $3::timestamptz, $3::timestamptz + interval '4 hours', 240, 50)`,
        [crypto.randomUUID(), sub, `${day}T08:00:00Z`],
      );
    }
    await runDueReminders(at(MONDAY, "19:00"));
    expect(sentTo(sub)).toEqual([]);
  });
});
