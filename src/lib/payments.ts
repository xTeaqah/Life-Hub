import { toISODate } from "./format";
import type { WorkSession } from "./types";

export interface OwedDay {
  date: string;
  amount: number;
  minutes: number;
  shifts: number;
}

export interface OwedSummary {
  total: number;
  minutes: number;
  shifts: number;
  days: OwedDay[];
  sessionIds: string[];
}

export interface LastPayment {
  paidAt: string;
  amount: number;
  shifts: number;
}

const toCents = (value: number) => Math.round(value * 100);

export function computeOwed(sessions: WorkSession[]): OwedSummary {
  const unpaid = sessions.filter((s) => s.clockOut !== null && s.paidAt === null);
  const byDay = new Map<string, { cents: number; minutes: number; shifts: number }>();

  for (const session of unpaid) {
    const date = toISODate(new Date(session.clockIn));
    const day = byDay.get(date) ?? { cents: 0, minutes: 0, shifts: 0 };
    day.cents += toCents(session.earnings);
    day.minutes += session.durationMinutes;
    day.shifts += 1;
    byDay.set(date, day);
  }

  const days = [...byDay.entries()]
    .map(([date, d]) => ({ date, amount: d.cents / 100, minutes: d.minutes, shifts: d.shifts }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  return {
    total: days.reduce((sum, d) => sum + toCents(d.amount), 0) / 100,
    minutes: unpaid.reduce((sum, s) => sum + s.durationMinutes, 0),
    shifts: unpaid.length,
    days,
    sessionIds: unpaid.map((s) => s.id),
  };
}

export function findLastPayment(sessions: WorkSession[]): LastPayment | null {
  let latest: string | null = null;
  for (const session of sessions) {
    if (session.paidAt && (latest === null || session.paidAt > latest)) latest = session.paidAt;
  }
  if (latest === null) return null;

  const batch = sessions.filter((s) => s.paidAt === latest);
  return {
    paidAt: latest,
    amount: batch.reduce((sum, s) => sum + toCents(s.earnings), 0) / 100,
    shifts: batch.length,
  };
}
