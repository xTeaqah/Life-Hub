import crypto from "node:crypto";
import { sqlTransaction, type Query } from "./db";

export type Account = "bank" | "cash";

export type BalanceKind =
  | "expense"
  | "income"
  | "payment"
  | "payment_undo"
  | "transfer"
  | "manual"
  | "reversal"
  | "move";

export interface BalanceChange {
  account: Account;
  amount: number;
  kind: BalanceKind;
  note?: string;
  transactionId?: string | null;
  paidAt?: string | null;
}

export class MoneyError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 = 400,
  ) {
    super(message);
  }
}

const toCents = (value: number) => Math.round(value * 100);
export const roundMoney = (value: number) => toCents(value) / 100;

const accountName = (account: Account) => (account === "bank" ? "bank" : "cash");

/** Whether logging this entry moves money in or out of the bank or cash. */
export function movesBalance(entry: {
  type: "income" | "expense";
  countsTowardOwed: boolean;
}): boolean {
  return entry.type === "expense" || !entry.countsTowardOwed;
}

export function signedAmount(type: "income" | "expense", amount: number): number {
  return type === "income" ? amount : -amount;
}

/** Writes balance history rows and moves the bank and cash balances together. */
export async function applyBalanceChanges(
  query: Query,
  ownerSub: string,
  changes: BalanceChange[],
): Promise<void> {
  const rows = changes
    .filter((change) => toCents(change.amount) !== 0)
    .map((change) => ({
      account: change.account,
      amount: roundMoney(change.amount),
      kind: change.kind,
      note: change.note ?? "",
      transaction_id: change.transactionId ?? null,
      paid_at: change.paidAt ?? null,
    }));
  if (rows.length === 0) return;

  const updated = await query<{ owner_sub: string }>(
    `with ev as (
       select * from jsonb_to_recordset($2::jsonb)
         as e(account text, amount numeric, kind text, note text, transaction_id uuid, paid_at timestamptz)
     ),
     ins as (
       insert into balance_events (owner_sub, account, amount, kind, note, transaction_id, paid_at)
       select $1, account, amount, kind, note, transaction_id, paid_at from ev
       returning account, amount
     )
     update user_settings set
       bank_balance = bank_balance + coalesce((select sum(amount) from ins where account = 'bank'), 0),
       cash_balance = cash_balance + coalesce((select sum(amount) from ins where account = 'cash'), 0),
       updated_at = now()
     where owner_sub = $1
     returning owner_sub`,
    [ownerSub, JSON.stringify(rows)],
  );
  if (updated.length === 0) throw new MoneyError("Settings not found", 404);
}

export interface NewTransaction {
  type: "income" | "expense";
  source: "personal" | "work_expense";
  category: string;
  description: string;
  amount: number;
  txDate: string;
  taxDeductible: boolean;
  countsTowardOwed: boolean;
  paidFrom?: Account;
}

export async function logTransaction(ownerSub: string, input: NewTransaction): Promise<string> {
  const amount = roundMoney(input.amount);
  const countsTowardOwed =
    input.type === "income" && input.source === "personal" && input.countsTowardOwed;
  const moves = movesBalance({ type: input.type, countsTowardOwed });
  if (moves && !input.paidFrom) {
    throw new MoneyError(
      input.type === "expense"
        ? "Choose bank or cash for this payment"
        : "Choose bank or cash for this income",
    );
  }
  const paidFrom = moves ? (input.paidFrom ?? null) : null;
  const taxDeductible = input.source === "work_expense" ? true : input.taxDeductible;
  const id = crypto.randomUUID();

  await sqlTransaction(async (query) => {
    await query(
      `insert into finance_transactions (
         id, owner_sub, type, source, category, description, amount, tx_date, tax_deductible,
         counts_toward_owed, paid_from, is_sample
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, false)`,
      [
        id,
        ownerSub,
        input.type,
        input.source,
        input.category,
        input.description,
        amount,
        input.txDate,
        taxDeductible,
        countsTowardOwed,
        paidFrom,
      ],
    );
    if (paidFrom) {
      await applyBalanceChanges(query, ownerSub, [
        {
          account: paidFrom,
          amount: signedAmount(input.type, amount),
          kind: input.type,
          note: input.description || input.category,
          transactionId: id,
        },
      ]);
    }
  });
  return id;
}

