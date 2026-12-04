import { num, sql } from "./db";
import { toISODate } from "./format";
import { loadLifeInsights } from "./insights";
import { applyDueBills, listBills } from "./recurring-bills";
import { listRecurringTodos, materializeRecurringTodos } from "./recurring-todos";
import { ensureUserInitialized } from "./seed";
import type { AuthenticatedViewer } from "./auth";
import type {
  BalanceHistoryItem,
  BodyMetric,
  CurrencyCode,
  FinanceBudget,
  FinanceTransaction,
  HubSnapshot,
  MealLog,
  RoutineExercise,
  Supplement,
  SupplementLog,
  Todo,
  TodoPriority,
  UserSettings,
  WealthGoal,
  WeightUnit,
  WorkoutLog,
  WorkoutRoutine,
  WorkoutSet,
  WorkSession,
} from "./types";

export async function loadHubSnapshot(viewer: AuthenticatedViewer): Promise<HubSnapshot> {
  await ensureUserInitialized(viewer.ownerSub, viewer.name || "");
  await applyDueBills(viewer.ownerSub);
  await materializeRecurringTodos(viewer.ownerSub);
  const life = await loadLifeInsights(viewer.ownerSub);

  const [
    settingsRows,
    workRows,
    txRows,
    budgetRows,
    goalRows,
    routineRows,
    workoutRows,
    setRows,
    metricRows,
    mealRows,
    suppRows,
    suppLogRows,
    todoRows,
    balanceRows,
  ] = await Promise.all([
    sql<Record<string, unknown>>(
      `select display_name, currency, weight_unit, default_hourly_rate, tax_rate_percent,
              weekly_work_hours_goal, monthly_income_goal, calorie_goal, protein_goal,
              carbs_goal, fat_goal, target_weight, gain_pace, weekly_gym_goal, seeded_sample,
              bank_balance, cash_balance
       from user_settings where owner_sub = $1`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, client, project, notes, hourly_rate, clock_in, clock_out,
              duration_minutes, earnings, paid_at, is_sample
       from work_sessions
       where owner_sub = $1
       order by clock_in desc
       limit 250`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, type, source, work_session_id, category, description, amount,
              to_char(tx_date, 'YYYY-MM-DD') as tx_date, tax_deductible, reimbursed_at,
              counts_toward_owed, paid_from, is_sample
       from finance_transactions
       where owner_sub = $1
       order by tx_date desc, created_at desc
       limit 400`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, category, monthly_limit, is_sample
       from finance_budgets
       where owner_sub = $1
       order by category asc`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, name, category, current_amount, target_amount, monthly_contribution, is_sample
       from wealth_goals
       where owner_sub = $1
       order by created_at asc`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, name, focus, exercises, is_sample
       from workout_routines
       where owner_sub = $1
       order by created_at asc`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, routine_id, routine_name, to_char(workout_date, 'YYYY-MM-DD') as workout_date,
              duration_minutes, total_volume, notes, is_sample
       from workout_logs
       where owner_sub = $1
       order by workout_date desc, created_at desc
       limit 120`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, workout_log_id, exercise_name, set_number, weight, reps, rpe,
              estimated_1rm, is_pr, is_sample
       from workout_sets
       where owner_sub = $1
       order by created_at asc, set_number asc`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, to_char(log_date, 'YYYY-MM-DD') as log_date, weight, body_fat_percent,
              sleep_hours, water_liters, energy_level, notes, is_sample
       from body_metrics
       where owner_sub = $1
       order by log_date desc
       limit 120`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, to_char(log_date, 'YYYY-MM-DD') as log_date, meal_type, name,
              calories, protein, carbs, fat, barcode, grams, is_sample
       from meal_logs
       where owner_sub = $1
       order by log_date desc, created_at desc
       limit 250`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, name, dosage, timing, active, is_sample
       from supplements
       where owner_sub = $1 and active = true
       order by created_at asc`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, supplement_id, to_char(log_date, 'YYYY-MM-DD') as log_date, taken, is_sample
       from supplement_logs
       where owner_sub = $1
       order by log_date desc
       limit 600`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, title, to_char(due_date, 'YYYY-MM-DD') as due_date, priority, area,
              completed_at, is_sample, recurring_id
       from todos
       where owner_sub = $1
       order by created_at desc
       limit 500`,
      [viewer.ownerSub],
    ),
    sql<Record<string, unknown>>(
      `select id, account, amount, kind, note, created_at
       from balance_events
       where owner_sub = $1
       order by seq desc
       limit 60`,
      [viewer.ownerSub],
    ),
  ]);

  const s = settingsRows[0] ?? {};
  const settings: UserSettings = {
    displayName: String(s.display_name ?? viewer.name ?? ""),
    currency: (s.currency === "USD" || s.currency === "EUR" ? s.currency : "GBP") as CurrencyCode,
    weightUnit: (s.weight_unit === "lbs" ? "lbs" : "kg") as WeightUnit,
    defaultHourlyRate: num(s.default_hourly_rate, 68),
    taxRatePercent: num(s.tax_rate_percent, 25),
    weeklyWorkHoursGoal: num(s.weekly_work_hours_goal, 35),
    monthlyIncomeGoal: num(s.monthly_income_goal, 6800),
    calorieGoal: num(s.calorie_goal, 2700),
    proteinGoal: num(s.protein_goal, 190),
    carbsGoal: num(s.carbs_goal, 300),
    fatGoal: num(s.fat_goal, 80),
    targetWeight: num(s.target_weight, 82),
    gainPace: s.gain_pace === "faster" ? "faster" : "steady",
    weeklyGymGoal: num(s.weekly_gym_goal, 4),
    seededSample: Boolean(s.seeded_sample),
    bankBalance: num(s.bank_balance),
    cashBalance: num(s.cash_balance),
  };

  const workSessions: WorkSession[] = workRows.map((r) => ({
    id: String(r.id),
    client: String(r.client ?? "General"),
    project: String(r.project ?? ""),
    notes: String(r.notes ?? ""),
    hourlyRate: num(r.hourly_rate),
    clockIn: new Date(String(r.clock_in)).toISOString(),
    clockOut: r.clock_out ? new Date(String(r.clock_out)).toISOString() : null,
    durationMinutes: num(r.duration_minutes),
    earnings: num(r.earnings),
    paidAt: r.paid_at ? new Date(String(r.paid_at)).toISOString() : null,
    isSample: Boolean(r.is_sample),
  }));

  const transactions: FinanceTransaction[] = txRows.map((r) => ({
    id: String(r.id),
    type: r.type === "income" ? "income" : "expense",
    source:
      r.source === "work_session" || r.source === "work_expense"
        ? r.source
        : "personal",
    workSessionId: r.work_session_id ? String(r.work_session_id) : null,
    category: String(r.category),
    description: String(r.description ?? ""),
    amount: num(r.amount),
    txDate: String(r.tx_date),
    taxDeductible: Boolean(r.tax_deductible),
    reimbursedAt: r.reimbursed_at ? new Date(String(r.reimbursed_at)).toISOString() : null,
    countsTowardOwed: Boolean(r.counts_toward_owed),
    paidFrom: r.paid_from === "bank" || r.paid_from === "cash" ? r.paid_from : null,
    isSample: Boolean(r.is_sample),
  }));

  const budgets: FinanceBudget[] = budgetRows.map((r) => ({
    id: String(r.id),
    category: String(r.category),
    monthlyLimit: num(r.monthly_limit),
    isSample: Boolean(r.is_sample),
  }));

  const wealthGoals: WealthGoal[] = goalRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    category: String(r.category),
    currentAmount: num(r.current_amount),
    targetAmount: num(r.target_amount),
    monthlyContribution: num(r.monthly_contribution),
    isSample: Boolean(r.is_sample),
  }));

  const routines: WorkoutRoutine[] = routineRows.map((r) => {
    let parsedExercises: RoutineExercise[] = [];
    if (Array.isArray(r.exercises)) {
      parsedExercises = r.exercises as RoutineExercise[];
    } else if (typeof r.exercises === "string") {
      try {
        parsedExercises = JSON.parse(r.exercises) as RoutineExercise[];
      } catch {
        parsedExercises = [];
      }
    }
    return {
      id: String(r.id),
      name: String(r.name),
      focus: String(r.focus ?? ""),
      exercises: parsedExercises,
      isSample: Boolean(r.is_sample),
    };
  });

  const setsByLog = new Map<string, WorkoutSet[]>();
  for (const r of setRows) {
    const logId = String(r.workout_log_id);
    const arr = setsByLog.get(logId) ?? [];
    arr.push({
      id: String(r.id),
      workoutLogId: logId,
      exerciseName: String(r.exercise_name),
      setNumber: num(r.set_number),
      weight: num(r.weight),
      reps: num(r.reps),
      rpe: r.rpe !== null && r.rpe !== undefined ? num(r.rpe) : null,
      estimated1rm: num(r.estimated_1rm),
      isPr: Boolean(r.is_pr),
      isSample: Boolean(r.is_sample),
    });
    setsByLog.set(logId, arr);
  }

  const workouts: WorkoutLog[] = workoutRows.map((r) => ({
    id: String(r.id),
    routineId: r.routine_id ? String(r.routine_id) : null,
    routineName: String(r.routine_name),
    workoutDate: String(r.workout_date),
    durationMinutes: num(r.duration_minutes),
    totalVolume: num(r.total_volume),
    notes: String(r.notes ?? ""),
    sets: setsByLog.get(String(r.id)) ?? [],
    isSample: Boolean(r.is_sample),
  }));

  const bodyMetrics: BodyMetric[] = metricRows.map((r) => ({
    id: String(r.id),
    logDate: String(r.log_date),
    weight: num(r.weight),
    bodyFatPercent:
      r.body_fat_percent !== null && r.body_fat_percent !== undefined
        ? num(r.body_fat_percent)
        : null,
    sleepHours:
      r.sleep_hours !== null && r.sleep_hours !== undefined ? num(r.sleep_hours) : null,
    waterLiters:
      r.water_liters !== null && r.water_liters !== undefined ? num(r.water_liters) : null,
    energyLevel:
      r.energy_level !== null && r.energy_level !== undefined ? num(r.energy_level) : null,
    notes: String(r.notes ?? ""),
    isSample: Boolean(r.is_sample),
  }));

  const meals: MealLog[] = mealRows.map((r) => ({
    id: String(r.id),
    logDate: String(r.log_date),
    mealType: String(r.meal_type),
    name: String(r.name),
    calories: num(r.calories),
    protein: num(r.protein),
    carbs: num(r.carbs),
    fat: num(r.fat),
    barcode: r.barcode ? String(r.barcode) : null,
    grams: r.grams == null ? null : num(r.grams),
    isSample: Boolean(r.is_sample),
  }));

  const supplements: Supplement[] = suppRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    dosage: String(r.dosage ?? ""),
    timing: String(r.timing ?? "Morning"),
    active: Boolean(r.active),
    isSample: Boolean(r.is_sample),
  }));

  const supplementLogs: SupplementLog[] = suppLogRows.map((r) => ({
    id: String(r.id),
    supplementId: String(r.supplement_id),
    logDate: String(r.log_date),
    taken: Boolean(r.taken),
    isSample: Boolean(r.is_sample),
  }));

  const todos: Todo[] = todoRows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    dueDate: r.due_date ? String(r.due_date) : null,
    priority: String(r.priority) as TodoPriority,
    area: String(r.area),
    completedAt: r.completed_at ? new Date(String(r.completed_at)).toISOString() : null,
    isSample: Boolean(r.is_sample),
    recurringId: r.recurring_id ? String(r.recurring_id) : null,
  }));

  const balanceHistory: BalanceHistoryItem[] = balanceRows.map((r) => ({
    id: String(r.id),
    account: r.account === "cash" ? "cash" : "bank",
    amount: num(r.amount),
    kind: String(r.kind),
    note: String(r.note ?? ""),
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));

  const hasSampleData =
    workSessions.some((x) => x.isSample) ||
    transactions.some((x) => x.isSample) ||
    workouts.some((x) => x.isSample) ||
    bodyMetrics.some((x) => x.isSample) ||
    supplements.some((x) => x.isSample) ||
    todos.some((x) => x.isSample);

  return {
    viewer: {
      name: viewer.name,
      email: viewer.email,
      simulated: viewer.simulated,
      stage: viewer.stage,
      authMode: viewer.authMode,
    },
    today: toISODate(new Date()),
    settings,
    hasSampleData,
    workSessions,
    transactions,
    budgets,
    wealthGoals,
    bills: await listBills(viewer.ownerSub),
    highlights: life.insights.slice(0, 6),
    streak: life.streak,
    routines,
    workouts,
    bodyMetrics,
    meals,
    supplements,
    supplementLogs,
    todos,
    recurringTodos: await listRecurringTodos(viewer.ownerSub),
    balanceHistory,
  };
}
