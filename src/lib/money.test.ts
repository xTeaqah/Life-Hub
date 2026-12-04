import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "./db";
import {
  deleteTransaction,
  logTransaction,
  markPaid,
  MoneyError,
  moveTransactionAccount,
  setBalances,
  setIncomeOwed,
  transferBetweenAccounts,
  undoLastPayment,
  type NewTransaction,
} from "./money";

async function newUser(bank = 0, cash = 0) {
  const sub = `test-${crypto.randomUUID()}`;
  await sql(
    "insert into user_settings (owner_sub, bank_balance, cash_balance) values ($1, $2, $3)",
    [sub, bank, cash],
  );
  return sub;
}

async function balances(sub: string) {
  const [row] = await sql<{ bank_balance: string; cash_balance: string }>(
    "select bank_balance, cash_balance from user_settings where owner_sub = $1",
    [sub],
  );
  return { bank: Number(row.bank_balance), cash: Number(row.cash_balance) };
}

async function events(sub: string) {
  return sql<{ account: string; amount: string; kind: string }>(
    "select account, amount, kind from balance_events where owner_sub = $1 order by seq",
    [sub],
  );
}

function expense(overrides: Partial<NewTransaction> = {}): NewTransaction {
  return {
    type: "expense",
    source: "personal",
    category: "Groceries",
    description: "Milk",
    amount: 4.5,
    txDate: "2026-12-04",
    taxDeductible: false,
    countsTowardOwed: false,
    paidFrom: "bank",
    ...overrides,
  };
}

async function finishedShift(sub: string, earnings: number) {
  const id = crypto.randomUUID();
  await sql(
    `insert into work_sessions (id, owner_sub, clock_in, clock_out, duration_minutes, earnings)
     values ($1, $2, now() - interval '3 hours', now() - interval '1 hour', 120, $3)`,
    [id, sub, earnings],
  );
  return id;
}

describe("logging a transaction", () => {
  it("takes an expense off the account it was paid from", async () => {
    const sub = await newUser(100, 20);
    await logTransaction(sub, expense({ paidFrom: "cash", amount: 3.5 }));
    expect(await balances(sub)).toEqual({ bank: 100, cash: 16.5 });
    expect(await events(sub)).toMatchObject([{ account: "cash", amount: "-3.50", kind: "expense" }]);
  });

  it("asks for an account on an expense", async () => {
    const sub = await newUser(100, 0);
    await expect(logTransaction(sub, expense({ paidFrom: undefined }))).rejects.toThrow(MoneyError);
    expect(await balances(sub)).toEqual({ bank: 100, cash: 0 });
  });

  it("adds income that has landed, but not income that is still owed", async () => {
    const sub = await newUser(0, 0);
    await logTransaction(
      sub,
      expense({ type: "income", category: "Refund", amount: 12, paidFrom: "bank" }),
    );
    await logTransaction(
      sub,
      expense({ type: "income", category: "Work pay", amount: 50, countsTowardOwed: true, paidFrom: undefined }),
    );
    expect(await balances(sub)).toEqual({ bank: 12, cash: 0 });
  });

  it("leaves nothing behind when the balance cannot be updated", async () => {
    const sub = `test-${crypto.randomUUID()}`;
    await expect(logTransaction(sub, expense())).rejects.toThrow(MoneyError);
    const rows = await sql("select 1 from finance_transactions where owner_sub = $1", [sub]);
    expect(rows).toHaveLength(0);
  });
});

describe("changing a logged transaction", () => {
  it("puts the money back when an expense is deleted", async () => {
    const sub = await newUser(100, 0);
    const id = await logTransaction(sub, expense({ amount: 30 }));
    expect((await balances(sub)).bank).toBe(70);
    await deleteTransaction(sub, id);
    expect(await balances(sub)).toEqual({ bank: 100, cash: 0 });
  });

  it("moves an expense to the other account", async () => {
    const sub = await newUser(100, 100);
    const id = await logTransaction(sub, expense({ amount: 25 }));
    await moveTransactionAccount(sub, id, "cash");
    expect(await balances(sub)).toEqual({ bank: 100, cash: 75 });
    await deleteTransaction(sub, id);
    expect(await balances(sub)).toEqual({ bank: 100, cash: 100 });
  });

  it("takes landed extra pay back out when it becomes owed again", async () => {
    const sub = await newUser(0, 0);
    const id = await logTransaction(
      sub,
      expense({ type: "income", category: "Work pay", amount: 40, paidFrom: "cash" }),
    );
    expect((await balances(sub)).cash).toBe(40);
    await setIncomeOwed(sub, id, true);
    expect((await balances(sub)).cash).toBe(0);
    await setIncomeOwed(sub, id, false);
    expect((await balances(sub)).cash).toBe(0);
  });
});

