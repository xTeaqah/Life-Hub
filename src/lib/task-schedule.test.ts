import { describe, expect, it } from "vitest";
import { describeRepeat, normalizeDays, occurrenceDates, weekDates, weekdayOf } from "./task-schedule";

describe("task schedule", () => {
  it("finds the weekday of a date", () => {
    expect(weekdayOf("2026-12-06")).toBe(0);
    expect(weekdayOf("2026-12-07")).toBe(1);
  });

  it("cleans a day list", () => {
    expect(normalizeDays([3, 1, 3, 9, -1, 1.5])).toEqual([1, 3]);
  });

  it("lists every matching date in a range, inclusive", () => {
    expect(occurrenceDates([0], "2026-12-06", "2026-12-27")).toEqual([
      "2026-12-06",
      "2026-12-13",
      "2026-12-20",
      "2026-12-27",
    ]);
    expect(occurrenceDates([1, 3], "2026-12-07", "2026-12-13")).toEqual(["2026-12-07", "2026-12-09"]);
    expect(occurrenceDates([0, 1, 2, 3, 4, 5, 6], "2026-12-30", "2027-01-02")).toHaveLength(4);
    expect(occurrenceDates([2], "2026-12-10", "2026-12-08")).toEqual([]);
  });

  it("describes a repeat in plain words", () => {
    expect(describeRepeat([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
    expect(describeRepeat([1, 2, 3, 4, 5])).toBe("Weekdays");
    expect(describeRepeat([6, 0])).toBe("Weekends");
    expect(describeRepeat([0])).toBe("Every Sunday");
    expect(describeRepeat([5, 1, 3])).toBe("Mon, Wed, Fri");
    expect(describeRepeat([0, 2])).toBe("Tue, Sun");
  });

  it("builds a Monday to Sunday week", () => {
    expect(weekDates("2026-12-07")).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });
});
