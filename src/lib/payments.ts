import { toISODate } from "./format";
import type { FinanceTransaction, WorkSession } from "./types";

export interface OwedDay {
  date: string;
  earnings: number;
  expenses: number;
  extraPay: number;
  amount: number;
  minutes: number;
  shifts: number;
}

export interface OwedSummary {
  total: number;
  earnings: number;
  expenses: number;
  extraPay: number;
  minutes: number;
  shifts: number;
  expenseCount: number;
  extraCount: number;
  days: OwedDay[];
  sessionIds: string[];
  expenseIds: string[];
  incomeIds: string[];
}

export interface LastPayment {
  paidAt: string;
  amount: number;
  shifts: number;
  expenseCount: number;
}

const toCents = (value: number) => Math.round(value * 100);

function isOwedExpense(tx: FinanceTransaction) {
  return tx.source === "work_expense" && tx.type === "expense" && tx.reimbursedAt === null;
}

function isOwedIncome(tx: FinanceTransaction) {
  return (
    tx.type === "income" &&
    tx.source !== "work_session" &&
    tx.countsTowardOwed &&
    tx.reimbursedAt === null
  );
}

export function computeOwed(
  sessions: WorkSession[],
  transactions: FinanceTransaction[],
): OwedSummary {
  const unpaid = sessions.filter((s) => s.clockOut !== null && s.paidAt === null);
  const expenses = transactions.filter(isOwedExpense);
  const extraIncome = transactions.filter(isOwedIncome);

  const byDay = new Map<
    string,
    { earnings: number; expenses: number; extraPay: number; minutes: number; shifts: number }
  >();
  const dayFor = (date: string) => {
    const day = byDay.get(date) ?? {
      earnings: 0,
      expenses: 0,
      extraPay: 0,
      minutes: 0,
      shifts: 0,
    };
    byDay.set(date, day);
    return day;
  };

  for (const session of unpaid) {
    const day = dayFor(toISODate(new Date(session.clockIn)));
    day.earnings += toCents(session.earnings);
    day.minutes += session.durationMinutes;
    day.shifts += 1;
  }
  for (const tx of expenses) {
    dayFor(tx.txDate).expenses += toCents(tx.amount);
  }
  for (const tx of extraIncome) {
    dayFor(tx.txDate).extraPay += toCents(tx.amount);
  }

  const days = [...byDay.entries()]
    .map(([date, d]) => ({
      date,
      earnings: d.earnings / 100,
      expenses: d.expenses / 100,
      extraPay: d.extraPay / 100,
      amount: (d.earnings + d.expenses + d.extraPay) / 100,
      minutes: d.minutes,
      shifts: d.shifts,
    }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const earningsCents = unpaid.reduce((sum, s) => sum + toCents(s.earnings), 0);
  const expenseCents = expenses.reduce((sum, t) => sum + toCents(t.amount), 0);
  const extraCents = extraIncome.reduce((sum, t) => sum + toCents(t.amount), 0);

  return {
    total: (earningsCents + expenseCents + extraCents) / 100,
    earnings: earningsCents / 100,
    expenses: expenseCents / 100,
    extraPay: extraCents / 100,
    minutes: unpaid.reduce((sum, s) => sum + s.durationMinutes, 0),
    shifts: unpaid.length,
    expenseCount: expenses.length,
    extraCount: extraIncome.length,
    days,
    sessionIds: unpaid.map((s) => s.id),
    expenseIds: expenses.map((t) => t.id),
    incomeIds: extraIncome.map((t) => t.id),
  };
}

export function findLastPayment(
  sessions: WorkSession[],
  transactions: FinanceTransaction[],
): LastPayment | null {
  let latest: string | null = null;
  const consider = (value: string | null) => {
    if (value && (latest === null || value > latest)) latest = value;
  };
  for (const s of sessions) consider(s.paidAt);
  for (const t of transactions) if (t.source === "work_expense") consider(t.reimbursedAt);
  if (latest === null) return null;

  const batch = sessions.filter((s) => s.paidAt === latest);
  const refunded = transactions.filter(
    (t) => t.source === "work_expense" && t.reimbursedAt === latest,
  );
  const extraPaid = transactions.filter(
    (t) =>
      t.type === "income" &&
      t.source !== "work_session" &&
      t.countsTowardOwed &&
      t.reimbursedAt === latest,
  );
  return {
    paidAt: latest,
    amount:
      (batch.reduce((sum, s) => sum + toCents(s.earnings), 0) +
        refunded.reduce((sum, t) => sum + toCents(t.amount), 0) +
        extraPaid.reduce((sum, t) => sum + toCents(t.amount), 0)) /
      100,
    shifts: batch.length,
    expenseCount: refunded.length,
  };
}
