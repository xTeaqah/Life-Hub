import type { AccountType } from "./types";

/** UK allowances for the current tax year. Check gov.uk if the rules change. */
export const ALLOWANCES = {
  isa: 20000,
  lisa: 4000,
  dividend: 500,
  capitalGains: 3000,
};

export interface TaxYear {
  label: string;
  start: string;
  end: string;
  daysLeft: number;
}

function toUtc(date: string): number {
  return new Date(`${date}T00:00:00Z`).getTime();
}

/** UK tax years run from 6 April to 5 April. */
export function taxYearOf(date: string): TaxYear {
  const year = Number(date.slice(0, 4));
  const startsThisYear = date >= `${year}-04-06`;
  const startYear = startsThisYear ? year : year - 1;
  const start = `${startYear}-04-06`;
  const end = `${startYear + 1}-04-05`;
  return {
    label: `${startYear}/${String(startYear + 1).slice(2)}`,
    start,
    end,
    daysLeft: Math.max(0, Math.round((toUtc(end) - toUtc(date)) / 86_400_000)),
  };
}

export interface Contribution {
  id: string;
  account: AccountType;
  amount: number;
  date: string;
  note: string;
}

export interface AllowanceUsage {
  isaUsed: number;
  isaRemaining: number;
  lisaUsed: number;
  lisaRemaining: number;
  sippPaidIn: number;
  giaPaidIn: number;
}

export function allowanceUsage(contributions: Contribution[], year: TaxYear): AllowanceUsage {
  const inYear = contributions.filter((c) => c.date >= year.start && c.date <= year.end);
  const sum = (accounts: AccountType[]) =>
    inYear.filter((c) => accounts.includes(c.account)).reduce((total, c) => total + c.amount, 0);
  const isaUsed = sum(["isa", "lisa"]);
  const lisaUsed = sum(["lisa"]);
  return {
    isaUsed,
    isaRemaining: Math.max(0, ALLOWANCES.isa - isaUsed),
    lisaUsed,
    lisaRemaining: Math.max(0, ALLOWANCES.lisa - lisaUsed),
    sippPaidIn: sum(["sipp"]),
    giaPaidIn: sum(["gia"]),
  };
}
