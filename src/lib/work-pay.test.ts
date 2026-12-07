import { describe, expect, it } from "vitest";
import {
  LONG_SHIFT_BONUS_GBP,
  LONG_SHIFT_MINUTES,
  computeSessionEarnings,
} from "./work-pay";

describe("computeSessionEarnings", () => {
  it("pays hourly only under 15 hours", () => {
    expect(computeSessionEarnings(8 * 60, 20)).toEqual({
      base: 160,
      bonus: 0,
      earnings: 160,
      longShift: false,
    });
    expect(computeSessionEarnings(LONG_SHIFT_MINUTES - 1, 10).bonus).toBe(0);
  });

  it("adds a £50 bonus at 15 hours and above", () => {
    expect(computeSessionEarnings(15 * 60, 20)).toEqual({
      base: 300,
      bonus: LONG_SHIFT_BONUS_GBP,
      earnings: 350,
      longShift: true,
    });
    expect(computeSessionEarnings(16 * 60, 25).earnings).toBe(400 + LONG_SHIFT_BONUS_GBP);
  });
});