interface StoredTransaction {
  type: "income" | "expense";
  amount: string | number;
  paid_from: Account | null;
  description: string;
  category: string;
  counts_toward_owed: boolean;
  reimbursed_at: string | null;
}

export async function deleteTransaction(ownerSub: string, id: string): Promise<void> {
  await sqlTransaction(async (query) => {
    const [row] = await query<StoredTransaction>(
      `delete from finance_transactions
       where id = $1 and owner_sub = $2
       returning type, amount, paid_from, description, category, counts_toward_owed, reimbursed_at`,
      [id, ownerSub],
    );
    if (!row?.paid_from) return;
    await applyBalanceChanges(query, ownerSub, [
      {
        account: row.paid_from,
        amount: -signedAmount(row.type, Number(row.amount)),
        kind: "reversal",
        note: `Deleted: ${row.description || row.category}`,
        transactionId: id,
      },
    ]);
  });
}

/** Corrects which account an entry used, moving the money between the two. */
export async function moveTransactionAccount(
  ownerSub: string,
  id: string,
  account: Account,
): Promise<void> {
  await sqlTransaction(async (query) => {
    const [row] = await query<StoredTransaction>(
      `select type, amount, paid_from, description, category, counts_toward_owed, reimbursed_at
       from finance_transactions
       where id = $1 and owner_sub = $2
       for update`,
      [id, ownerSub],
    );
    if (!row) throw new MoneyError("Transaction not found", 404);
    if (!row.paid_from) throw new MoneyError("This entry did not use the bank or cash");
    if (row.paid_from === account) return;

    const amount = signedAmount(row.type, Number(row.amount));
    const label = row.description || row.category;
    await query(`update finance_transactions set paid_from = $3 where id = $1 and owner_sub = $2`, [
      id,
      ownerSub,
      account,
    ]);
    await applyBalanceChanges(query, ownerSub, [
      {
        account: row.paid_from,
        amount: -amount,
        kind: "move",
        note: `Moved to ${accountName(account)}: ${label}`,
        transactionId: id,
      },
      {
        account,
        amount,
        kind: "move",
        note: `Moved from ${accountName(row.paid_from)}: ${label}`,
        transactionId: id,
      },
    ]);
  });
}

/**
 * Marks extra pay as owed or not. Putting money that already landed in an account back
 * into "owed" takes it out of that account, so it is counted once when it is paid.
 */
export async function setIncomeOwed(
  ownerSub: string,
  id: string,
  countsTowardOwed: boolean,
): Promise<void> {
  await sqlTransaction(async (query) => {
    const [row] = await query<StoredTransaction>(
      `select type, amount, paid_from, description, category, counts_toward_owed, reimbursed_at
       from finance_transactions
       where id = $1 and owner_sub = $2 and type = 'income' and source = 'personal'
       for update`,
      [id, ownerSub],
    );
    if (!row) throw new MoneyError("Income entry not found", 404);
    if (row.reimbursed_at) throw new MoneyError("This extra pay has already been paid");

    await query(
      `update finance_transactions
       set counts_toward_owed = $3,
           paid_from = case when $3 then null else paid_from end
       where id = $1 and owner_sub = $2`,
      [id, ownerSub, countsTowardOwed],
    );
    if (countsTowardOwed && row.paid_from) {
      await applyBalanceChanges(query, ownerSub, [
        {
          account: row.paid_from,
          amount: -Number(row.amount),
          kind: "reversal",
          note: `Now owed: ${row.description || row.category}`,
          transactionId: id,
        },
      ]);
    }
  });
}

export interface PaymentInput {
  sessionIds: string[];
  expenseIds: string[];
  incomeIds: string[];
  account: Account;
}

