import { formatWeight } from "@/lib/format";
import type { WeightUnit } from "@/lib/types";

/** Rough energy in one kilogram of body weight. A planning estimate, not a measurement. */
export const KCAL_PER_KG = 7700;
export const STEADY_KG_PER_WEEK = 0.25;
export const FASTER_KG_PER_WEEK = 0.5;
const LB_PER_KG = 2.2046226218;
const HOLD_KG = 0.3;
const NUDGE_KCAL = 175;
const MIN_LOGGED_DAYS = 7;
const LOOKBACK_DAYS = 21;
const MIN_TREND_DAYS = 12;

export type GainPace = "steady" | "faster";
export type WeightDirection = "gain" | "lose" | "hold" | "unknown";

export interface WeightPlan {
  pace: GainPace;
  pacePerWeek: number;
  currentWeight: number | null;
  idealWeight: number;
  gap: number | null;
  direction: WeightDirection;
  weeksRemaining: number | null;
  surplusPerDay: number;
  loggedDays: number;
  averageIntake: number | null;
  calorieTarget: number | null;
  nudgeKcal: number;
  proteinTarget: number;
  proteinLow: number;
  proteinHigh: number;
  headline: string;
  intakeNote: string;
  nudgeNote: string | null;
  proteinNote: string;
}

export function paceKgPerWeek(pace: GainPace): number {
  return pace === "faster" ? FASTER_KG_PER_WEEK : STEADY_KG_PER_WEEK;
}

export function pacePerWeekInUnit(pace: GainPace, unit: WeightUnit): number {
  const kg = paceKgPerWeek(pace);
  return unit === "lbs" ? round1(kg * LB_PER_KG) : kg;
}

export function buildWeightPlan(input: {
  unit: WeightUnit;
  currentWeight: number | null;
  idealWeight: number;
  pace: GainPace;
  today: string;
  meals: { logDate: string; calories: number }[];
  metrics: { logDate: string; weight: number }[];
}): WeightPlan {
  const { unit, idealWeight, pace, today } = input;
  const current = input.currentWeight;
  const paceKg = paceKgPerWeek(pace);
  const paceShown = pacePerWeekInUnit(pace, unit);
  const paceText = `${formatPaceAmount(paceShown)} ${unit} a week`;

  const basisKg =
    current != null ? toKg(current, unit) : toKg(idealWeight, unit);
  const proteinLow = Math.round(basisKg * 1.6);
  const proteinHigh = Math.round(basisKg * 2.2);
  const proteinTarget = Math.round(basisKg * 1.8);

  let direction: WeightDirection = "unknown";
  let gap: number | null = null;
  let weeksRemaining: number | null = null;
  let surplusPerDay = 0;

  if (current != null) {
    gap = round1(idealWeight - current);
    const gapKg = toKg(idealWeight, unit) - toKg(current, unit);
    if (Math.abs(gapKg) < HOLD_KG) {
      direction = "hold";
    } else if (gapKg > 0) {
      direction = "gain";
      weeksRemaining = Math.abs(gapKg) / paceKg;
      surplusPerDay = Math.round((paceKg * KCAL_PER_KG) / 7);
    } else {
      direction = "lose";
      weeksRemaining = Math.abs(gapKg) / paceKg;
      surplusPerDay = -Math.round((paceKg * KCAL_PER_KG) / 7);
    }
  }

  const logged = intakeOverRecentDays(input.meals, today);
  const trend = trendNudge(input.metrics, unit, direction, paceKg);
  const nudgeKcal = trend.nudgeKcal;

  let calorieTarget: number | null = null;
  let averageIntake: number | null = null;
  if (logged.days >= MIN_LOGGED_DAYS) {
    averageIntake = Math.round(logged.total / logged.days);
    const raw = averageIntake + surplusPerDay + nudgeKcal;
    calorieTarget = Math.min(6000, Math.max(1200, raw));
  }

  const headline = headlineFor({
    direction,
    gap,
    unit,
    idealWeight,
    weeksRemaining,
    paceText,
  });

  const intakeNote = intakeNoteFor({
    direction,
    surplusPerDay,
    calorieTarget,
    averageIntake,
    loggedDays: logged.days,
  });

  return {
    pace,
    pacePerWeek: paceShown,
    currentWeight: current,
    idealWeight,
    gap,
    direction,
    weeksRemaining,
    surplusPerDay,
    loggedDays: logged.days,
    averageIntake,
    calorieTarget,
    nudgeKcal,
    proteinTarget,
    proteinLow,
    proteinHigh,
    headline,
    intakeNote,
    nudgeNote: calorieTarget != null ? trend.note : null,
    proteinNote: `Protein ${proteinTarget}g, from ${proteinLow}–${proteinHigh}g at 1.6–2.2g per kg.`,
  };
}

