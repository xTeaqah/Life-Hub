import { describe, expect, it } from "vitest";
import { buildInsights, type InsightData, pickInsightToPush } from "./insights";
import { computeStreak } from "./streak";

const TODAY = "2026-12-09"; // Wednesday

function data(overrides: Partial<InsightData> = {}): InsightData {
  return {
    today: TODAY,
    currency: "GBP",
    weightUnit: "kg",
    months: [],
    spendToDate: { current: 0, previous: 0 },
    categories: [],
    budgets: [],
    workDays: [],
    tasks: { doneThisWeek: 0, doneLastWeek: 0, overdue: 0, open: 3 },
    gym: { thisWeek: 0, goal: 4, thisMonth: 0, lastMonth: 0 },
    weight: null,
    bills: [],
    streak: computeStreak([], TODAY),
    ...overrides,
  };
}

const titles = (d: InsightData) => buildInsights(d).map((i) => i.title);

describe("money highlights", () => {
  it("says how much you saved this month and compares with last month", () => {
    const [insight] = buildInsights(
      data({
        months: [
          { month: "2026-12", income: 2000, expenses: 1200, minutes: 0, earnings: 0 },
          { month: "2026-11", income: 2500, expenses: 2000, minutes: 0, earnings: 0 },
        ],
      }),
    );
    expect(insight).toMatchObject({
      id: "saved-month:2026-12",
      title: "You've saved £800.00 this month",
      detail: "Last month you saved £500.00 in total.",
      tone: "positive",
      notify: true,
    });
  });

  it("warns without pushing when spending is ahead of income", () => {
    const [insight] = buildInsights(
      data({ months: [{ month: "2026-12", income: 100, expenses: 350, minutes: 0, earnings: 0 }] }),
    );
    expect(insight).toMatchObject({ tone: "warning", notify: false });
    expect(insight.title).toContain("£250");
  });

  it("spots the best savings month once there is history", () => {
    const months = [
      { month: "2026-12", income: 3000, expenses: 1000, minutes: 0, earnings: 0 },
      { month: "2026-11", income: 2000, expenses: 1500, minutes: 0, earnings: 0 },
      { month: "2026-10", income: 2200, expenses: 1000, minutes: 0, earnings: 0 },
    ];
    const best = buildInsights(data({ months })).find((i) => i.id.startsWith("best-savings"));
    expect(best?.detail).toBe("£2,000 saved so far, ahead of October (£1,200).");
    expect(buildInsights(data({ months: months.slice(0, 2) })).some((i) => i.id.startsWith("best-savings"))).toBe(
      false,
    );
  });

  it("compares spending with the same point last month", () => {
    const down = buildInsights(data({ spendToDate: { current: 200, previous: 400 } }));
    expect(down[0].title).toBe("Spending is down 50% on last month");
    const up = buildInsights(data({ spendToDate: { current: 500, previous: 400 } }));
    expect(up[0]).toMatchObject({ title: "Spending is up 25% on last month", notify: false });
    expect(titles(data({ spendToDate: { current: 20, previous: 30 } }))).toEqual([]);
  });

  it("flags the tightest budget and the biggest spend", () => {
    const result = buildInsights(
      data({
        categories: [
          { category: "Groceries", amount: 300 },
          { category: "Transport", amount: 100 },
        ],
        budgets: [
          { category: "Groceries", limit: 330, spent: 300 },
          { category: "Transport", limit: 400, spent: 100 },
        ],
      }),
    );
    expect(result.find((i) => i.id.startsWith("budget:"))).toMatchObject({
      title: "Groceries budget is at 91%",
      detail: "£30.00 left for the rest of the month.",
    });
    expect(result.find((i) => i.id.startsWith("top-category"))?.detail).toBe(
      "£300.00, 75% of what you've spent this month.",
    );
  });

  it("lists bills coming out this week", () => {
    const result = buildInsights(
      data({
        bills: [
          { name: "Rent", amount: 700, date: "2026-12-10" },
          { name: "Phone", amount: 25, date: "2026-12-11" },
        ],
      }),
    );
    expect(result[0]).toMatchObject({ title: "£725.00 in bills coming out this week", detail: "Rent, Phone." });
  });
});

