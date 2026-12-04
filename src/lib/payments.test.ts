import { describe, expect, it } from "vitest";
import { computeOwed, findLastPayment } from "./payments";
import type { FinanceTransaction, WorkSession } from "./types";

function shift(overrides: Partial<WorkSession>): WorkSession {
  return {
    id: "s1",
    client: "General",
    project: "",
    notes: "",
    hourlyRate: 65,
    clockIn: "2026-12-03T09:00:00.000Z",
    clockOut: "2026-12-03T13:00:00.000Z",
    durationMinutes: 240,
    earnings: 260,
    paidAt: null,
    isSample: false,
    ...overrides,
  };
}

function tx(overrides: Partial<FinanceTransaction>): FinanceTransaction {
  return {
    id: "t1",
    type: "expense",
    source: "work_expense",
    workSessionId: null,
    category: "Software & Tools",
    description: "",
    amount: 20,
    txDate: "2026-12-03",
    taxDeductible: true,
    reimbursedAt: null,
    countsTowardOwed: false,
    paidFrom: "bank",
    isSample: false,
    ...overrides,
  };
}

describe("computeOwed", () => {
  it("adds unpaid shifts, claimable expenses and extra pay", () => {
    const owed = computeOwed(
      [shift({ id: "a" }), shift({ id: "b", earnings: 100.1 })],
      [
        tx({ id: "e1", amount: 12.34 }),
        tx({ id: "i1", type: "income", source: "personal", amount: 65, countsTowardOwed: true, paidFrom: null }),
      ],
    );
    expect(owed.total).toBe(437.44);
    expect(owed.shifts).toBe(2);
    expect(owed.expenseCount).toBe(1);
    expect(owed.extraCount).toBe(1);
    expect(owed.sessionIds).toEqual(["a", "b"]);
    expect(owed.expenseIds).toEqual(["e1"]);
    expect(owed.incomeIds).toEqual(["i1"]);
  });

  it("ignores paid shifts, open shifts, reimbursed expenses and income that has landed", () => {
    const owed = computeOwed(
      [
        shift({ id: "paid", paidAt: "2026-12-04T10:00:00.000Z" }),
        shift({ id: "open", clockOut: null, earnings: 0 }),
      ],
      [
        tx({ id: "done", reimbursedAt: "2026-12-04T10:00:00.000Z" }),
        tx({ id: "landed", type: "income", source: "personal", countsTowardOwed: false }),
        tx({ id: "pay", type: "income", source: "work_session", countsTowardOwed: true }),
      ],
    );
    expect(owed.total).toBe(0);
    expect(owed.days).toEqual([]);
  });

  it("groups the amount by day, newest first", () => {
    const owed = computeOwed(
      [shift({ id: "a", clockIn: "2026-12-01T09:00:00.000Z" }), shift({ id: "b" })],
      [tx({ id: "e1", txDate: "2026-12-03" })],
    );
    expect(owed.days.map((day) => day.date)).toEqual(["2026-12-03", "2026-12-01"]);
    expect(owed.days[0].amount).toBe(280);
  });
});

describe("findLastPayment", () => {
  it("totals the most recent payment", () => {
    const paidAt = "2026-12-04T10:00:00.000Z";
    const last = findLastPayment(
      [shift({ id: "a", paidAt }), shift({ id: "old", paidAt: "2026-11-20T10:00:00.000Z", earnings: 999 })],
      [tx({ id: "e1", reimbursedAt: paidAt, amount: 20 })],
    );
    expect(last).toEqual({ paidAt, amount: 280, shifts: 1, expenseCount: 1 });
  });

  it("returns null when nothing has been paid", () => {
    expect(findLastPayment([shift({})], [tx({})])).toBeNull();
  });
});
