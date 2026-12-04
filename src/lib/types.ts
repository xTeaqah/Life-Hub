import type { LifeInsight } from "./insights";
import type { Streak } from "./streak";

export type CurrencyCode = "GBP" | "USD" | "EUR";
export type WeightUnit = "kg" | "lbs";
export type GainPace = "steady" | "faster";

export interface UserSettings {
  displayName: string;
  currency: CurrencyCode;
  weightUnit: WeightUnit;
  defaultHourlyRate: number;
  taxRatePercent: number;
  weeklyWorkHoursGoal: number;
  monthlyIncomeGoal: number;
  calorieGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  targetWeight: number;
  gainPace: GainPace;
  weeklyGymGoal: number;
  seededSample: boolean;
  bankBalance: number;
  cashBalance: number;
}

export interface ViewerInfo {
  name: string;
  email: string;
  simulated: boolean;
  stage: "production" | "preview";
  authMode: "cursor" | "password" | "dev";
}

export interface WorkSession {
  id: string;
  client: string;
  project: string;
  notes: string;
  hourlyRate: number;
  clockIn: string;
  clockOut: string | null;
  durationMinutes: number;
  earnings: number;
  paidAt: string | null;
  isSample: boolean;
}

export interface FinanceTransaction {
  id: string;
  type: "income" | "expense";
  source: "work_session" | "work_expense" | "personal";
  workSessionId: string | null;
  category: string;
  description: string;
  amount: number;
  txDate: string;
  taxDeductible: boolean;
  reimbursedAt: string | null;
  countsTowardOwed: boolean;
  /** The account this entry moved money through: spent from it, or received into it. */
  paidFrom: "bank" | "cash" | null;
  isSample: boolean;
}

export interface FinanceBudget {
  id: string;
  category: string;
  monthlyLimit: number;
  isSample: boolean;
}

export interface RecurringBill {
  id: string;
  name: string;
  category: string;
  amount: number;
  dayOfMonth: number;
  paidFrom: "bank" | "cash";
  enabled: boolean;
  nextDate: string;
}

export interface WealthGoal {
  id: string;
  name: string;
  category: string;
  currentAmount: number;
  targetAmount: number;
  monthlyContribution: number;
  isSample: boolean;
}

export interface RoutineExercise {
  name: string;
  muscleGroup: string;
  targetSets: number;
  targetReps: string;
  targetWeight: number;
  restSeconds: number;
}

export interface WorkoutRoutine {
  id: string;
  name: string;
  focus: string;
  exercises: RoutineExercise[];
  isSample: boolean;
}

export interface WorkoutSet {
  id: string;
  workoutLogId: string;
  exerciseName: string;
  setNumber: number;
  weight: number;
  reps: number;
  rpe: number | null;
  estimated1rm: number;
  isPr: boolean;
  isSample: boolean;
}

export interface WorkoutLog {
  id: string;
  routineId: string | null;
  routineName: string;
  workoutDate: string;
  durationMinutes: number;
  totalVolume: number;
  notes: string;
  sets: WorkoutSet[];
  isSample: boolean;
}

export interface BodyMetric {
  id: string;
  logDate: string;
  weight: number;
  bodyFatPercent: number | null;
  sleepHours: number | null;
  waterLiters: number | null;
  energyLevel: number | null;
  notes: string;
  isSample: boolean;
}

export interface MealLog {
  id: string;
  logDate: string;
  mealType: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  barcode: string | null;
  grams: number | null;
  isSample: boolean;
}

export interface Supplement {
  id: string;
  name: string;
  dosage: string;
  timing: string;
  active: boolean;
  isSample: boolean;
}

export interface SupplementLog {
  id: string;
  supplementId: string;
  logDate: string;
  taken: boolean;
  isSample: boolean;
}

export type TodoPriority = "low" | "normal" | "high";

export const TODO_AREAS = ["Life", "Work", "Finances", "Gym", "Health"] as const;

export interface Todo {
  id: string;
  title: string;
  dueDate: string | null;
  priority: TodoPriority;
  area: string;
  completedAt: string | null;
  isSample: boolean;
  recurringId: string | null;
}

export interface RecurringTodo {
  id: string;
  title: string;
  priority: TodoPriority;
  area: string;
  /** Numbered like Date.getDay(): 0 is Sunday. */
  days: number[];
  enabled: boolean;
  startDate: string;
}

export interface BalanceHistoryItem {
  id: string;
  account: "bank" | "cash";
  amount: number;
  kind: string;
  note: string;
  createdAt: string;
}

export interface HubSnapshot {
  viewer: ViewerInfo;
  today: string;
  settings: UserSettings;
  hasSampleData: boolean;
  workSessions: WorkSession[];
  transactions: FinanceTransaction[];
  budgets: FinanceBudget[];
  wealthGoals: WealthGoal[];
  bills: RecurringBill[];
  highlights: LifeInsight[];
  streak: Streak;
  routines: WorkoutRoutine[];
  workouts: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  meals: MealLog[];
  supplements: Supplement[];
  supplementLogs: SupplementLog[];
  todos: Todo[];
  recurringTodos: RecurringTodo[];
  balanceHistory: BalanceHistoryItem[];
}
