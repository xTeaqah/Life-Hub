import { sql } from "./db";
import { addDays, addMonths, daysInMonthOf, monthKeyOf, monthName, weekStartOf } from "./dates";
import { formatCurrency } from "./format";
import { listBills } from "./recurring-bills";
import { localTime } from "./reminder-schedule";
import { loadReminderSettings } from "./reminder-settings";
import { loadStreak, type Streak } from "./streak";
import type { CurrencyCode } from "./types";

export type InsightTab = "overview" | "todos" | "work" | "finances" | "gym" | "health";

export interface LifeInsight {
  /** Includes the week or month it is about, so a notification is sent once per period. */
  id: string;
  domain: "work" | "finances" | "tasks" | "gym" | "health" | "streak";
  tab: InsightTab;
  tone: "positive" | "warning" | "info";
  title: string;
  detail: string;
  priority: number;
  notify: boolean;
}

export interface MonthTotals {
  month: string;
  income: number;
  expenses: number;
  minutes: number;
  earnings: number;
}

export interface InsightData {
  today: string;
  currency: CurrencyCode;
  weightUnit: string;
  months: MonthTotals[];
  spendToDate: { current: number; previous: number };
  categories: { category: string; amount: number }[];
  budgets: { category: string; limit: number; spent: number }[];
  workDays: { date: string; minutes: number }[];
  tasks: { doneThisWeek: number; doneLastWeek: number; overdue: number; open: number };
  gym: { thisWeek: number; goal: number; thisMonth: number; lastMonth: number };
  weight: { change: number; days: number } | null;
  bills: { name: string; amount: number; date: string }[];
  streak: Streak;
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const round2 = (value: number) => Math.round(value * 100) / 100;

function hours(minutes: number): string {
  const value = Math.round((minutes / 60) * 10) / 10;
  return `${value} hour${value === 1 ? "" : "s"}`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Turns your numbers into short, friendly highlights, most notable first. */
export function buildInsights(data: InsightData): LifeInsight[] {
  const out: LifeInsight[] = [];
  const money = (amount: number) => formatCurrency(amount, data.currency);
  const month = monthKeyOf(data.today);
  const previousMonth = addMonths(month, -1);
  const weekStart = weekStartOf(data.today);
  const empty: MonthTotals = { month, income: 0, expenses: 0, minutes: 0, earnings: 0 };

  const current = data.months.find((m) => m.month === month) ?? empty;
  const previous = data.months.find((m) => m.month === previousMonth);
  const earlier = data.months.filter((m) => m.month < month);
  const net = (m: MonthTotals) => round2(m.income - m.expenses);

  const add = (insight: LifeInsight) => out.push(insight);

  // ---- Money ----
  const saved = net(current);
  if (current.income > 0 || current.expenses > 0) {
    if (saved > 0) {
      add({
        id: `saved-month:${month}`,
        domain: "finances",
        tab: "finances",
        tone: "positive",
        title: `You've saved ${money(saved)} this month`,
        detail:
          previous && net(previous) > 0
            ? `Last month you saved ${money(net(previous))} in total.`
            : "More coming in than going out so far. Keep it going.",
        priority: 70,
        notify: true,
      });
    } else if (saved < 0) {
      add({
        id: `overspent-month:${month}`,
        domain: "finances",
        tab: "finances",
        tone: "warning",
        title: `Spending is ${money(-saved)} ahead of income this month`,
        detail: "A few smaller days out would bring it back in line.",
        priority: 60,
        notify: false,
      });
    }
  }

  const earlierWithMoney = earlier.filter((m) => m.income > 0 || m.expenses > 0);
  if (saved > 0 && earlierWithMoney.length >= 2) {
    const best = earlierWithMoney.reduce((a, b) => (net(b) > net(a) ? b : a));
    if (saved > net(best)) {
      add({
        id: `best-savings:${month}`,
        domain: "finances",
        tab: "finances",
        tone: "positive",
        title: "This is your best savings month yet",
        detail: `${money(saved)} saved so far, ahead of ${monthName(best.month)} (${money(net(best))}).`,
        priority: 95,
        notify: true,
      });
    }
  }

  const { current: spentNow, previous: spentThen } = data.spendToDate;
  if (spentThen >= 50) {
    const change = Math.round(((spentNow - spentThen) / spentThen) * 100);
    if (change <= -10) {
      add({
        id: `spend-down:${month}`,
        domain: "finances",
        tab: "finances",
        tone: "positive",
        title: `Spending is down ${Math.abs(change)}% on last month`,
        detail: `${money(spentNow)} out so far, against ${money(spentThen)} by this point last month.`,
        priority: 65,
        notify: true,
      });
    } else if (change >= 15) {
      add({
        id: `spend-up:${month}`,
        domain: "finances",
        tab: "finances",
        tone: "warning",
        title: `Spending is up ${change}% on last month`,
        detail: `${money(spentNow)} out so far, against ${money(spentThen)} by this point last month.`,
        priority: 60,
        notify: false,
      });
    }
  }

  const totalSpent = data.categories.reduce((sum, c) => sum + c.amount, 0);
  const top = data.categories[0];
  if (top && totalSpent > 0) {
    add({
      id: `top-category:${month}`,
      domain: "finances",
      tab: "finances",
      tone: "info",
      title: `${top.category} is your biggest spend`,
      detail: `${money(top.amount)}, ${Math.round((top.amount / totalSpent) * 100)}% of what you've spent this month.`,
      priority: 40,
      notify: false,
    });
  }

  if (data.bills.length > 0) {
    const total = data.bills.reduce((sum, b) => sum + b.amount, 0);
    const names = data.bills.slice(0, 3).map((b) => b.name).join(", ");
    add({
      id: `bills-soon:${weekStart}`,
      domain: "finances",
      tab: "finances",
      tone: "info",
      title: `${money(total)} in bills coming out this week`,
      detail: `${names}${data.bills.length > 3 ? " and more" : ""}.`,
      priority: 55,
      notify: true,
    });
  }

  const tightest = data.budgets
    .filter((b) => b.limit > 0)
    .map((b) => ({ ...b, percent: Math.round((b.spent / b.limit) * 100) }))
    .filter((b) => b.percent >= 80)
    .sort((a, b) => b.percent - a.percent)[0];
  if (tightest) {
    const left = round2(tightest.limit - tightest.spent);
    add({
      id: `budget:${tightest.category}:${month}`,
      domain: "finances",
      tab: "finances",
      tone: "warning",
      title: `${tightest.category} budget is at ${tightest.percent}%`,
      detail: left < 0 ? `Over the limit by ${money(-left)}.` : `${money(left)} left for the rest of the month.`,
      priority: 75,
      notify: true,
    });
  }

  // ---- Work ----
  const earlierWorked = earlier.filter((m) => m.minutes > 0);
  let workRecord = false;
  if (current.minutes > 0 && earlierWorked.length >= 1) {
    const best = earlierWorked.reduce((a, b) => (b.minutes > a.minutes ? b : a));
    if (current.minutes > best.minutes) {
      workRecord = true;
      add({
        id: `most-hours:${month}`,
        domain: "work",
        tab: "work",
        tone: "positive",
        title: "This month you've worked more than any other month",
        detail: `${hours(current.minutes)} so far, ${hours(current.minutes - best.minutes)} more than ${monthName(best.month)}.`,
        priority: 90,
        notify: true,
      });
    }
  }
  const earlierEarned = earlier.filter((m) => m.earnings > 0);
  if (current.earnings > 0 && earlierEarned.length >= 1) {
    const best = earlierEarned.reduce((a, b) => (b.earnings > a.earnings ? b : a));
    if (current.earnings > best.earnings) {
      add({
        id: `best-earnings:${month}`,
        domain: "work",
        tab: "work",
        tone: "positive",
        title: "Your best-earning month so far",
        detail: `${money(current.earnings)} from shifts, ahead of ${monthName(best.month)} (${money(best.earnings)}).`,
        priority: 88,
        notify: true,
      });
    }
  }
  if (!workRecord && current.minutes > 0 && previous && previous.minutes > 0) {
    add({
      id: `hours-month:${month}`,
      domain: "work",
      tab: "work",
      tone: "info",
      title: `You've worked ${hours(current.minutes)} this month`,
      detail: `${monthName(previous.month)} finished on ${hours(previous.minutes)}.`,
      priority: 35,
      notify: false,
    });
  }

  const minutesIn = (from: string, to: string) =>
    data.workDays.filter((d) => d.date >= from && d.date < to).reduce((sum, d) => sum + d.minutes, 0);
  const thisWeek = minutesIn(weekStart, addDays(weekStart, 7));
  const lastWeek = minutesIn(addDays(weekStart, -7), weekStart);
  if (thisWeek > 0 && lastWeek > 0) {
    const diff = thisWeek - lastWeek;
    if (diff >= 30) {
      add({
        id: `week-more:${weekStart}`,
        domain: "work",
        tab: "work",
        tone: "positive",
        title: `${hours(diff)} more work than last week`,
        detail: `${hours(thisWeek)} so far this week, against ${hours(lastWeek)} all of last week.`,
        priority: 45,
        notify: false,
      });
    }
  }

  const byWeekday = new Map<number, number[]>();
  for (const day of data.workDays) {
    if (day.minutes <= 0) continue;
    const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
    byWeekday.set(weekday, [...(byWeekday.get(weekday) ?? []), day.minutes]);
  }
  const workedDays = data.workDays.filter((d) => d.minutes > 0).length;
  if (workedDays >= 6) {
    const ranked = [...byWeekday.entries()]
      .filter(([, list]) => list.length >= 3)
      .map(([weekday, list]) => ({ weekday, average: list.reduce((a, b) => a + b, 0) / list.length }))
      .sort((a, b) => b.average - a.average)[0];
    if (ranked) {
      add({
        id: `best-weekday:${weekStart}`,
        domain: "work",
        tab: "work",
        tone: "info",
        title: `${DAY_NAMES[ranked.weekday]} is your biggest work day`,
        detail: `You average ${hours(ranked.average)} on ${DAY_NAMES[ranked.weekday]}s.`,
        priority: 30,
        notify: false,
      });
    }
  }

  // ---- Tasks ----
  const { doneThisWeek, doneLastWeek, overdue, open } = data.tasks;
  if (doneThisWeek > 0) {
    add({
      id: `tasks-week:${weekStart}`,
      domain: "tasks",
      tab: "todos",
      tone: "positive",
      title: `You've cleared ${plural(doneThisWeek, "task")} this week`,
      detail:
        doneLastWeek > 0 && doneThisWeek > doneLastWeek
          ? `That's already ${doneThisWeek - doneLastWeek} more than all of last week.`
          : doneLastWeek > 0
            ? `Last week you finished ${doneLastWeek}.`
            : "A good start. Keep ticking them off.",
      priority: 50,
      notify: true,
    });
  }
  if (overdue > 0) {
    add({
      id: `tasks-overdue:${data.today}`,
      domain: "tasks",
      tab: "todos",
      tone: "warning",
      title: `${plural(overdue, "task")} overdue`,
      detail: "Move the date or tick them off to clear the list.",
      priority: 58,
      notify: false,
    });
  }
  if (open === 0 && doneThisWeek > 0) {
    add({
      id: `tasks-clear:${weekStart}`,
      domain: "tasks",
      tab: "todos",
      tone: "positive",
      title: "Your task list is clear",
      detail: "Nothing left to do. Add what is next when you are ready.",
      priority: 44,
      notify: false,
    });
  }

  // ---- Gym and health ----
  const { thisWeek: gymWeek, goal, thisMonth: gymMonth, lastMonth: gymLast } = data.gym;
  if (goal > 0 && gymWeek >= goal) {
    add({
      id: `gym-goal:${weekStart}`,
      domain: "gym",
      tab: "gym",
      tone: "positive",
      title: "Weekly gym goal hit",
      detail: `${plural(gymWeek, "workout")} this week, against a goal of ${goal}.`,
      priority: 70,
      notify: true,
    });
  } else if (gymWeek > 0 && goal > 0) {
    add({
      id: `gym-week:${weekStart}`,
      domain: "gym",
      tab: "gym",
      tone: "info",
      title: `${gymWeek} of ${goal} workouts this week`,
      detail: `${plural(goal - gymWeek, "more session")} to hit your goal.`,
      priority: 38,
      notify: false,
    });
  }
  if (gymLast > 0 && gymMonth > gymLast) {
    add({
      id: `gym-month:${month}`,
      domain: "gym",
      tab: "gym",
      tone: "positive",
      title: "More workouts than all of last month",
      detail: `${gymMonth} so far this month, against ${gymLast} last month.`,
      priority: 60,
      notify: true,
    });
  }

  if (data.weight && Math.abs(data.weight.change) >= 0.3) {
    const up = data.weight.change > 0;
    add({
      id: `weight:${weekStart}`,
      domain: "health",
      tab: "health",
      tone: "info",
      title: `Weight is ${up ? "up" : "down"} ${Math.abs(data.weight.change).toFixed(1)} ${data.weightUnit}`,
      detail: `Over the last ${data.weight.days} days.`,
      priority: 48,
      notify: false,
    });
  }

  // ---- Streak ----
  const { streak } = data;
  if (streak.current >= 3 && streak.current === streak.best) {
    add({
      id: `streak-record:${streak.current}`,
      domain: "streak",
      tab: "todos",
      tone: "positive",
      title: `Your longest streak yet: ${streak.current} days`,
      detail: "Finishing a task or clocking in each day keeps it going.",
      priority: 85,
      notify: true,
    });
  } else if (streak.current >= 2) {
    add({
      id: `streak:${data.today}`,
      domain: "streak",
      tab: "todos",
      tone: "positive",
      title: `${streak.current} days in a row`,
      detail: `Your best is ${streak.best}. Do one thing today to keep it alive.`,
      priority: 42,
      notify: false,
    });
  }

  return out.sort((a, b) => b.priority - a.priority);
}

/** The best highlight worth pushing that has not been sent for this week or month yet. */
export function pickInsightToPush(insights: LifeInsight[], alreadySent: ReadonlySet<string>): LifeInsight | null {
  return insights.find((insight) => insight.notify && !alreadySent.has(insight.id)) ?? null;
}

const num = (value: unknown) => Number(value ?? 0);

export async function loadInsightData(
  ownerSub: string,
  timeZone: string,
  today: string = localTime(timeZone).date,
): Promise<InsightData> {
  const month = monthKeyOf(today);
  const monthStart = `${month}-01`;
  const previousStart = `${addMonths(month, -1)}-01`;
  const previousEnd = addDays(`${month}-01`, -1);
  const sameDayLastMonth = addDays(previousStart, Math.min(Number(today.slice(8, 10)), daysInMonthOf(addMonths(month, -1))) - 1);
  const yearAgo = `${addMonths(month, -12)}-01`;
  const weekStart = weekStartOf(today);
  const lastWeekStart = addDays(weekStart, -7);
  const twelveWeeksAgo = addDays(weekStart, -77);
  const weightFrom = addDays(today, -35);

  const [
    settings,
    moneyRows,
    workRows,
    spendRows,
    categoryRows,
    budgetRows,
    dayRows,
    taskRows,
    gymRows,
    weightRows,
    bills,
    streak,
  ] = await Promise.all([
    sql<{ currency: string; weight_unit: string; weekly_gym_goal: number }>(
      "select currency, weight_unit, weekly_gym_goal from user_settings where owner_sub = $1",
      [ownerSub],
    ),
    sql<{ month: string; income: string; expenses: string }>(
      `select to_char(tx_date, 'YYYY-MM') as month,
              coalesce(sum(amount) filter (where type = 'income'), 0) as income,
              coalesce(sum(amount) filter (where type = 'expense' and reimbursed_at is null), 0) as expenses
       from finance_transactions
       where owner_sub = $1 and is_sample = false and tx_date >= $2::date
       group by 1`,
      [ownerSub, yearAgo],
    ),
    sql<{ month: string; minutes: string; earnings: string }>(
      `select to_char((clock_in at time zone $2)::date, 'YYYY-MM') as month,
              coalesce(sum(duration_minutes), 0) as minutes, coalesce(sum(earnings), 0) as earnings
       from work_sessions
       where owner_sub = $1 and is_sample = false and clock_out is not null
         and (clock_in at time zone $2)::date >= $3::date
       group by 1`,
      [ownerSub, timeZone, yearAgo],
    ),
    sql<{ current: string; previous: string }>(
      `select coalesce(sum(amount) filter (where tx_date >= $2::date and tx_date <= $3::date), 0) as current,
              coalesce(sum(amount) filter (where tx_date >= $4::date and tx_date <= $5::date), 0) as previous
       from finance_transactions
       where owner_sub = $1 and type = 'expense' and reimbursed_at is null and is_sample = false
         and tx_date >= $4::date`,
      [ownerSub, monthStart, today, previousStart, sameDayLastMonth],
    ),
    sql<{ category: string; amount: string }>(
      `select category, sum(amount) as amount
       from finance_transactions
       where owner_sub = $1 and type = 'expense' and reimbursed_at is null and is_sample = false
         and tx_date >= $2::date and tx_date <= $3::date
       group by category order by sum(amount) desc`,
      [ownerSub, monthStart, today],
    ),
    sql<{ category: string; monthly_limit: string }>(
      "select category, monthly_limit from finance_budgets where owner_sub = $1 and is_sample = false",
      [ownerSub],
    ),
    sql<{ date: string; minutes: string }>(
      `select to_char((clock_in at time zone $2)::date, 'YYYY-MM-DD') as date,
              coalesce(sum(duration_minutes), 0) as minutes
       from work_sessions
       where owner_sub = $1 and is_sample = false and clock_out is not null
         and (clock_in at time zone $2)::date >= $3::date
       group by 1`,
      [ownerSub, timeZone, twelveWeeksAgo],
    ),
    sql<{ this_week: string; last_week: string; overdue: string; open: string }>(
      `select
         count(*) filter (where completed_at is not null and (completed_at at time zone $2)::date >= $3::date) as this_week,
         count(*) filter (where completed_at is not null and (completed_at at time zone $2)::date >= $4::date
                            and (completed_at at time zone $2)::date < $3::date) as last_week,
         count(*) filter (where completed_at is null and due_date < $5::date) as overdue,
         count(*) filter (where completed_at is null and (due_date is null or due_date <= $5::date)) as open
       from todos where owner_sub = $1 and is_sample = false`,
      [ownerSub, timeZone, weekStart, lastWeekStart, today],
    ),
    sql<{ this_week: string; this_month: string; last_month: string }>(
      `select
         count(*) filter (where workout_date >= $2::date) as this_week,
         count(*) filter (where workout_date >= $3::date) as this_month,
         count(*) filter (where workout_date >= $4::date and workout_date <= $5::date) as last_month
       from workout_logs where owner_sub = $1 and is_sample = false and workout_date >= $4::date`,
      [ownerSub, weekStart, monthStart, previousStart, previousEnd],
    ),
    sql<{ log_date: string; weight: string }>(
      `select to_char(log_date, 'YYYY-MM-DD') as log_date, weight
       from body_metrics
       where owner_sub = $1 and is_sample = false and log_date >= $2::date and weight > 0
       order by log_date asc`,
      [ownerSub, weightFrom],
    ),
    listBills(ownerSub),
    loadStreak(ownerSub, timeZone, today),
  ]);

  const monthMap = new Map<string, MonthTotals>();
  const slot = (key: string) => {
    const existing = monthMap.get(key);
    if (existing) return existing;
    const created: MonthTotals = { month: key, income: 0, expenses: 0, minutes: 0, earnings: 0 };
    monthMap.set(key, created);
    return created;
  };
  for (const row of moneyRows) {
    const entry = slot(row.month);
    entry.income = num(row.income);
    entry.expenses = num(row.expenses);
  }
  for (const row of workRows) {
    const entry = slot(row.month);
    entry.minutes = num(row.minutes);
    entry.earnings = num(row.earnings);
  }

  const categories = categoryRows.map((r) => ({ category: r.category, amount: num(r.amount) }));
  const spentBy = new Map(categories.map((c) => [c.category, c.amount]));

  const [task] = taskRows;
  const [gym] = gymRows;
  const weightFirst = weightRows[0];
  const weightLast = weightRows[weightRows.length - 1];
  const weightSpanDays =
    weightFirst && weightLast
      ? Math.round(
          (new Date(`${weightLast.log_date}T00:00:00Z`).getTime() -
            new Date(`${weightFirst.log_date}T00:00:00Z`).getTime()) /
            86_400_000,
        )
      : 0;

  return {
    today,
    currency: (["GBP", "USD", "EUR"].includes(settings[0]?.currency ?? "") ? settings[0].currency : "GBP") as CurrencyCode,
    weightUnit: settings[0]?.weight_unit ?? "kg",
    months: [...monthMap.values()],
    spendToDate: { current: num(spendRows[0]?.current), previous: num(spendRows[0]?.previous) },
    categories,
    budgets: budgetRows.map((b) => ({
      category: b.category,
      limit: num(b.monthly_limit),
      spent: spentBy.get(b.category) ?? 0,
    })),
    workDays: dayRows.map((r) => ({ date: r.date, minutes: num(r.minutes) })),
    tasks: {
      doneThisWeek: num(task?.this_week),
      doneLastWeek: num(task?.last_week),
      overdue: num(task?.overdue),
      open: num(task?.open),
    },
    gym: {
      thisWeek: num(gym?.this_week),
      goal: num(settings[0]?.weekly_gym_goal),
      thisMonth: num(gym?.this_month),
      lastMonth: num(gym?.last_month),
    },
    weight:
      weightSpanDays >= 14 && weightFirst && weightLast
        ? { change: num(weightLast.weight) - num(weightFirst.weight), days: weightSpanDays }
        : null,
    bills: bills
      .filter((b) => b.enabled && b.nextDate >= today && b.nextDate <= addDays(today, 7))
      .map((b) => ({ name: b.name, amount: b.amount, date: b.nextDate })),
    streak,
  };
}

export async function loadLifeInsights(ownerSub: string): Promise<{ insights: LifeInsight[]; streak: Streak }> {
  const { timeZone } = await loadReminderSettings(ownerSub);
  const data = await loadInsightData(ownerSub, timeZone);
  return { insights: buildInsights(data), streak: data.streak };
}

