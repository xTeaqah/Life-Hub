import { describe, expect, it } from "vitest";
import { billDueDates, dueDateIn, nextBillDate } from "./bill-schedule";

describe("bill dates", () => {
  it("uses the last day of short months for a bill on the 31st", () => {
    expect(dueDateIn(2026, 2, 31)).toBe("2026-02-28");
    expect(dueDateIn(2028, 2, 31)).toBe("2028-02-29");
    expect(dueDateIn(2026, 4, 31)).toBe("2026-04-30");
  });

  it("lists each date after the last one taken, up to today", () => {
    expect(billDueDates(1, "2026-09-15", "2026-12-04")).toEqual([
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
    expect(billDueDates(1, "2026-12-01", "2026-12-31")).toEqual([]);
    expect(billDueDates(15, "2026-12-04", "2026-12-14")).toEqual([]);
    expect(billDueDates(15, "2026-12-04", "2026-12-15")).toEqual(["2026-12-15"]);
  });

  it("rolls over the new year", () => {
    expect(billDueDates(1, "2026-12-20", "2027-02-02")).toEqual(["2027-01-01", "2027-02-01"]);
  });

  it("finds the next date", () => {
    expect(nextBillDate(1, "2026-12-04")).toBe("2027-01-01");
    expect(nextBillDate(15, "2026-12-04")).toBe("2026-12-15");
    expect(nextBillDate(31, "2026-01-31")).toBe("2026-02-28");
    expect(nextBillDate(1, "2026-12-01")).toBe("2027-01-01");
  });
});
