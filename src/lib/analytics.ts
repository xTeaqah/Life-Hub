import type {
  BodyMetric,
  HubSnapshot,
  Supplement,
  WorkoutRoutine,
  WorkSession,
} from "./types";
import { daysAgoISO, formatShortDate, startOfMonthISO, startOfWeekISO } from "./format";
import { buildWeightPlan, type WeightPlan } from "./weight-plan";

export interface BudgetSummary {
  id: string;
  category: string;
  monthlyLimit: number;
  spent: number;
  remaining: number;
  percentUsed: number;
  status: "healthy" | "watch" | "over";
}

export interface ExercisePoint {
  date: string;
  label: string;
  maxWeight: number;
  estimated1rm: number;
  volume: number;
}

export interface ExercisePR {
  exerciseName: string;
  bestWeight: number;
  bestReps: number;
  estimated1rm: number;
  date: string;
}

export interface SupplementWithStatus extends Supplement {
  takenToday: boolean;
  streak: number;
}

export interface SmartInsight {
  id: string;
  domain: "work" | "finances" | "gym" | "health";
  tone: "positive" | "warning" | "info";
  title: string;
  detail: string;
}

export interface HubAnalytics {
  activeSession: WorkSession | null;
  work: {
    todayMinutes: number;
    todayEarnings: number;
    weekMinutes: number;
    weekEarnings: number;
    monthMinutes: number;
    monthGrossEarnings: number;
    monthWorkExpenses: number;
    monthNetProfit: number;
    estimatedTaxReserve: number;
    avgHourlyRate: number;
    dailyEarningsSeries: { date: string; label: string; earnings: number; hours: number }[];
    clientBreakdown: { client: string; earnings: number; hours: number }[];
  };
  finances: {
    monthIncome: number;
    monthWorkIncome: number;
    monthOtherIncome: number;
    monthExpenses: number;
    monthPersonalExpenses: number;
    monthWorkExpenses: number;
    monthNetCashFlow: number;
    savingsRatePercent: number;
    totalWealth: number;
    totalWealthTarget: number;
    taxDeductibleMonth: number;
    budgets: BudgetSummary[];
    overBudgetCount: number;
    categorySpend: { category: string; amount: number }[];
    dailyCashflowSeries: { date: string; label: string; income: number; expense: number }[];
  };
  gym: {
    workoutsThisWeek: number;
    totalWorkouts: number;
    weekVolume: number;
    lastWorkoutDate: string | null;
    nextRoutine: WorkoutRoutine | null;
    exerciseNames: string[];
    exerciseSeriesMap: Record<string, ExercisePoint[]>;
    personalRecords: ExercisePR[];
    lastSessionByExercise: Record<string, { weight: number; reps: number; date: string }>;
    weeklyVolumeSeries: { label: string; volume: number; sessions: number }[];
    workoutDateSet: Set<string>;
  };
  health: {
    latestMetric: BodyMetric | null;
    rolling7dWeight: number | null;
    weightDelta14d: number | null;
    weightDeltaTotal: number | null;
    weightTrendSeries: {
      date: string;
      label: string;
      weight: number;
      trend: number;
      trained: boolean;
    }[];
    todayCalories: number;
    todayProtein: number;
    todayCarbs: number;
    todayFat: number;
    avgSleep7d: number | null;
    avgWater7d: number | null;
    proteinHitDays7d: number;
    calorieHitDays7d: number;
    weekAvgCalories: number;
    weekAvgProtein: number;
    dailyNutritionSeries: {
      date: string;
      label: string;
      calories: number;
      protein: number;
      calorieGoal: number;
      proteinGoal: number;
      calorieHit: boolean;
      proteinHit: boolean;
    }[];
    supplementsWithStatus: SupplementWithStatus[];
    supplementsTakenToday: number;
    supplementsTotal: number;
    weightPlan: WeightPlan;
  };
  momentumScore: number;
  insights: SmartInsight[];
}

