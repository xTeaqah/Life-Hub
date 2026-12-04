import { describe, expect, it } from "vitest";
import { sectionFromUrl } from "./deep-link";
import {
  defaultReminderSettings,
  dueSlots,
  isQuietTime,
  isSnoozed,
  localTime,
  shiftNudgeStep,
} from "./reminder-schedule";

const settings = defaultReminderSettings("Europe/London");
const at = (time: string, weekday = 1) => ({
  date: "2026-12-07",
  minutes: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)),
  weekday,
});

describe("localTime", () => {
  it("reads the clock in the person's own time zone", () => {
    const moment = new Date("2026-12-04T23:30:00Z");
    expect(localTime("Europe/London", moment)).toEqual({ date: "2026-12-04", minutes: 1410, weekday: 5 });
    expect(localTime("Asia/Tokyo", moment)).toEqual({ date: "2026-12-05", minutes: 510, weekday: 6 });
  });
});

describe("dueSlots", () => {
  it("fires at the set time and for a few minutes after, but not before or long after", () => {
    expect(dueSlots(settings, at("07:59"))).toEqual([]);
    expect(dueSlots(settings, at("08:00"))).toEqual([{ kind: "tasks", slot: "tasks@08:00" }]);
    expect(dueSlots(settings, at("08:09"))).toHaveLength(1);
    expect(dueSlots(settings, at("08:10"))).toEqual([]);
  });

  it("uses the times the person chose", () => {
    const custom = { ...settings, tabletsMorningTime: "08:30", tabletsEveningTime: "21:15" };
    expect(dueSlots(custom, at("08:30"))).toEqual([{ kind: "tablets", slot: "tablets@08:30" }]);
    expect(dueSlots(custom, at("21:15"))).toEqual([{ kind: "tablets", slot: "tablets@21:15" }]);
    expect(dueSlots(custom, at("09:00"))).toEqual([]);
  });

  it("skips switched-off reminders", () => {
    const off = { ...settings, tasksEnabled: false, tabletsEnabled: false };
    expect(dueSlots(off, at("08:00"))).toEqual([]);
    expect(dueSlots(off, at("09:00"))).toEqual([]);
  });

  it("sends the money owed note only on the chosen weekday", () => {
    expect(dueSlots(settings, at("17:00", 4))).toEqual([]);
    expect(dueSlots(settings, at("17:00", 5))).toEqual([{ kind: "owed", slot: "owed@17:00" }]);
  });
});

describe("quiet hours and pausing", () => {
  it("covers a window that runs past midnight", () => {
    expect(isQuietTime(settings, 23 * 60)).toBe(true);
    expect(isQuietTime(settings, 3 * 60)).toBe(true);
    expect(isQuietTime(settings, 7 * 60)).toBe(false);
    expect(isQuietTime(settings, 12 * 60)).toBe(false);
  });

  it("can be switched off", () => {
    expect(isQuietTime({ ...settings, quietEnabled: false }, 23 * 60)).toBe(false);
  });

  it("stops while paused and resumes afterwards", () => {
    const paused = { ...settings, snoozedUntil: "2026-12-05T12:00:00.000Z" };
    expect(isSnoozed(paused, new Date("2026-12-05T11:59:00Z"))).toBe(true);
    expect(isSnoozed(paused, new Date("2026-12-05T12:01:00Z"))).toBe(false);
    expect(isSnoozed(settings, new Date())).toBe(false);
  });
});

describe("shiftNudgeStep", () => {
  it("nudges once, then once more two hours later", () => {
    expect(shiftNudgeStep(9 * 60 + 59, 10)).toBeNull();
    expect(shiftNudgeStep(10 * 60, 10)).toBe(1);
    expect(shiftNudgeStep(11 * 60 + 59, 10)).toBe(1);
    expect(shiftNudgeStep(12 * 60, 10)).toBe(2);
    expect(shiftNudgeStep(30 * 60, 10)).toBe(2);
  });
});

describe("sectionFromUrl", () => {
  it("reads the section a notification points at", () => {
    expect(sectionFromUrl("/?tab=work")).toBe("work");
    expect(sectionFromUrl("https://app.example.com/?tab=todos")).toBe("todos");
  });

  it("ignores anything else", () => {
    expect(sectionFromUrl("/")).toBeNull();
    expect(sectionFromUrl("/?tab=admin")).toBeNull();
  });
});