describe("work highlights", () => {
  it("celebrates the month you worked the most", () => {
    const result = buildInsights(
      data({
        months: [
          { month: "2026-12", income: 0, expenses: 0, minutes: 150 * 60, earnings: 2400 },
          { month: "2026-11", income: 0, expenses: 0, minutes: 120 * 60, earnings: 1900 },
          { month: "2026-10", income: 0, expenses: 0, minutes: 90 * 60, earnings: 2600 },
        ],
      }),
    );
    expect(result.find((i) => i.id === "most-hours:2026-12")).toMatchObject({
      title: "This month you've worked more than any other month",
      detail: "150 hours so far, 30 hours more than November.",
      notify: true,
    });
    expect(result.some((i) => i.id.startsWith("best-earnings"))).toBe(false);
    expect(result.some((i) => i.id.startsWith("hours-month"))).toBe(false);
  });

  it("notes the best-earning month", () => {
    const result = buildInsights(
      data({
        months: [
          { month: "2026-12", income: 0, expenses: 0, minutes: 60, earnings: 3000 },
          { month: "2026-11", income: 0, expenses: 0, minutes: 6000, earnings: 2500 },
        ],
      }),
    );
    expect(result.find((i) => i.id.startsWith("best-earnings"))?.detail).toBe(
      "£3,000 from shifts, ahead of November (£2,500).",
    );
  });

  it("compares with last week and names the biggest work day", () => {
    const workDays = [
      { date: "2026-12-07", minutes: 480 },
      { date: "2026-12-08", minutes: 240 },
      { date: "2026-11-30", minutes: 120 },
      { date: "2026-11-23", minutes: 120 },
      { date: "2026-11-16", minutes: 600 },
      { date: "2026-11-09", minutes: 540 },
      { date: "2026-11-02", minutes: 480 },
    ];
    const result = buildInsights(data({ workDays }));
    expect(result.find((i) => i.id.startsWith("week-more"))?.title).toBe("10 hours more work than last week");
    expect(result.find((i) => i.id.startsWith("best-weekday"))).toMatchObject({
      title: "Monday is your biggest work day",
    });
  });
});

describe("tasks, gym, health and streak", () => {
  it("counts tasks cleared and overdue ones", () => {
    const result = buildInsights(
      data({ tasks: { doneThisWeek: 5, doneLastWeek: 2, overdue: 2, open: 4 } }),
    );
    expect(result.find((i) => i.id.startsWith("tasks-week"))).toMatchObject({
      title: "You've cleared 5 tasks this week",
      detail: "That's already 3 more than all of last week.",
    });
    expect(result.find((i) => i.id.startsWith("tasks-overdue"))?.title).toBe("2 tasks overdue");
    expect(titles(data({ tasks: { doneThisWeek: 1, doneLastWeek: 0, overdue: 0, open: 0 } }))).toContain(
      "Your task list is clear",
    );
  });

  it("reports the gym goal and month", () => {
    const hit = buildInsights(data({ gym: { thisWeek: 4, goal: 4, thisMonth: 9, lastMonth: 8 } }));
    expect(hit.map((i) => i.title)).toEqual(
      expect.arrayContaining(["Weekly gym goal hit", "More workouts than all of last month"]),
    );
    const partway = buildInsights(data({ gym: { thisWeek: 1, goal: 4, thisMonth: 1, lastMonth: 8 } }));
    expect(partway[0]).toMatchObject({ title: "1 of 4 workouts this week", detail: "3 more sessions to hit your goal." });
  });

  it("describes weight change", () => {
    const [insight] = buildInsights(data({ weight: { change: -1.24, days: 21 } }));
    expect(insight.title).toBe("Weight is down 1.2 kg");
    expect(buildInsights(data({ weight: { change: 0.1, days: 21 } }))).toEqual([]);
  });

  it("celebrates a record streak", () => {
    const streak = computeStreak(["2026-12-07", "2026-12-08", "2026-12-09"], TODAY);
    const [insight] = buildInsights(data({ streak }));
    expect(insight).toMatchObject({ title: "Your longest streak yet: 3 days", notify: true });
  });
});

describe("pickInsightToPush", () => {
  it("skips what was already sent and anything not worth a push", () => {
    const all = buildInsights(
      data({
        months: [{ month: "2026-12", income: 2000, expenses: 1200, minutes: 0, earnings: 0 }],
        tasks: { doneThisWeek: 3, doneLastWeek: 0, overdue: 1, open: 2 },
      }),
    );
    expect(pickInsightToPush(all, new Set())?.id).toBe("saved-month:2026-12");
    expect(pickInsightToPush(all, new Set(["saved-month:2026-12"]))?.id).toBe("tasks-week:2026-12-07");
    expect(pickInsightToPush(all, new Set(["saved-month:2026-12", "tasks-week:2026-12-07"]))).toBeNull();
  });
});