function headlineFor(input: {
  direction: WeightDirection;
  gap: number | null;
  unit: WeightUnit;
  idealWeight: number;
  weeksRemaining: number | null;
  paceText: string;
}): string {
  if (input.direction === "unknown" || input.gap == null) {
    return `Log a weigh-in to map the path to ${formatWeight(input.idealWeight, input.unit)}.`;
  }
  if (input.direction === "hold") return "You're at your ideal weight.";
  const verb = input.direction === "gain" ? "to gain" : "to lose";
  const weeks =
    input.weeksRemaining == null ? "" : `, about ${formatWeeks(input.weeksRemaining)} at ${input.paceText}`;
  return `${formatWeight(Math.abs(input.gap), input.unit)} ${verb}${weeks}.`;
}

function intakeNoteFor(input: {
  direction: WeightDirection;
  surplusPerDay: number;
  calorieTarget: number | null;
  averageIntake: number | null;
  loggedDays: number;
}): string {
  if (input.calorieTarget != null && input.averageIntake != null) {
    return `Daily target ${input.calorieTarget.toLocaleString("en-GB")} kcal, from an average of ${input.averageIntake.toLocaleString("en-GB")} kcal over ${input.loggedDays} logged days.`;
  }
  if (input.direction === "unknown") {
    return "The daily calories follow once there is a weigh-in and a week of meals.";
  }
  if (input.direction === "hold") {
    return "Log a week of meals and the daily target will match what you have been eating.";
  }
  const more = input.surplusPerDay > 0;
  return `About ${Math.abs(input.surplusPerDay)} kcal ${more ? "more" : "less"} than a normal day. A week of logged meals turns this into a daily target.`;
}

function trendNudge(
  metrics: { logDate: string; weight: number }[],
  unit: WeightUnit,
  direction: WeightDirection,
  paceKg: number,
): { nudgeKcal: number; note: string | null } {
  if (direction === "hold" || direction === "unknown") return { nudgeKcal: 0, note: null };
  const sorted = [...metrics].sort((a, b) => a.logDate.localeCompare(b.logDate));
  const latest = sorted[sorted.length - 1];
  if (!latest) return { nudgeKcal: 0, note: null };
  const earlier = [...sorted]
    .reverse()
    .find((metric) => daysBetween(metric.logDate, latest.logDate) >= MIN_TREND_DAYS);
  if (!earlier || earlier.logDate === latest.logDate) return { nudgeKcal: 0, note: null };

  const days = daysBetween(earlier.logDate, latest.logDate);
  const actualPerWeek =
    ((toKg(latest.weight, unit) - toKg(earlier.weight, unit)) / days) * 7;
  const desiredPerWeek = direction === "gain" ? paceKg : -paceKg;
  const ratio = actualPerWeek / desiredPerWeek;
  const paceText = `${formatPaceAmount(unit === "lbs" ? round1(paceKg * LB_PER_KG) : paceKg)} ${unit}`;

  if (ratio < 0.4) {
    const nudge = direction === "gain" ? NUDGE_KCAL : -NUDGE_KCAL;
    const note =
      direction === "gain"
        ? `The trend is behind ${paceText} a week, so this target is ${NUDGE_KCAL} kcal higher.`
        : `Weight is not coming down at ${paceText} a week, so this target is ${NUDGE_KCAL} kcal lower.`;
    return { nudgeKcal: nudge, note };
  }
  if (ratio > 1.4) {
    const nudge = direction === "gain" ? -NUDGE_KCAL : NUDGE_KCAL;
    const note =
      direction === "gain"
        ? `Weight is climbing faster than ${paceText} a week, so this target is ${NUDGE_KCAL} kcal lower.`
        : `Weight is dropping faster than ${paceText} a week, so this target is ${NUDGE_KCAL} kcal higher.`;
    return { nudgeKcal: nudge, note };
  }
  return { nudgeKcal: 0, note: null };
}

function intakeOverRecentDays(
  meals: { logDate: string; calories: number }[],
  today: string,
): { days: number; total: number } {
  const start = shiftIso(today, -(LOOKBACK_DAYS - 1));
  const byDay = new Map<string, number>();
  for (const meal of meals) {
    if (meal.logDate < start || meal.logDate > today) continue;
    byDay.set(meal.logDate, (byDay.get(meal.logDate) ?? 0) + meal.calories);
  }
  let total = 0;
  for (const calories of byDay.values()) {
    if (calories > 0) total += calories;
  }
  return { days: [...byDay.values()].filter((calories) => calories > 0).length, total };
}

function toKg(weight: number, unit: WeightUnit): number {
  return unit === "lbs" ? weight / LB_PER_KG : weight;
}

function daysBetween(earlier: string, later: string): number {
  return Math.round((isoUtc(later) - isoUtc(earlier)) / 86_400_000);
}

function shiftIso(iso: string, days: number): string {
  const date = new Date(isoUtc(iso));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isoUtc(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

function formatWeeks(weeks: number): string {
  const nearest = Math.round(weeks);
  const text =
    Math.abs(weeks - nearest) < 0.05 ? String(nearest) : (Math.round(weeks * 10) / 10).toFixed(1);
  return `${text} ${text === "1" ? "week" : "weeks"}`;
}

export function formatPaceAmount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toFixed(2).replace(/0$/, "").replace(/\.0$/, "");
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
