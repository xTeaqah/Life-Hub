import { describe, expect, it } from "vitest";
import { computeStreak } from "./streak";

describe("computeStreak", () => {
  it("counts days in a row up to today", () => {
    const streak = computeStreak(["2026-12-02", "2026-12-03", "2026-12-04"], "2026-12-04");
    expect(streak).toMatchObject({ current: 3, best: 3, doneToday: true, atRisk: false });
  });

  it("keeps the streak alive until the end of the day when today is not done yet", () => {
    const streak = computeStreak(["2026-12-02", "2026-12-03"], "2026-12-04");
    expect(streak).toMatchObject({ current: 2, doneToday: false, atRisk: true });
  });

  it("resets after a missed day but remembers the best run", () => {
    const streak = computeStreak(
      ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-12-03"],
      "2026-12-04",
    );
    expect(streak).toMatchObject({ current: 1, best: 4, atRisk: true });
    expect(computeStreak(["2026-11-01", "2026-11-02"], "2026-12-04")).toMatchObject({
      current: 0,
      best: 2,
      atRisk: false,
    });
  });

  it("crosses month and year ends", () => {
    expect(computeStreak(["2026-12-31", "2027-01-01"], "2027-01-01").current).toBe(2);
  });

  it("lists the last two weeks", () => {
    const { recent } = computeStreak(["2026-12-04"], "2026-12-04");
    expect(recent).toHaveLength(14);
    expect(recent[13]).toEqual({ date: "2026-12-04", done: true });
    expect(recent[0].date).toBe("2026-11-21");
  });

  it("is empty with no activity", () => {
    expect(computeStreak([], "2026-12-04")).toMatchObject({ current: 0, best: 0, atRisk: false });
  });
});
