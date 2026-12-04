import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "./db";
import { deleteTransaction } from "./money";
import { applyDueBills, createBill, listBills, updateBill } from "./recurring-bills";

async function newUser(bank = 1000, cash = 200) {
  const sub = `bills-${crypto.randomUUID()}`;
  await sql("insert into user_settings (owner_sub, bank_balance, cash_balance) values ($1, $2, $3)", [
    sub,
    bank,
    cash,
  ]);
  return sub;
}

async function addBill(
  sub: string,
  fields: { name?: string; amount?: number; day?: number; paidFrom?: string; lastApplied: string; enabled?: boolean },
) {
  const id = crypto.randomUUID();
  await sql(
    `insert into recurring_bills (id, owner_sub, name, amount, day_of_month, paid_from, enabled, last_applied)
     values ($1, $2, $3, $4, $5, $6, $7, $8::date)`,
    [
      id,
      sub,
      fields.name ?? "Rent",
      fields.amount ?? 400,
      fields.day ?? 1,
      fields.paidFrom ?? "bank",
      fields.enabled ?? true,
      fields.lastApplied,
    ],
  );
  return id;
}

async function balances(sub: string) {
  const [row] = await sql<{ bank_balance: string; cash_balance: string }>(
    "select bank_balance, cash_balance from user_settings where owner_sub = $1",
    [sub],
  );
  return { bank: Number(row.bank_balance), cash: Number(row.cash_balance) };
}

describe("recurring bills", () => {
  it("takes the bill out of the bank on its day, once", async () => {
    const sub = await newUser();
    await addBill(sub, { lastApplied: "2026-11-20", amount: 400.5, name: "Rent" });

    expect(await applyDueBills(sub, "2026-11-30")).toBe(0);
    expect(await applyDueBills(sub, "2026-12-01")).toBe(1);
    expect(await applyDueBills(sub, "2026-12-01")).toBe(0);
    expect(await applyDueBills(sub, "2026-12-15")).toBe(0);

    expect(await balances(sub)).toEqual({ bank: 599.5, cash: 200 });
    const txs = await sql<{ description: string; amount: string; tx_date: string; paid_from: string }>(
      `select description, amount, to_char(tx_date, 'YYYY-MM-DD') as tx_date, paid_from
       from finance_transactions where owner_sub = $1`,
      [sub],
    );
    expect(txs).toEqual([{ description: "Rent", amount: "400.50", tx_date: "2026-12-01", paid_from: "bank" }]);
    const events = await sql<{ account: string; amount: string; note: string }>(
      "select account, amount, note from balance_events where owner_sub = $1",
      [sub],
    );
    expect(events).toEqual([{ account: "bank", amount: "-400.50", note: "Bill: Rent" }]);
  });

  it("catches up on days missed and can use cash", async () => {
    const sub = await newUser();
    await addBill(sub, { lastApplied: "2026-09-15", amount: 10, paidFrom: "cash", name: "Parking" });
    expect(await applyDueBills(sub, "2026-12-04")).toBe(3);
    expect(await balances(sub)).toEqual({ bank: 1000, cash: 170 });
  });

  it("skips paused bills and does not backfill when switched back on", async () => {
    const sub = await newUser();
    const id = await addBill(sub, { lastApplied: "2026-09-15", enabled: false });
    expect(await applyDueBills(sub, "2026-12-04")).toBe(0);

    await updateBill(sub, id, { enabled: true });
    await applyDueBills(sub, "2026-12-04");
    const [bill] = await listBills(sub);
    expect(bill.enabled).toBe(true);
    expect(await balances(sub)).toEqual({ bank: 1000, cash: 200 });
  });

  it("does not take a deleted payment again", async () => {
    const sub = await newUser();
    await addBill(sub, { lastApplied: "2026-11-20" });
    await applyDueBills(sub, "2026-12-01");
    const [tx] = await sql<{ id: string }>("select id from finance_transactions where owner_sub = $1", [sub]);
    await deleteTransaction(sub, tx.id);
    expect(await balances(sub)).toEqual({ bank: 1000, cash: 200 });
    expect(await applyDueBills(sub, "2026-12-02")).toBe(0);
    expect(await balances(sub)).toEqual({ bank: 1000, cash: 200 });
  });

  it("starts from the next date when created", async () => {
    const sub = await newUser();
    await createBill(sub, {
      name: "Phone",
      category: "Utilities & Bills",
      amount: 25,
      dayOfMonth: 1,
      paidFrom: "bank",
      enabled: true,
    });
    const [bill] = await listBills(sub);
    expect(bill.nextDate > new Date().toISOString().slice(0, 10)).toBe(true);
    expect(await applyDueBills(sub)).toBe(0);
  });

  it("keeps bills separate between people", async () => {
    const a = await newUser();
    const b = await newUser();
    await addBill(a, { lastApplied: "2026-11-20" });
    await applyDueBills(b, "2026-12-01");
    expect(await balances(b)).toEqual({ bank: 1000, cash: 200 });
    expect(await applyDueBills(a, "2026-12-01")).toBe(1);
  });
});
