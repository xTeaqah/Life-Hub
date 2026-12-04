const MAX_MONTHS = 24;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** A bill set for the 31st comes out on the last day of shorter months. */
export function dueDateIn(year: number, month: number, dayOfMonth: number): string {
  return `${year}-${pad(month)}-${pad(Math.min(dayOfMonth, daysInMonth(year, month)))}`;
}

function parts(date: string): { year: number; month: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

/** Every date the bill comes out after `after` and up to and including `upTo` (YYYY-MM-DD). */
export function billDueDates(dayOfMonth: number, after: string, upTo: string): string[] {
  const dates: string[] = [];
  let { year, month } = parts(after);
  const end = parts(upTo);

  for (let i = 0; i < MAX_MONTHS; i += 1) {
    if (year > end.year || (year === end.year && month > end.month)) break;
    const due = dueDateIn(year, month, dayOfMonth);
    if (due > after && due <= upTo) dates.push(due);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return dates;
}

/** The first date after `after` that the bill comes out. */
export function nextBillDate(dayOfMonth: number, after: string): string {
  const { year, month } = parts(after);
  const thisMonth = dueDateIn(year, month, dayOfMonth);
  if (thisMonth > after) return thisMonth;
  return month === 12 ? dueDateIn(year + 1, 1, dayOfMonth) : dueDateIn(year, month + 1, dayOfMonth);
}
