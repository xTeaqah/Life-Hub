import { addDays } from "./dates";
import { DAY_LONG, DAY_SHORT, WEEK_ORDER } from "./weekly-plan";

/** Days are numbered like Date.getDay(): 0 is Sunday. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function normalizeDays(days: number[]): number[] {
  return [...new Set(days.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort(
    (a, b) => a - b,
  );
}

/** Every date from `from` to `to` (inclusive) that falls on one of the weekdays. */
export function occurrenceDates(days: number[], from: string, to: string): string[] {
  const wanted = new Set(normalizeDays(days));
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (wanted.has(weekdayOf(date))) dates.push(date);
  }
  return dates;
}

export function describeRepeat(days: number[]): string {
  const clean = normalizeDays(days);
  if (clean.length === 7) return "Every day";
  if (clean.length === 5 && [1, 2, 3, 4, 5].every((day) => clean.includes(day))) return "Weekdays";
  if (clean.length === 2 && clean.includes(0) && clean.includes(6)) return "Weekends";
  if (clean.length === 1) return `Every ${DAY_LONG[clean[0]]}`;
  return WEEK_ORDER.filter((day) => clean.includes(day))
    .map((day) => DAY_SHORT[day])
    .join(", ");
}

/** The seven dates of a week, Monday first. */
export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}