describe("getting paid", () => {
  it("adds shifts, claimed expenses and extra pay to the chosen account", async () => {
    const sub = await newUser(100, 0);
    const shift = await finishedShift(sub, 130);
    const claimed = await logTransaction(sub, expense({ source: "work_expense", amount: 20 }));
    const extra = await logTransaction(
      sub,
      expense({ type: "income", category: "Work pay", amount: 65, countsTowardOwed: true, paidFrom: undefined }),
    );
    expect((await balances(sub)).bank).toBe(80);

    const received = await markPaid(sub, {
      sessionIds: [shift],
      expenseIds: [claimed],
      incomeIds: [extra],
      account: "bank",
    });
    expect(received).toBe(215);
    expect(await balances(sub)).toEqual({ bank: 295, cash: 0 });
  });

  it("does not pay the same shift twice", async () => {
    const sub = await newUser(0, 0);
    const shift = await finishedShift(sub, 100);
    const payment = { sessionIds: [shift], expenseIds: [], incomeIds: [], account: "cash" as const };
    await markPaid(sub, payment);
    await markPaid(sub, payment);
    expect(await balances(sub)).toEqual({ bank: 0, cash: 100 });
  });

  it("undoes only the latest payment, once", async () => {
    const sub = await newUser(0, 0);
    const first = await finishedShift(sub, 100);
    await markPaid(sub, { sessionIds: [first], expenseIds: [], incomeIds: [], account: "bank" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await finishedShift(sub, 60);
    await markPaid(sub, { sessionIds: [second], expenseIds: [], incomeIds: [], account: "cash" });
    expect(await balances(sub)).toEqual({ bank: 100, cash: 60 });

    await undoLastPayment(sub);
    expect(await balances(sub)).toEqual({ bank: 100, cash: 0 });

    await undoLastPayment(sub);
    expect(await balances(sub)).toEqual({ bank: 0, cash: 0 });

    await undoLastPayment(sub);
    expect(await balances(sub)).toEqual({ bank: 0, cash: 0 });
  });

  it("leaves balances alone when undoing a payment made before balances were tracked", async () => {
    const sub = await newUser(50, 0);
    const shift = await finishedShift(sub, 100);
    await sql("update work_sessions set paid_at = now() where id = $1", [shift]);
    await undoLastPayment(sub);
    expect(await balances(sub)).toEqual({ bank: 50, cash: 0 });
  });
});

describe("moving money by hand", () => {
  it("transfers between bank and cash", async () => {
    const sub = await newUser(200, 10);
    await transferBetweenAccounts(sub, { from: "bank", to: "cash", amount: 50 });
    expect(await balances(sub)).toEqual({ bank: 150, cash: 60 });
    expect(await events(sub)).toHaveLength(2);
  });

  it("refuses a transfer to the same account", async () => {
    const sub = await newUser(200, 10);
    await expect(
      transferBetweenAccounts(sub, { from: "bank", to: "bank", amount: 5 }),
    ).rejects.toThrow(MoneyError);
  });

  it("records the difference when a balance is set by hand", async () => {
    const sub = await newUser(100, 5);
    await setBalances(sub, { bankBalance: 120.25 });
    expect(await balances(sub)).toEqual({ bank: 120.25, cash: 5 });
    expect(await events(sub)).toMatchObject([{ account: "bank", amount: "20.25", kind: "manual" }]);

    await setBalances(sub, { bankBalance: 120.25 });
    expect(await events(sub)).toHaveLength(1);
  });
});
