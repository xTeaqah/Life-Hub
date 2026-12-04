import crypto from "node:crypto";
import { sql, sqlTransaction } from "./db";
import { billDueDates, nextBillDate } from "./bill-schedule";
import { applyBalanceChanges, type Account, roundMoney } from "./money";
import { localTime } from "./reminder-schedule";
import { loadReminderSettings } from "./reminder-settings";
import type { RecurringBill } from "./types";

interface BillRow {
  id: string;
  name: string;
  category: string;
  amount: string | number;
  day_of_month: number;
  paid_from: Account;
  enabled: boolean;
  last_applied: string;
}

const COLUMNS = `id, name, category, amount, day_of_month, paid_from, enabled,
                 to_char(last_applied, 'YYYY-MM-DD') as last_applied`;

function toBill(row: BillRow): RecurringBill {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    amount: Number(row.amount),
    dayOfMonth: Number(row.day_of_month),
    paidFrom: row.paid_from,
    enabled: row.enabled,
    nextDate: nextBillDate(Number(row.day_of_month), row.last_applied),
  };
}

export async function listBills(ownerSub: string): Promise<RecurringBill[]> {
  const rows = await sql<BillRow>(
    `select ${COLUMNS} from recurring_bills where owner_sub = $1 order by day_of_month asc, name asc`,
    [ownerSub],
  );
  return rows.map(toBill);
}

async function todayFor(ownerSub: string): Promise<string> {
  const settings = await loadReminderSettings(ownerSub);
  return localTime(settings.timeZone).date;
}

export interface BillInput {
  name: string;
  category: string;
  amount: number;
  dayOfMonth: number;
  paidFrom: Account;
  enabled: boolean;
}

/** A new bill first comes out on its next date, not on a date that has already passed. */
export async function createBill(ownerSub: string, input: BillInput): Promise<void> {
  await sql(
    `insert into recurring_bills (owner_sub, name, category, amount, day_of_month, paid_from, enabled, last_applied)
     values ($1, $2, $3, $4, $5, $6, $7, $8::date)`,
    [
      ownerSub,
      input.name,
      input.category,
      roundMoney(input.amount),
      input.dayOfMonth,
      input.paidFrom,
      input.enabled,
      await todayFor(ownerSub),
    ],
  );
}

export async function updateBill(
  ownerSub: string,
  id: string,
  patch: Partial<BillInput>,
): Promise<boolean> {
  const today = await todayFor(ownerSub);
  const rows = await sql<{ id: string }>(
    `update recurring_bills set
       name = coalesce($3, name),
       category = coalesce($4, category),
       amount = coalesce($5, amount),
       day_of_month = coalesce($6, day_of_month),
       paid_from = coalesce($7, paid_from),
       last_applied = case
         when ($6::int is not null and $6::int <> day_of_month) or ($8::boolean and not enabled)
           then greatest(last_applied, $9::date)
         else last_applied
       end,
       enabled = coalesce($8, enabled)
     where id = $1 and owner_sub = $2
     returning id`,
    [
      id,
      ownerSub,
      patch.name ?? null,
      patch.category ?? null,
      patch.amount === undefined ? null : roundMoney(patch.amount),
      patch.dayOfMonth ?? null,
      patch.paidFrom ?? null,
      patch.enabled ?? null,
      today,
    ],
  );
  return rows.length > 0;
}

export async function deleteBill(ownerSub: string, id: string): Promise<void> {
  await sql("delete from recurring_bills where id = $1 and owner_sub = $2", [id, ownerSub]);
}

async function applyBill(ownerSub: string, id: string, today: string): Promise<number> {
  return sqlTransaction(async (query) => {
    const [bill] = await query<BillRow>(
      `select ${COLUMNS} from recurring_bills where id = $1 and owner_sub = $2 for update`,
      [id, ownerSub],
    );
    if (!bill || !bill.enabled) return 0;

    const dates = billDueDates(Number(bill.day_of_month), bill.last_applied, today);
    let taken = 0;
    for (const date of dates) {
      const transactionId = crypto.randomUUID();
      const amount = roundMoney(Number(bill.amount));
      const inserted = await query<{ id: string }>(
        `insert into finance_transactions (
           id, owner_sub, type, source, category, description, amount, tx_date, tax_deductible,
           counts_toward_owed, paid_from, is_sample, bill_id, bill_due
         ) values ($1, $2, 'expense', 'personal', $3, $4, $5, $6::date, false, false, $7, false, $8, $6::date)
         on conflict (bill_id, bill_due) do nothing
         returning id`,
        [transactionId, ownerSub, bill.category, bill.name, amount, date, bill.paid_from, bill.id],
      );
      if (inserted.length === 0) continue;
      await applyBalanceChanges(query, ownerSub, [
        {
          account: bill.paid_from,
          amount: -amount,
          kind: "expense",
          note: `Bill: ${bill.name}`,
          transactionId,
        },
      ]);
      taken += 1;
    }
    if (dates.length > 0) {
      await query("update recurring_bills set last_applied = $2::date where id = $1", [
        bill.id,
        dates[dates.length - 1],
      ]);
    }
    return taken;
  });
}

/** Takes every bill that has come due out of its account. Safe to run as often as you like. */
export async function applyDueBills(ownerSub: string, today?: string): Promise<number> {
  const date = today ?? (await todayFor(ownerSub));
  const rows = await sql<BillRow>(
    `select ${COLUMNS} from recurring_bills where owner_sub = $1 and enabled = true`,
    [ownerSub],
  );
  let taken = 0;
  for (const row of rows) {
    if (nextBillDate(Number(row.day_of_month), row.last_applied) > date) continue;
    taken += await applyBill(ownerSub, row.id, date);
  }
  return taken;
}

export async function applyDueBillsForEveryone(): Promise<number> {
  const owners = await sql<{ owner_sub: string }>(
    "select distinct owner_sub from recurring_bills where enabled = true",
  );
  let taken = 0;
  for (const { owner_sub } of owners) {
    taken += await applyDueBills(owner_sub);
  }
  return taken;
}
