import { sql } from "./db";
import { addDays } from "./dates";

export interface StreakDay {
  date: string;
  done: boolean;
}

export interface Streak {
  current: number;
  best: number;
  doneToday: boolean;
  /** The streak is still alive but needs something done today to keep going. */
  atRisk: boolean;
  recent: StreakDay[];
}

const RECENT_DAYS = 14;

/** A day counts when a task was finished or a shift was started. */
export function computeStreak(activeDates: string[], today: string): Streak {
  const active = new Set(activeDates);
  const doneToday = active.has(today);

  let cursor = doneToday ? today : addDays(today, -1);
  let current = 0;
  while (active.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const date of [...active].sort()) {
    run = previous !== null && addDays(previous, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }

  return {
    current,
    best: Math.max(best, current),
    doneToday,
    atRisk: current > 0 && !doneToday,
    recent: Array.from({ length: RECENT_DAYS }, (_, index) => {
      const date = addDays(today, index - (RECENT_DAYS - 1));
      return { date, done: active.has(date) };
    }),
  };
}

export async function loadStreak(ownerSub: string, timeZone: string, today: string): Promise<Streak> {
  const rows = await sql<{ day: string }>(
    `select to_char((completed_at at time zone $2)::date, 'YYYY-MM-DD') as day
     from todos
     where owner_sub = $1 and completed_at is not null and is_sample = false
       and completed_at > now() - interval '400 days'
     union
     select to_char((clock_in at time zone $2)::date, 'YYYY-MM-DD') as day
     from work_sessions
     where owner_sub = $1 and is_sample = false and clock_in > now() - interval '400 days'`,
    [ownerSub, timeZone],
  );
  return computeStreak(
    rows.map((row) => row.day),
    today,
  );
}
