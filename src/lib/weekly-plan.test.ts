import { describe, expect, it } from "vitest";
import { defaultReminderSettings } from "./reminder-schedule";
import { buildWeekPlan, type CustomReminder, isCustomDue } from "./weekly-plan";

const gym: CustomReminder = {
  id: "g1",
  title: "Gym bag",
  note: "",
  time: "17:30",
  days: [1, 3],
  enabled: true,
};

describe("isCustomDue", () => {
  it("fires on its days within the window only", () => {
    expect(isCustomDue(gym, { date: "2026-12-07", weekday: 1, minutes: 17 * 60 + 30 })).toBe(true);
    expect(isCustomDue(gym, { date: "2026-12-07", weekday: 1, minutes: 17 * 60 + 41 })).toBe(false);
    expect(isCustomDue(gym, { date: "2026-12-08", weekday: 2, minutes: 17 * 60 + 30 })).toBe(false);
    expect(isCustomDue({ ...gym, enabled: false }, { date: "2026-12-07", weekday: 1, minutes: 1050 })).toBe(
      false,
    );
  });
});

describe("buildWeekPlan", () => {
  const plan = buildWeekPlan(defaultReminderSettings(), [gym]);

  it("runs Monday to Sunday", () => {
    expect(plan.map((d) => d.label)).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
  });

  it("puts custom reminders on their days in time order alongside built-ins", () => {
    const monday = plan[0].entries.map((e) => `${e.time} ${e.title}`);
    expect(monday).toEqual([
      "08:00 Tasks due",
      "09:00 Tablets check",
      "17:30 Gym bag",
      "19:00 Streak check",
      "20:00 Tablets check",
    ]);
    expect(plan[1].entries.some((e) => e.title === "Gym bag")).toBe(false);
  });

  it("shows the weekly highlight on its day only", () => {
    const days = plan.filter((d) => d.entries.some((e) => e.title === "Highlight of your week"));
    expect(days.map((d) => d.label)).toEqual(["Sunday"]);
  });

  it("shows the weekly money owed note only on its day", () => {
    const withOwed = plan.filter((d) => d.entries.some((e) => e.title === "Money owed"));
    expect(withOwed.map((d) => d.label)).toEqual(["Friday"]);
  });
});
