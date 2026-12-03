import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const exerciseSchema = z.object({
  name: z.string().trim().min(1).max(100),
  muscleGroup: z.string().trim().max(50).default("General"),
  targetSets: z.number().int().min(1).max(20),
  targetReps: z.string().trim().min(1).max(20),
  targetWeight: z.number().min(0).max(2000),
  restSeconds: z.number().int().min(15).max(600).default(120),
});

const routineSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(100),
  focus: z.string().trim().max(120).default(""),
  exercises: z.array(exerciseSchema).min(1).max(30),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = routineSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid workout routine payload" }, 400);
  }

  const d = parsed.data;
  if (d.id) {
    await sql(
      `update workout_routines
       set name = $1, focus = $2, exercises = $3::jsonb, is_sample = false
       where id = $4 and owner_sub = $5`,
      [d.name, d.focus, JSON.stringify(d.exercises), d.id, viewer.ownerSub],
    );
  } else {
    await sql(
      `insert into workout_routines (id, owner_sub, name, focus, exercises, is_sample)
       values ($1, $2, $3, $4, $5::jsonb, false)`,
      [
        crypto.randomUUID(),
        viewer.ownerSub,
        d.name,
        d.focus,
        JSON.stringify(d.exercises),
      ],
    );
  }

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