export async function markPaid(ownerSub: string, input: PaymentInput): Promise<number> {
  const paidAt = new Date().toISOString();
  return sqlTransaction(async (query) => {
    const sessions = await query<{ earnings: string | number }>(
      `update work_sessions set paid_at = $3::timestamptz
       where owner_sub = $1
         and id = any($2::uuid[])
         and clock_out is not null
         and paid_at is null
       returning earnings`,
      [ownerSub, input.sessionIds, paidAt],
    );
    const expenses = await query<{ amount: string | number }>(
      `update finance_transactions set reimbursed_at = $3::timestamptz
       where owner_sub = $1
         and id = any($2::uuid[])
         and source = 'work_expense'
         and type = 'expense'
         and reimbursed_at is null
       returning amount`,
      [ownerSub, input.expenseIds, paidAt],
    );
    const extra = await query<{ amount: string | number }>(
      `update finance_transactions set reimbursed_at = $3::timestamptz
       where owner_sub = $1
         and id = any($2::uuid[])
         and type = 'income'
         and source <> 'work_session'
         and counts_toward_owed = true
         and reimbursed_at is null
       returning amount`,
      [ownerSub, input.incomeIds, paidAt],
    );

    const totalCents =
      sessions.reduce((sum, r) => sum + toCents(Number(r.earnings)), 0) +
      expenses.reduce((sum, r) => sum + toCents(Number(r.amount)), 0) +
      extra.reduce((sum, r) => sum + toCents(Number(r.amount)), 0);
    await applyBalanceChanges(query, ownerSub, [
      {
        account: input.account,
        amount: totalCents / 100,
        kind: "payment",
        note: `Payment received into ${accountName(input.account)}`,
        paidAt,
      },
    ]);
    return totalCents / 100;
  });
}

export async function undoLastPayment(ownerSub: string): Promise<void> {
  await sqlTransaction(async (query) => {
    const [latest] = await query<{ latest: string | null }>(
      `select greatest(
         (select max(paid_at) from work_sessions where owner_sub = $1),
         (select max(reimbursed_at) from finance_transactions where owner_sub = $1)
       )::text as latest`,
      [ownerSub],
    );
    const at = latest?.latest;
    if (!at) return;

    await query(
      `update work_sessions set paid_at = null where owner_sub = $1 and paid_at = $2::timestamptz`,
      [ownerSub, at],
    );
    await query(
      `update finance_transactions set reimbursed_at = null where owner_sub = $1 and reimbursed_at = $2::timestamptz`,
      [ownerSub, at],
    );

    const net = await query<{ account: Account; net: string | number }>(
      `select account, sum(amount) as net
       from balance_events
       where owner_sub = $1 and paid_at = $2::timestamptz and kind in ('payment', 'payment_undo')
       group by account`,
      [ownerSub, at],
    );
    await applyBalanceChanges(
      query,
      ownerSub,
      net.map((row) => ({
        account: row.account,
        amount: -Number(row.net),
        kind: "payment_undo" as const,
        note: "Payment undone",
        paidAt: at,
      })),
    );
  });
}

export async function transferBetweenAccounts(
  ownerSub: string,
  transfer: { from: Account; to: Account; amount: number },
): Promise<void> {
  if (transfer.from === transfer.to) throw new MoneyError("Pick two different accounts");
  const amount = roundMoney(transfer.amount);
  if (amount <= 0) throw new MoneyError("Enter an amount to move");
  await sqlTransaction((query) =>
    applyBalanceChanges(query, ownerSub, [
      {
        account: transfer.from,
        amount: -amount,
        kind: "transfer",
        note: `Moved to ${accountName(transfer.to)}`,
      },
      {
        account: transfer.to,
        amount,
        kind: "transfer",
        note: `Moved from ${accountName(transfer.from)}`,
      },
    ]),
  );
}

export async function setBalances(
  ownerSub: string,
  next: { bankBalance?: number; cashBalance?: number },
): Promise<void> {
  await sqlTransaction(async (query) => {
    const [current] = await query<{ bank_balance: string | number; cash_balance: string | number }>(
      `select bank_balance, cash_balance from user_settings where owner_sub = $1 for update`,
      [ownerSub],
    );
    if (!current) throw new MoneyError("Settings not found", 404);
    const changes: BalanceChange[] = [];
    if (next.bankBalance !== undefined) {
      changes.push({
        account: "bank",
        amount: roundMoney(next.bankBalance - Number(current.bank_balance)),
        kind: "manual",
        note: "Balance set by hand",
      });
    }
    if (next.cashBalance !== undefined) {
      changes.push({
        account: "cash",
        amount: roundMoney(next.cashBalance - Number(current.cash_balance)),
        kind: "manual",
        note: "Balance set by hand",
      });
    }
    await applyBalanceChanges(query, ownerSub, changes);
  });
}
