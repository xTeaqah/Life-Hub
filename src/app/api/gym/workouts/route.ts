import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { num, sql } from "@/lib/db";
import { calculateEstimated1RM } from "@/lib/format";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const setSchema = z.object({
  exerciseName: z.string().trim().min(1).max(100),
  weight: z.number().min(0).max(2000),
  reps: z.number().int().min(1).max(200),
  rpe: z.number().min(1).max(10).nullable().optional(),
});

const workoutSchema = z.object({
  routineId: z.string().uuid().nullable().optional(),
  routineName: z.string().trim().min(1).max(100),
  workoutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  durationMinutes: z.number().int().min(1).max(600),
  notes: z.string().trim().max(500).default(""),
  sets: z.array(setSchema).min(1).max(120),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = workoutSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid workout log payload" }, 400);
  }

  const d = parsed.data;
  const logId = crypto.randomUUID();
  const totalVolume = d.sets.reduce((acc, s) => acc + s.weight * s.reps, 0);

  // Load existing best estimated 1RM per exercise so we can auto-detect PRs
  const prevRows = await sql<{ exercise_name: string; best_1rm: string }>(
    `select exercise_name, max(estimated_1rm) as best_1rm
     from workout_sets
     where owner_sub = $1
     group by exercise_name`,
    [viewer.ownerSub],
  );
  const bestMap = new Map<string, number>();
  for (const row of prevRows) {
    bestMap.set(row.exercise_name.toLowerCase(), num(row.best_1rm));
  }

  await sql(
    `insert into workout_logs (
      id, owner_sub, routine_id, routine_name, workout_date, duration_minutes, total_volume, notes, is_sample
    ) values ($1, $2, $3, $4, $5, $6, $7, $8, false)`,
    [
      logId,
      viewer.ownerSub,
      d.routineId ?? null,
      d.routineName,
      d.workoutDate,
      d.durationMinutes,
      Math.round(totalVolume * 100) / 100,
      d.notes,
    ],
  );

  const setCountByExercise = new Map<string, number>();
  for (const s of d.sets) {
    const key = s.exerciseName.toLowerCase();
    const setNum = (setCountByExercise.get(key) ?? 0) + 1;
    setCountByExercise.set(key, setNum);

    const est1rm = calculateEstimated1RM(s.weight, s.reps);
    const prevBest = bestMap.get(key) ?? 0;
    const isPr = est1rm > prevBest && est1rm > 0;
    if (isPr) bestMap.set(key, est1rm);

    await sql(
      `insert into workout_sets (
        id, owner_sub, workout_log_id, exercise_name, set_number, weight, reps, rpe, estimated_1rm, is_pr, is_sample
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false)`,
      [
        crypto.randomUUID(),
        viewer.ownerSub,
        logId,
        s.exerciseName,
        setNum,
        s.weight,
        s.reps,
        s.rpe ?? null,
        est1rm,
        isPr,
      ],
    );
  }

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