export function computeHubAnalytics(snapshot: HubSnapshot): HubAnalytics {
  const { settings, today } = snapshot;
  const baseDate = parseLocalDate(today);
  const weekStart = startOfWeekISO(baseDate);
  const monthStart = startOfMonthISO(baseDate);

  // ---------------- WORK ----------------
  const activeSession = snapshot.workSessions.find((s) => s.clockOut === null) ?? null;
  const completedSessions = snapshot.workSessions.filter((s) => s.clockOut !== null);

  let todayMinutes = 0;
  let todayEarnings = 0;
  let weekMinutes = 0;
  let weekEarnings = 0;
  let monthMinutes = 0;
  let monthGrossEarnings = 0;

  const earningsByDate = new Map<string, { earnings: number; minutes: number }>();
  const clientMap = new Map<string, { earnings: number; minutes: number }>();

  for (const s of completedSessions) {
    const d = s.clockIn.slice(0, 10);
    if (d === today) {
      todayMinutes += s.durationMinutes;
      todayEarnings += s.earnings;
    }
    if (d >= weekStart) {
      weekMinutes += s.durationMinutes;
      weekEarnings += s.earnings;
    }
    if (d >= monthStart) {
      monthMinutes += s.durationMinutes;
      monthGrossEarnings += s.earnings;
      const prevClient = clientMap.get(s.client) ?? { earnings: 0, minutes: 0 };
      prevClient.earnings += s.earnings;
      prevClient.minutes += s.durationMinutes;
      clientMap.set(s.client, prevClient);
    }
    const prevDay = earningsByDate.get(d) ?? { earnings: 0, minutes: 0 };
    prevDay.earnings += s.earnings;
    prevDay.minutes += s.durationMinutes;
    earningsByDate.set(d, prevDay);
  }

  const dailyEarningsSeries = Array.from({ length: 14 }, (_, idx) => {
    const date = daysAgoISO(13 - idx, baseDate);
    const entry = earningsByDate.get(date) ?? { earnings: 0, minutes: 0 };
    return {
      date,
      label: formatShortDate(date),
      earnings: Math.round(entry.earnings * 100) / 100,
      hours: Math.round((entry.minutes / 60) * 10) / 10,
    };
  });

  const clientBreakdown = Array.from(clientMap.entries())
    .map(([client, v]) => ({
      client,
      earnings: Math.round(v.earnings * 100) / 100,
      hours: Math.round((v.minutes / 60) * 10) / 10,
    }))
    .sort((a, b) => b.earnings - a.earnings);

  // ---------------- FINANCES ----------------
  let monthIncome = 0;
  let monthWorkIncome = 0;
  let monthOtherIncome = 0;
  let monthExpenses = 0;
  let monthPersonalExpenses = 0;
  let monthWorkExpenses = 0;
  let taxDeductibleMonth = 0;

  const spendByCategory = new Map<string, number>();
  const cashflowByDate = new Map<string, { income: number; expense: number }>();

  for (const tx of snapshot.transactions) {
    if (tx.type === "expense" && tx.reimbursedAt) continue;
    const entry = cashflowByDate.get(tx.txDate) ?? { income: 0, expense: 0 };
    if (tx.type === "income") entry.income += tx.amount;
    else entry.expense += tx.amount;
    cashflowByDate.set(tx.txDate, entry);

    if (tx.txDate >= monthStart) {
      if (tx.type === "income") {
        monthIncome += tx.amount;
        if (tx.source === "work_session" || tx.countsTowardOwed) monthWorkIncome += tx.amount;
        else monthOtherIncome += tx.amount;
      } else {
        monthExpenses += tx.amount;
        if (tx.source === "work_expense") monthWorkExpenses += tx.amount;
        else monthPersonalExpenses += tx.amount;
        if (tx.taxDeductible) taxDeductibleMonth += tx.amount;
        spendByCategory.set(
          tx.category,
          (spendByCategory.get(tx.category) ?? 0) + tx.amount,
        );
      }
    }
  }

  const monthNetProfit = Math.max(0, monthGrossEarnings - monthWorkExpenses);
  const estimatedTaxReserve =
    Math.round(monthNetProfit * (settings.taxRatePercent / 100) * 100) / 100;
  const avgHourlyRate =
    monthMinutes > 0
      ? Math.round((monthGrossEarnings / (monthMinutes / 60)) * 100) / 100
      : settings.defaultHourlyRate;

  const monthNetCashFlow = monthIncome - monthExpenses;
  const savingsRatePercent =
    monthIncome > 0
      ? Math.round(((monthIncome - monthExpenses) / monthIncome) * 100)
      : 0;

  const totalWealth = snapshot.wealthGoals.reduce((a, g) => a + g.currentAmount, 0);
  const totalWealthTarget = snapshot.wealthGoals.reduce((a, g) => a + g.targetAmount, 0);

  const budgets: BudgetSummary[] = snapshot.budgets.map((b) => {
    const spent = Math.round((spendByCategory.get(b.category) ?? 0) * 100) / 100;
    const remaining = Math.round((b.monthlyLimit - spent) * 100) / 100;
    const percentUsed =
      b.monthlyLimit > 0 ? Math.round((spent / b.monthlyLimit) * 100) : 0;
    const status: BudgetSummary["status"] =
      percentUsed >= 100 ? "over" : percentUsed >= 80 ? "watch" : "healthy";
    return {
      id: b.id,
      category: b.category,
      monthlyLimit: b.monthlyLimit,
      spent,
      remaining,
      percentUsed,
      status,
    };
  });

  const overBudgetCount = budgets.filter((b) => b.status === "over").length;

  const categorySpend = Array.from(spendByCategory.entries())
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount * 100) / 100,
    }))
    .sort((a, b) => b.amount - a.amount);

  const dailyCashflowSeries = Array.from({ length: 14 }, (_, idx) => {
    const date = daysAgoISO(13 - idx, baseDate);
    const entry = cashflowByDate.get(date) ?? { income: 0, expense: 0 };
    return {
      date,
      label: formatShortDate(date),
      income: Math.round(entry.income * 100) / 100,
      expense: Math.round(entry.expense * 100) / 100,
    };
  });

  // ---------------- GYM ----------------
  const workoutsChrono = [...snapshot.workouts].sort((a, b) =>
    a.workoutDate.localeCompare(b.workoutDate),
  );
  const workoutDateSet = new Set(snapshot.workouts.map((w) => w.workoutDate));

  const workoutsThisWeek = snapshot.workouts.filter(
    (w) => w.workoutDate >= weekStart,
  ).length;
  const weekVolume = snapshot.workouts
    .filter((w) => w.workoutDate >= weekStart)
    .reduce((acc, w) => acc + w.totalVolume, 0);
  const lastWorkoutDate = snapshot.workouts[0]?.workoutDate ?? null;

  let nextRoutine: WorkoutRoutine | null = snapshot.routines[0] ?? null;
  if (snapshot.routines.length > 0 && snapshot.workouts.length > 0) {
    const lastRoutineId = snapshot.workouts[0].routineId;
    const idx = snapshot.routines.findIndex((r) => r.id === lastRoutineId);
    if (idx >= 0) {
      nextRoutine = snapshot.routines[(idx + 1) % snapshot.routines.length];
    }
  }

  const exerciseSeriesMap: Record<string, ExercisePoint[]> = {};
  const prMap = new Map<string, ExercisePR>();
  const lastSessionByExercise: Record<
    string,
    { weight: number; reps: number; date: string }
  > = {};

  for (const w of workoutsChrono) {
    const perExercise = new Map<
      string,
      { maxWeight: number; best1rm: number; bestReps: number; volume: number }
    >();
    for (const set of w.sets) {
      const curr = perExercise.get(set.exerciseName) ?? {
        maxWeight: 0,
        best1rm: 0,
        bestReps: 0,
        volume: 0,
      };
      curr.volume += set.weight * set.reps;
      if (set.weight > curr.maxWeight) curr.maxWeight = set.weight;
      if (set.estimated1rm >= curr.best1rm) {
        curr.best1rm = set.estimated1rm;
        curr.bestReps = set.reps;
      }
      perExercise.set(set.exerciseName, curr);

      const prevPr = prMap.get(set.exerciseName);
      if (!prevPr || set.estimated1rm > prevPr.estimated1rm) {
        prMap.set(set.exerciseName, {
          exerciseName: set.exerciseName,
          bestWeight: set.weight,
          bestReps: set.reps,
          estimated1rm: set.estimated1rm,
          date: w.workoutDate,
        });
      }
    }

    for (const [exerciseName, stats] of perExercise.entries()) {
      exerciseSeriesMap[exerciseName] ??= [];
      exerciseSeriesMap[exerciseName].push({
        date: w.workoutDate,
        label: formatShortDate(w.workoutDate),
        maxWeight: stats.maxWeight,
        estimated1rm: stats.best1rm,
        volume: Math.round(stats.volume),
      });
      lastSessionByExercise[exerciseName] = {
        weight: stats.maxWeight,
        reps: stats.bestReps,
        date: w.workoutDate,
      };
    }
  }

  const exerciseNames = Object.keys(exerciseSeriesMap).sort();
  const personalRecords = Array.from(prMap.values()).sort(
    (a, b) => b.estimated1rm - a.estimated1rm,
  );

  // Weekly training volume over last 4 weeks
  const weeklyVolumeSeries = Array.from({ length: 4 }, (_, idx) => {
    const weeksBack = 3 - idx;
    const endIso = daysAgoISO(weeksBack * 7, baseDate);
    const startIso = daysAgoISO(weeksBack * 7 + 6, baseDate);
    const matches = snapshot.workouts.filter(
      (w) => w.workoutDate >= startIso && w.workoutDate <= endIso,
    );
    return {
      label: weeksBack === 0 ? "This wk" : `${weeksBack}w ago`,
      volume: Math.round(matches.reduce((a, w) => a + w.totalVolume, 0)),
      sessions: matches.length,
    };
  });

  // ---------------- PHYSICAL HEALTH ----------------
  const metricsChrono = [...snapshot.bodyMetrics].sort((a, b) =>
    a.logDate.localeCompare(b.logDate),
  );
  const latestMetric = snapshot.bodyMetrics[0] ?? null;

  const weightTrendSeries = metricsChrono.map((m, idx) => {
    const window = metricsChrono.slice(Math.max(0, idx - 6), idx + 1);
    const avg = window.reduce((a, x) => a + x.weight, 0) / window.length;
    return {
      date: m.logDate,
      label: formatShortDate(m.logDate),
      weight: m.weight,
      trend: Math.round(avg * 100) / 100,
      trained: workoutDateSet.has(m.logDate),
    };
  });

  const rolling7dWeight =
    weightTrendSeries.length > 0
      ? weightTrendSeries[weightTrendSeries.length - 1].trend
      : null;

  const fourteenDaysAgo = daysAgoISO(14, baseDate);
  const metricNear14d = metricsChrono.find((m) => m.logDate >= fourteenDaysAgo) ?? null;
  const weightDelta14d =
    latestMetric && metricNear14d && latestMetric.id !== metricNear14d.id
      ? Math.round((latestMetric.weight - metricNear14d.weight) * 10) / 10
      : null;

  const weightDeltaTotal =
    metricsChrono.length >= 2
      ? Math.round(
          (metricsChrono[metricsChrono.length - 1].weight - metricsChrono[0].weight) * 10,
        ) / 10
      : null;

  const last7Metrics = snapshot.bodyMetrics.slice(0, 7);
  const sleepEntries = last7Metrics.filter((m) => m.sleepHours !== null);
  const avgSleep7d =
    sleepEntries.length > 0
      ? Math.round(
          (sleepEntries.reduce((a, m) => a + (m.sleepHours ?? 0), 0) /
            sleepEntries.length) *
            10,
        ) / 10
      : null;

  const waterEntries = last7Metrics.filter((m) => m.waterLiters !== null);
  const avgWater7d =
    waterEntries.length > 0
      ? Math.round(
          (waterEntries.reduce((a, m) => a + (m.waterLiters ?? 0), 0) /
            waterEntries.length) *
            10,
        ) / 10
      : null;

  const todayMeals = snapshot.meals.filter((m) => m.logDate === today);
  const todayCalories = todayMeals.reduce((a, m) => a + m.calories, 0);
  const todayProtein = todayMeals.reduce((a, m) => a + m.protein, 0);
  const todayCarbs = todayMeals.reduce((a, m) => a + m.carbs, 0);
  const todayFat = todayMeals.reduce((a, m) => a + m.fat, 0);

  const weightPlan = buildWeightPlan({
    unit: settings.weightUnit,
    currentWeight: latestMetric?.weight ?? null,
    idealWeight: settings.targetWeight,
    pace: settings.gainPace,
    today,
    meals: snapshot.meals.map((meal) => ({ logDate: meal.logDate, calories: meal.calories })),
    metrics: snapshot.bodyMetrics.map((metric) => ({
      logDate: metric.logDate,
      weight: metric.weight,
    })),
  });

  const calorieGoalForHits = weightPlan.calorieTarget ?? settings.calorieGoal;
  const dailyNutritionSeries = [];
  let proteinHitDays7d = 0;
  let calorieHitDays7d = 0;
  let weekCalSum = 0;
  let weekProSum = 0;
  for (let i = 6; i >= 0; i--) {
    const d = daysAgoISO(i, baseDate);
    const dayMeals = snapshot.meals.filter((m) => m.logDate === d);
    const calories = dayMeals.reduce((a, m) => a + m.calories, 0);
    const protein = dayMeals.reduce((a, m) => a + m.protein, 0);
    const calorieHit = calorieGoalForHits > 0 && calories >= calorieGoalForHits * 0.85 && calories <= calorieGoalForHits * 1.15;
    const proteinHit = protein >= weightPlan.proteinTarget * 0.85;
    if (proteinHit) proteinHitDays7d++;
    if (calorieHit) calorieHitDays7d++;
    weekCalSum += calories;
    weekProSum += protein;
    dailyNutritionSeries.push({
      date: d,
      label: i === 0 ? "Today" : i === 1 ? "Yday" : formatShortDate(d),
      calories,
      protein,
      calorieGoal: calorieGoalForHits,
      proteinGoal: weightPlan.proteinTarget,
      calorieHit,
      proteinHit,
    });
  }
  const weekAvgCalories = Math.round(weekCalSum / 7);
  const weekAvgProtein = Math.round(weekProSum / 7);

  // Supplements & streaks
  const takenDatesBySupp = new Map<string, Set<string>>();
  for (const log of snapshot.supplementLogs) {
    if (!log.taken) continue;
    const set = takenDatesBySupp.get(log.supplementId) ?? new Set<string>();
    set.add(log.logDate);
    takenDatesBySupp.set(log.supplementId, set);
  }

  const supplementsWithStatus: SupplementWithStatus[] = snapshot.supplements.map(
    (sup) => {
      const dates = takenDatesBySupp.get(sup.id) ?? new Set<string>();
      const takenToday = dates.has(today);
      let streak = 0;
      let offset = takenToday ? 0 : 1;
      while (dates.has(daysAgoISO(offset, baseDate))) {
        streak++;
        offset++;
      }
      return { ...sup, takenToday, streak };
    },
  );

  const supplementsTakenToday = supplementsWithStatus.filter((s) => s.takenToday).length;
  const supplementsTotal = supplementsWithStatus.length;

  // ---------------- MOMENTUM SCORE (0 - 100) ----------------
  const workScore = Math.min(
    25,
    Math.round(
      ((weekMinutes / 60) / Math.max(1, settings.weeklyWorkHoursGoal)) * 25,
    ),
  );
  const gymScore = Math.min(
    25,
    Math.round((workoutsThisWeek / Math.max(1, settings.weeklyGymGoal)) * 25),
  );
  const proteinScore = Math.min(
    25,
    Math.round((todayProtein / Math.max(1, settings.proteinGoal)) * 25),
  );
  const suppScore =
    supplementsTotal > 0
      ? Math.round((supplementsTakenToday / supplementsTotal) * 25)
      : 20;
  const momentumScore = Math.min(100, workScore + gymScore + proteinScore + suppScore);

  // ---------------- SMART CROSS-DOMAIN INSIGHTS ----------------
  const insights: SmartInsight[] = [];

  if (monthGrossEarnings > 0) {
    insights.push({
      id: "tax-reserve",
      domain: "work",
      tone: "info",
      title: `Set aside ${settings.taxRatePercent}% tax reserve`,
      detail: `From this month's self-employed net profit, keep ${Math.round(estimatedTaxReserve).toLocaleString()} in your tax pot (${Math.round(taxDeductibleMonth).toLocaleString()} deductible expenses logged).`,
    });
  }

  if (monthIncome > 0) {
    insights.push({
      id: "savings-rate",
      domain: "finances",
      tone: savingsRatePercent >= 25 ? "positive" : "warning",
      title:
        savingsRatePercent >= 25
          ? `Strong ${savingsRatePercent}% savings rate this month`
          : `Savings rate is ${savingsRatePercent}% this month`,
      detail:
        savingsRatePercent >= 25
          ? "You're retaining a healthy share of your work income to compound into wealth goals."
          : "Trim top discretionary budgets or boost billable hours to push past a 25% wealth-building rate.",
    });
  }

  const tightBudget = budgets.find((b) => b.status === "over" || b.status === "watch");
  if (tightBudget) {
    insights.push({
      id: "budget-watch",
      domain: "finances",
      tone: "warning",
      title: `${tightBudget.category} budget is at ${tightBudget.percentUsed}%`,
      detail:
        tightBudget.remaining < 0
          ? `Over monthly limit by ${Math.abs(tightBudget.remaining).toFixed(0)}.`
          : `${tightBudget.remaining.toFixed(0)} remaining for the rest of the month.`,
    });
  }

  if (nextRoutine) {
    insights.push({
      id: "gym-next",
      domain: "gym",
      tone: "positive",
      title: `Next session: ${nextRoutine.name}`,
      detail: `${workoutsThisWeek} of ${settings.weeklyGymGoal} weekly workouts completed${avgSleep7d ? ` • averaging ${avgSleep7d}h sleep` : ""}.`,
    });
  }

  if (latestMetric && weightDelta14d !== null) {
    const sign = weightDelta14d > 0 ? "+" : "";
    insights.push({
      id: "health-weight",
      domain: "health",
      tone: "info",
      title: `Weight trend: ${sign}${weightDelta14d} ${settings.weightUnit} (14d)`,
      detail: `${weightPlan.headline} ${Math.max(0, weightPlan.proteinTarget - todayProtein)}g protein left today.`,
    });
  }

  return {
    activeSession,
    work: {
      todayMinutes,
      todayEarnings,
      weekMinutes,
      weekEarnings,
      monthMinutes,
      monthGrossEarnings,
      monthWorkExpenses,
      monthNetProfit,
      estimatedTaxReserve,
      avgHourlyRate,
      dailyEarningsSeries,
      clientBreakdown,
    },
    finances: {
      monthIncome,
      monthWorkIncome,
      monthOtherIncome,
      monthExpenses,
      monthPersonalExpenses,
      monthWorkExpenses,
      monthNetCashFlow,
      savingsRatePercent,
      totalWealth,
      totalWealthTarget,
      taxDeductibleMonth,
      budgets,
      overBudgetCount,
      categorySpend,
      dailyCashflowSeries,
    },
    gym: {
      workoutsThisWeek,
      totalWorkouts: snapshot.workouts.length,
      weekVolume,
      lastWorkoutDate,
      nextRoutine,
      exerciseNames,
      exerciseSeriesMap,
      personalRecords,
      lastSessionByExercise,
      weeklyVolumeSeries,
      workoutDateSet,
    },
    health: {
      latestMetric,
      rolling7dWeight,
      weightDelta14d,
      weightDeltaTotal,
      weightTrendSeries,
      todayCalories,
      todayProtein,
      todayCarbs,
      todayFat,
      avgSleep7d,
      avgWater7d,
      proteinHitDays7d,
      calorieHitDays7d,
      weekAvgCalories,
      weekAvgProtein,
      dailyNutritionSeries,
      supplementsWithStatus,
      supplementsTakenToday,
      supplementsTotal,
      weightPlan,
    },
    momentumScore,
    insights: insights.slice(0, 4),
  };
}

function parseLocalDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}
