import { describe, expect, it } from "vitest";
import { buildWeightPlan, formatPaceAmount } from "./weight-plan";

const today = "2026-12-04";

function plan(overrides: Partial<Parameters<typeof buildWeightPlan>[0]> = {}) {
  return buildWeightPlan({
    unit: "kg",
    currentWeight: 74,
    idealWeight: 80,
    pace: "steady",
    today,
    meals: [],
    metrics: [],
    ...overrides,
  });
}

function mealsForDays(days: number, calories: number) {
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - index);
    return { logDate: date.toISOString().slice(0, 10), calories };
  });
}

describe("buildWeightPlan", () => {
  it("works out the weeks and daily surplus to gain 6kg at 0.25kg a week", () => {
    const result = plan();
    expect(result.direction).toBe("gain");
    expect(result.weeksRemaining).toBe(24);
    expect(result.surplusPerDay).toBe(275);
  });

  it("uses a deficit when the ideal weight is lower", () => {
    const result = plan({ currentWeight: 85, idealWeight: 80, pace: "faster" });
    expect(result.direction).toBe("lose");
    expect(result.weeksRemaining).toBe(10);
    expect(result.surplusPerDay).toBe(-550);
  });

  it("holds when within a few hundred grams of the ideal weight", () => {
    expect(plan({ currentWeight: 79.9 }).direction).toBe("hold");
  });

  it("needs a weigh-in before it can plan", () => {
    const result = plan({ currentWeight: null });
    expect(result.direction).toBe("unknown");
    expect(result.calorieTarget).toBeNull();
  });

  it("sets a daily target from a week of logged meals", () => {
    expect(plan({ meals: mealsForDays(3, 2500) }).calorieTarget).toBeNull();
    expect(plan({ meals: mealsForDays(7, 2500) }).calorieTarget).toBe(2775);
  });

  it("sets protein from body weight", () => {
    const result = plan();
    expect(result.proteinLow).toBe(118);
    expect(result.proteinTarget).toBe(133);
    expect(result.proteinHigh).toBe(163);
  });

  it("keeps the exact pace amount", () => {
    expect(formatPaceAmount(0.25)).toBe("0.25");
    expect(formatPaceAmount(0.5)).toBe("0.5");
  });
});
