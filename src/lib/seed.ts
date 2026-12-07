import crypto from "node:crypto";
import { sql } from "./db";
import { calculateEstimated1RM, daysAgoISO } from "./format";
import type { RoutineExercise } from "./types";
import { computeSessionEarnings } from "./work-pay";

export async function ensureUserInitialized(
  ownerSub: string,
  displayName: string,
): Promise<void> {
  const existing = await sql<{ owner_sub: string }>(
    "select owner_sub from user_settings where owner_sub = $1",
    [ownerSub],
  );
  if (existing.length > 0) return;

  await sql(
    `insert into user_settings (
      owner_sub, display_name, currency, weight_unit, default_hourly_rate,
      tax_rate_percent, weekly_work_hours_goal, monthly_income_goal,
      calorie_goal, protein_goal, carbs_goal, fat_goal, target_weight,
      weekly_gym_goal, seeded_sample
    ) values ($1, $2, 'GBP', 'kg', 68.00, 25.00, 35.00, 6800.00, 2700, 190, 300, 80, 82.00, 4, true)
    on conflict (owner_sub) do nothing`,
    [ownerSub, displayName],
  );

  await seedSampleDataForUser(ownerSub);
}

export async function clearSampleDataForUser(ownerSub: string): Promise<void> {
  await sql("delete from todos where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from supplement_logs where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from supplements where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from meal_logs where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from body_metrics where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from workout_sets where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from workout_logs where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from workout_routines where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from wealth_goals where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from finance_budgets where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from finance_transactions where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql("delete from work_sessions where owner_sub = $1 and is_sample = true", [ownerSub]);
  await sql(
    "update user_settings set seeded_sample = false, updated_at = now() where owner_sub = $1",
    [ownerSub],
  );
}

export async function seedSampleDataForUser(ownerSub: string): Promise<void> {
  // Remove any existing sample rows first so re-seeding is clean and idempotent
  await clearSampleDataForUser(ownerSub);

  const now = new Date();

  // 1. Work sessions (last 24 days) -> automatically feed into finance_transactions
  const sampleShifts = [
    { daysAgo: 0, startHour: 9, durationMin: 195, client: "Northstar Studio", project: "Design System Sprint", rate: 72, notes: "Component audit & responsive dashboard layouts" },
    { daysAgo: 1, startHour: 9, durationMin: 410, client: "Northstar Studio", project: "Design System Sprint", rate: 72, notes: "Delivered checkout flow prototype" },
    { daysAgo: 2, startHour: 10, durationMin: 360, client: "Kestrel Labs", project: "API Performance Review", rate: 80, notes: "Query profiling and caching layer" },
    { daysAgo: 3, startHour: 9, durationMin: 390, client: "Northstar Studio", project: "Design System Sprint", rate: 72, notes: "Interactive state diagrams and handoff" },
    { daysAgo: 5, startHour: 9, durationMin: 420, client: "Harbour Health", project: "Patient Portal MVP", rate: 68, notes: "Built appointment reschedule flow" },
    { daysAgo: 6, startHour: 9, durationMin: 330, client: "Kestrel Labs", project: "API Performance Review", rate: 80, notes: "Load test analysis & report" },
    { daysAgo: 8, startHour: 10, durationMin: 450, client: "Northstar Studio", project: "Brand Refresh", rate: 72, notes: "Homepage motion & typography pass" },
    { daysAgo: 10, startHour: 9, durationMin: 390, client: "Harbour Health", project: "Patient Portal MVP", rate: 68, notes: "Onboarding form accessibility fixes" },
    { daysAgo: 12, startHour: 9, durationMin: 420, client: "Kestrel Labs", project: "Infrastructure Cleanup", rate: 80, notes: "CI pipeline optimization" },
    { daysAgo: 15, startHour: 9, durationMin: 360, client: "Northstar Studio", project: "Brand Refresh", rate: 72, notes: "Client workshop & design tokens" },
    { daysAgo: 18, startHour: 9, durationMin: 420, client: "Harbour Health", project: "Patient Portal MVP", rate: 68, notes: "Dashboard charts & exports" },
    { daysAgo: 21, startHour: 10, durationMin: 360, client: "Kestrel Labs", project: "Infrastructure Cleanup", rate: 80, notes: "Telemetry alerts setup" },
  ];

  for (const s of sampleShifts) {
    const id = crypto.randomUUID();
    const clockInDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - s.daysAgo, s.startHour, 15, 0);
    const clockOutDate = new Date(clockInDate.getTime() + s.durationMin * 60_000);
    const earnings = computeSessionEarnings(s.durationMin, s.rate).earnings;
    const txDate = daysAgoISO(s.daysAgo, now);

    await sql(
      `insert into work_sessions (
        id, owner_sub, client, project, notes, hourly_rate, clock_in, clock_out, duration_minutes, earnings, paid_at, is_sample
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true)`,
      [
        id,
        ownerSub,
        s.client,
        s.project,
        s.notes,
        s.rate,
        clockInDate.toISOString(),
        clockOutDate.toISOString(),
        s.durationMin,
        earnings,
        s.daysAgo > 7 ? clockOutDate.toISOString() : null,
      ],
    );

    await sql(
      `insert into finance_transactions (
        id, owner_sub, type, source, work_session_id, category, description, amount, tx_date, tax_deductible, is_sample
      ) values ($1, $2, 'income', 'work_session', $3, 'Work Income', $4, $5, $6, false, true)`,
      [crypto.randomUUID(), ownerSub, id, `${s.client} — ${s.project}`, earnings, txDate],
    );
  }

  // 2. Work expenses (feed into both Work net profit and Finances)
  const workExpenses = [
    { daysAgo: 1, category: "Software & Tools", description: "Figma & Cloud Hosting", amount: 64.0 },
    { daysAgo: 4, category: "Workspace & Travel", description: "Co-working day passes & rail fare", amount: 92.5 },
    { daysAgo: 9, category: "Equipment", description: "USB-C Dock & Laptop Stand", amount: 145.0 },
    { daysAgo: 14, category: "Software & Tools", description: "Accounting software & domain renewal", amount: 48.0 },
  ];

  for (const e of workExpenses) {
    await sql(
      `insert into finance_transactions (
        id, owner_sub, type, source, category, description, amount, tx_date, tax_deductible, reimbursed_at, is_sample
      ) values ($1, $2, 'expense', 'work_expense', $3, $4, $5, $6, true, $7, true)`,
      [
        crypto.randomUUID(),
        ownerSub,
        e.category,
        e.description,
        e.amount,
        daysAgoISO(e.daysAgo, now),
        e.daysAgo > 7 ? new Date(now.getTime() - (e.daysAgo - 7) * 86_400_000).toISOString() : null,
      ],
    );
  }

  // 3. Personal expenses & passive income
  const personalTxs = [
    { daysAgo: 0, type: "expense", category: "Groceries", description: "Whole foods, chicken, berries & oats", amount: 68.4 },
    { daysAgo: 1, type: "expense", category: "Gym & Health", description: "Creatine monohydrate & whey isolate", amount: 54.0 },
    { daysAgo: 2, type: "expense", category: "Dining Out", description: "Post-workout dinner with friends", amount: 46.5 },
    { daysAgo: 3, type: "expense", category: "Housing", description: "Monthly rent & council tax", amount: 1350.0 },
    { daysAgo: 4, type: "expense", category: "Groceries", description: "Weekly meal prep shop", amount: 94.2 },
    { daysAgo: 5, type: "expense", category: "Transport", description: "Tube & fuel top-up", amount: 62.0 },
    { daysAgo: 6, type: "expense", category: "Utilities & Bills", description: "Fibre broadband, energy & mobile", amount: 148.0 },
    { daysAgo: 7, type: "income", category: "Dividends & Interest", description: "High-yield cash ISA monthly interest", amount: 86.5 },
    { daysAgo: 8, type: "expense", category: "Gym & Health", description: "Monthly gym membership", amount: 65.0 },
    { daysAgo: 11, type: "expense", category: "Groceries", description: "Supermarket shop", amount: 88.9 },
    { daysAgo: 13, type: "expense", category: "Dining Out", description: "Coffee & lunch meeting", amount: 31.0 },
    { daysAgo: 16, type: "expense", category: "Lifestyle", description: "Running socks & training shorts", amount: 58.0 },
  ];

  for (const tx of personalTxs) {
    await sql(
      `insert into finance_transactions (
        id, owner_sub, type, source, category, description, amount, tx_date, tax_deductible, is_sample
      ) values ($1, $2, $3, 'personal', $4, $5, $6, $7, false, true)`,
      [crypto.randomUUID(), ownerSub, tx.type, tx.category, tx.description, tx.amount, daysAgoISO(tx.daysAgo, now)],
    );
  }

  // 4. Budgets
  const budgets = [
    { category: "Housing", limit: 1400 },
    { category: "Groceries", limit: 420 },
    { category: "Dining Out", limit: 200 },
    { category: "Gym & Health", limit: 160 },
    { category: "Transport", limit: 150 },
    { category: "Utilities & Bills", limit: 180 },
    { category: "Software & Tools", limit: 150 },
    { category: "Lifestyle", limit: 220 },
  ];

  for (const b of budgets) {
    await sql(
      `insert into finance_budgets (id, owner_sub, category, monthly_limit, is_sample)
       values ($1, $2, $3, $4, true)
       on conflict (owner_sub, category) do nothing`,
      [crypto.randomUUID(), ownerSub, b.category, b.limit],
    );
  }

  // 5. Wealth Goals
  const goals = [
    { name: "6-Month Emergency Runway", category: "Emergency Fund", current: 11400, target: 15000, monthly: 600 },
    { name: "Global Index Fund (ISA)", category: "Investments", current: 18750, target: 40000, monthly: 1000 },
    { name: "Self-Assessment Tax Pot", category: "Tax Reserve", current: 3420, target: 5000, monthly: 750 },
    { name: "Property Deposit Fund", category: "Property", current: 14200, target: 50000, monthly: 800 },
  ];

  for (const g of goals) {
    await sql(
      `insert into wealth_goals (
        id, owner_sub, name, category, current_amount, target_amount, monthly_contribution, is_sample
      ) values ($1, $2, $3, $4, $5, $6, $7, true)`,
      [crypto.randomUUID(), ownerSub, g.name, g.category, g.current, g.target, g.monthly],
    );
  }

  // 6. Workout Routines (Push / Pull / Legs)
  const pushRoutineId = crypto.randomUUID();
  const pullRoutineId = crypto.randomUUID();
  const legsRoutineId = crypto.randomUUID();

  const pushExercises: RoutineExercise[] = [
    { name: "Barbell Bench Press", muscleGroup: "Chest", targetSets: 4, targetReps: "6-8", targetWeight: 87.5, restSeconds: 150 },
    { name: "Incline Dumbbell Press", muscleGroup: "Chest", targetSets: 3, targetReps: "8-10", targetWeight: 32, restSeconds: 120 },
    { name: "Overhead Barbell Press", muscleGroup: "Shoulders", targetSets: 3, targetReps: "6-8", targetWeight: 55, restSeconds: 120 },
    { name: "Cable Lateral Raise", muscleGroup: "Shoulders", targetSets: 3, targetReps: "12-15", targetWeight: 12.5, restSeconds: 75 },
    { name: "Triceps Rope Pushdown", muscleGroup: "Triceps", targetSets: 3, targetReps: "10-12", targetWeight: 27.5, restSeconds: 75 },
  ];

  const pullExercises: RoutineExercise[] = [
    { name: "Weighted Pull-Ups", muscleGroup: "Back", targetSets: 4, targetReps: "6-8", targetWeight: 15, restSeconds: 150 },
    { name: "Barbell Bent-Over Row", muscleGroup: "Back", targetSets: 4, targetReps: "8-10", targetWeight: 82.5, restSeconds: 120 },
    { name: "Seated Cable Row", muscleGroup: "Back", targetSets: 3, targetReps: "10-12", targetWeight: 70, restSeconds: 90 },
    { name: "Face Pulls", muscleGroup: "Rear Delts", targetSets: 3, targetReps: "15", targetWeight: 22.5, restSeconds: 60 },
    { name: "Incline Dumbbell Curl", muscleGroup: "Biceps", targetSets: 3, targetReps: "10-12", targetWeight: 16, restSeconds: 75 },
  ];

  const legsExercises: RoutineExercise[] = [
    { name: "Back Squat", muscleGroup: "Quads", targetSets: 4, targetReps: "5-6", targetWeight: 120, restSeconds: 180 },
    { name: "Romanian Deadlift", muscleGroup: "Hamstrings", targetSets: 4, targetReps: "8", targetWeight: 110, restSeconds: 150 },
    { name: "Bulgarian Split Squat", muscleGroup: "Quads", targetSets: 3, targetReps: "10", targetWeight: 26, restSeconds: 90 },
    { name: "Seated Leg Curl", muscleGroup: "Hamstrings", targetSets: 3, targetReps: "12", targetWeight: 55, restSeconds: 75 },
    { name: "Standing Calf Raise", muscleGroup: "Calves", targetSets: 4, targetReps: "12-15", targetWeight: 80, restSeconds: 60 },
  ];

  const routines = [
    { id: pushRoutineId, name: "Push — Strength & Hypertrophy", focus: "Chest, Shoulders & Triceps", exercises: pushExercises },
    { id: pullRoutineId, name: "Pull — Back & Arms", focus: "Upper Back, Lats & Biceps", exercises: pullExercises },
    { id: legsRoutineId, name: "Legs — Lower Power", focus: "Quads, Hamstrings & Calves", exercises: legsExercises },
  ];

  for (const r of routines) {
    await sql(
      `insert into workout_routines (id, owner_sub, name, focus, exercises, is_sample)
       values ($1, $2, $3, $4, $5::jsonb, true)`,
      [r.id, ownerSub, r.name, r.focus, JSON.stringify(r.exercises)],
    );
  }

  // 7. Historical Workout Logs showing real progressive overload
  const sampleWorkouts = [
    {
      daysAgo: 18,
      routineId: pushRoutineId,
      routineName: "Push — Strength & Hypertrophy",
      duration: 62,
      notes: "Solid bar speed, ready to bump bench next session.",
      sets: [
        { ex: "Barbell Bench Press", weight: 82.5, reps: 7, rpe: 8 },
        { ex: "Barbell Bench Press", weight: 82.5, reps: 7, rpe: 8.5 },
        { ex: "Barbell Bench Press", weight: 82.5, reps: 6, rpe: 9 },
        { ex: "Overhead Barbell Press", weight: 52.5, reps: 7, rpe: 8 },
        { ex: "Overhead Barbell Press", weight: 52.5, reps: 6, rpe: 8.5 },
        { ex: "Incline Dumbbell Press", weight: 30, reps: 9, rpe: 8 },
      ],
    },
    {
      daysAgo: 15,
      routineId: legsRoutineId,
      routineName: "Legs — Lower Power",
      duration: 68,
      notes: "Depth felt crisp on squats.",
      sets: [
        { ex: "Back Squat", weight: 112.5, reps: 6, rpe: 8 },
        { ex: "Back Squat", weight: 112.5, reps: 6, rpe: 8.5 },
        { ex: "Back Squat", weight: 112.5, reps: 5, rpe: 9 },
        { ex: "Romanian Deadlift", weight: 102.5, reps: 8, rpe: 8 },
        { ex: "Romanian Deadlift", weight: 102.5, reps: 8, rpe: 8.5 },
      ],
    },
    {
      daysAgo: 12,
      routineId: pullRoutineId,
      routineName: "Pull — Back & Arms",
      duration: 58,
      notes: "Great lat pump, strict form on rows.",
      sets: [
        { ex: "Barbell Bent-Over Row", weight: 77.5, reps: 9, rpe: 8 },
        { ex: "Barbell Bent-Over Row", weight: 77.5, reps: 8, rpe: 8.5 },
        { ex: "Weighted Pull-Ups", weight: 12.5, reps: 7, rpe: 8.5 },
        { ex: "Weighted Pull-Ups", weight: 12.5, reps: 7, rpe: 9 },
      ],
    },
    {
      daysAgo: 9,
      routineId: pushRoutineId,
      routineName: "Push — Strength & Hypertrophy",
      duration: 64,
      notes: "Moved up to 85kg bench cleanly.",
      sets: [
        { ex: "Barbell Bench Press", weight: 85, reps: 7, rpe: 8 },
        { ex: "Barbell Bench Press", weight: 85, reps: 7, rpe: 8.5 },
        { ex: "Barbell Bench Press", weight: 85, reps: 6, rpe: 9 },
        { ex: "Overhead Barbell Press", weight: 55, reps: 6, rpe: 8.5 },
        { ex: "Overhead Barbell Press", weight: 55, reps: 6, rpe: 9 },
        { ex: "Incline Dumbbell Press", weight: 32, reps: 9, rpe: 8.5 },
      ],
    },
    {
      daysAgo: 6,
      routineId: legsRoutineId,
      routineName: "Legs — Lower Power",
      duration: 70,
      notes: "Hit 117.5kg for 6!",
      sets: [
        { ex: "Back Squat", weight: 117.5, reps: 6, rpe: 8.5 },
        { ex: "Back Squat", weight: 117.5, reps: 5, rpe: 8.5 },
        { ex: "Back Squat", weight: 117.5, reps: 5, rpe: 9 },
        { ex: "Romanian Deadlift", weight: 107.5, reps: 8, rpe: 8 },
        { ex: "Romanian Deadlift", weight: 107.5, reps: 8, rpe: 8.5 },
      ],
    },
    {
      daysAgo: 3,
      routineId: pullRoutineId,
      routineName: "Pull — Back & Arms",
      duration: 60,
      notes: "New PR on barbell rows and weighted pull-ups.",
      sets: [
        { ex: "Barbell Bent-Over Row", weight: 82.5, reps: 9, rpe: 8.5 },
        { ex: "Barbell Bent-Over Row", weight: 82.5, reps: 8, rpe: 9 },
        { ex: "Weighted Pull-Ups", weight: 15, reps: 8, rpe: 8.5 },
        { ex: "Weighted Pull-Ups", weight: 15, reps: 7, rpe: 9 },
        { ex: "Incline Dumbbell Curl", weight: 16, reps: 11, rpe: 8.5 },
      ],
    },
    {
      daysAgo: 1,
      routineId: pushRoutineId,
      routineName: "Push — Strength & Hypertrophy",
      duration: 65,
      notes: "87.5kg x 7 PR on bench press — creatine & sleep paying off.",
      sets: [
        { ex: "Barbell Bench Press", weight: 87.5, reps: 7, rpe: 8.5 },
        { ex: "Barbell Bench Press", weight: 87.5, reps: 6, rpe: 9 },
        { ex: "Barbell Bench Press", weight: 85, reps: 7, rpe: 9 },
        { ex: "Overhead Barbell Press", weight: 57.5, reps: 6, rpe: 8.5 },
        { ex: "Incline Dumbbell Press", weight: 32, reps: 10, rpe: 8.5 },
        { ex: "Triceps Rope Pushdown", weight: 27.5, reps: 12, rpe: 8 },
      ],
    },
  ];

  const runningBest1RM = new Map<string, number>();

  for (const w of sampleWorkouts) {
    const logId = crypto.randomUUID();
    const totalVolume = w.sets.reduce((acc, s) => acc + s.weight * s.reps, 0);
    await sql(
      `insert into workout_logs (
        id, owner_sub, routine_id, routine_name, workout_date, duration_minutes, total_volume, notes, is_sample
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
      [logId, ownerSub, w.routineId, w.routineName, daysAgoISO(w.daysAgo, now), w.duration, totalVolume, w.notes],
    );

    const setCounter = new Map<string, number>();
    for (const s of w.sets) {
      const n = (setCounter.get(s.ex) ?? 0) + 1;
      setCounter.set(s.ex, n);
      const est1rm = calculateEstimated1RM(s.weight, s.reps);
      const prevBest = runningBest1RM.get(s.ex) ?? 0;
      const isPr = est1rm > prevBest && prevBest > 0;
      if (est1rm > prevBest) runningBest1RM.set(s.ex, est1rm);

      await sql(
        `insert into workout_sets (
          id, owner_sub, workout_log_id, exercise_name, set_number, weight, reps, rpe, estimated_1rm, is_pr, is_sample
        ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)`,
        [crypto.randomUUID(), ownerSub, logId, s.ex, n, s.weight, s.reps, s.rpe, est1rm, isPr],
      );
    }
  }

  // 8. Body Metrics (14 days of lean bulk progression)
  const weightSeries = [
    { daysAgo: 13, weight: 78.6, bf: 13.8, sleep: 7.2, water: 2.8, energy: 4 },
    { daysAgo: 12, weight: 78.8, bf: 13.8, sleep: 7.6, water: 3.1, energy: 4 },
    { daysAgo: 11, weight: 78.7, bf: 13.7, sleep: 6.8, water: 2.6, energy: 3 },
    { daysAgo: 10, weight: 79.0, bf: 13.7, sleep: 7.8, water: 3.2, energy: 4 },
    { daysAgo: 9, weight: 79.1, bf: 13.7, sleep: 7.5, water: 3.0, energy: 5 },
    { daysAgo: 8, weight: 79.0, bf: 13.6, sleep: 8.1, water: 3.4, energy: 5 },
    { daysAgo: 7, weight: 79.3, bf: 13.6, sleep: 7.4, water: 3.0, energy: 4 },
    { daysAgo: 6, weight: 79.2, bf: 13.6, sleep: 7.9, water: 3.2, energy: 4 },
    { daysAgo: 5, weight: 79.5, bf: 13.6, sleep: 7.1, water: 2.9, energy: 4 },
    { daysAgo: 4, weight: 79.4, bf: 13.5, sleep: 8.0, water: 3.5, energy: 5 },
    { daysAgo: 3, weight: 79.7, bf: 13.5, sleep: 7.7, water: 3.3, energy: 5 },
    { daysAgo: 2, weight: 79.6, bf: 13.5, sleep: 7.5, water: 3.1, energy: 4 },
    { daysAgo: 1, weight: 79.9, bf: 13.5, sleep: 8.2, water: 3.6, energy: 5 },
    { daysAgo: 0, weight: 80.1, bf: 13.4, sleep: 7.8, water: 2.4, energy: 5 },
  ];

  for (const m of weightSeries) {
    await sql(
      `insert into body_metrics (
        id, owner_sub, log_date, weight, body_fat_percent, sleep_hours, water_liters, energy_level, notes, is_sample
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, '', true)
      on conflict (owner_sub, log_date) do nothing`,
      [crypto.randomUUID(), ownerSub, daysAgoISO(m.daysAgo, now), m.weight, m.bf, m.sleep, m.water, m.energy],
    );
  }

  // 9. Meals (today & yesterday)
  const meals = [
    { daysAgo: 0, mealType: "Breakfast", name: "Protein Oats, Whey & Blueberries", calories: 640, protein: 48, carbs: 76, fat: 14 },
    { daysAgo: 0, mealType: "Lunch", name: "Grilled Chicken, Jasmine Rice & Avocado Bowl", calories: 820, protein: 64, carbs: 88, fat: 22 },
    { daysAgo: 0, mealType: "Post-Workout", name: "Whey Isolate Shake & Banana", calories: 280, protein: 32, carbs: 34, fat: 3 },
    { daysAgo: 1, mealType: "Breakfast", name: "4 Eggs on Sourdough Toast", calories: 610, protein: 38, carbs: 46, fat: 28 },
    { daysAgo: 1, mealType: "Lunch", name: "Salmon, Sweet Potato & Greens", calories: 790, protein: 52, carbs: 74, fat: 29 },
    { daysAgo: 1, mealType: "Dinner", name: "Lean Beef Mince Pasta", calories: 890, protein: 62, carbs: 108, fat: 20 },
    { daysAgo: 1, mealType: "Snack", name: "Greek Yogurt & Honey", calories: 340, protein: 34, carbs: 38, fat: 4 },
  ];

  for (const daysAgo of [2, 3, 4, 5, 6, 7, 8]) {
    meals.push(
      { daysAgo, mealType: "Breakfast", name: "Protein Oats, Whey & Blueberries", calories: 640, protein: 48, carbs: 76, fat: 14 },
      { daysAgo, mealType: "Lunch", name: "Grilled Chicken, Jasmine Rice & Avocado Bowl", calories: 820, protein: 64, carbs: 88, fat: 22 },
      { daysAgo, mealType: "Dinner", name: "Lean Beef Mince Pasta", calories: 890, protein: 62, carbs: 108, fat: 20 },
    );
  }

  for (const meal of meals) {
    await sql(
      `insert into meal_logs (
        id, owner_sub, log_date, meal_type, name, calories, protein, carbs, fat, is_sample
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)`,
      [crypto.randomUUID(), ownerSub, daysAgoISO(meal.daysAgo, now), meal.mealType, meal.name, meal.calories, meal.protein, meal.carbs, meal.fat],
    );
  }

  // 10. Supplements & daily logs (with realistic streaks)
  const supps = [
    { id: crypto.randomUUID(), name: "Creatine Monohydrate", dosage: "5g", timing: "Morning", streakDays: 12, takenToday: true },
    { id: crypto.randomUUID(), name: "Vitamin D3 + K2", dosage: "4000 IU", timing: "Morning", streakDays: 9, takenToday: true },
    { id: crypto.randomUUID(), name: "Omega-3 Fish Oil", dosage: "2000mg", timing: "Morning", streakDays: 8, takenToday: true },
    { id: crypto.randomUUID(), name: "Electrolytes", dosage: "1 scoop", timing: "Pre-Workout", streakDays: 5, takenToday: false },
    { id: crypto.randomUUID(), name: "Magnesium Glycinate", dosage: "400mg", timing: "Evening", streakDays: 10, takenToday: false },
  ];

  for (const sup of supps) {
    await sql(
      `insert into supplements (id, owner_sub, name, dosage, timing, active, is_sample)
       values ($1, $2, $3, $4, $5, true, true)`,
      [sup.id, ownerSub, sup.name, sup.dosage, sup.timing],
    );

    const startOffset = sup.takenToday ? 0 : 1;
    for (let d = startOffset; d < startOffset + sup.streakDays; d++) {
      await sql(
        `insert into supplement_logs (id, owner_sub, supplement_id, log_date, taken, is_sample)
         values ($1, $2, $3, $4, true, true)
         on conflict (owner_sub, supplement_id, log_date) do nothing`,
        [crypto.randomUUID(), ownerSub, sup.id, daysAgoISO(d, now)],
      );
    }
  }

  const todos = [
    { title: "Send invoice to Harbour Health", area: "Work", priority: "high", dueOffset: 0 },
    { title: "Book dentist appointment", area: "Life", priority: "normal", dueOffset: 0 },
    { title: "Top up the emergency fund pot", area: "Finances", priority: "normal", dueOffset: 2 },
    { title: "Plan next week's meal prep", area: "Health", priority: "low", dueOffset: 3 },
    { title: "Deload week programme", area: "Gym", priority: "normal", dueOffset: null },
  ] as const;

  for (const todo of todos) {
    await sql(
      `insert into todos (id, owner_sub, title, due_date, priority, area, is_sample)
       values ($1, $2, $3, $4, $5, $6, true)`,
      [
        crypto.randomUUID(),
        ownerSub,
        todo.title,
        todo.dueOffset === null ? null : daysAgoISO(-todo.dueOffset, now),
        todo.priority,
        todo.area,
      ],
    );
  }

  await sql(
    "update user_settings set seeded_sample = true, updated_at = now() where owner_sub = $1",
    [ownerSub],
  );
}
