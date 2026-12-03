import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const metricSchema = z.object({
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weight: z.number().positive().max(600),
  bodyFatPercent: z.number().min(2).max(70).nullable().optional(),
  sleepHours: z.number().min(0).max(24).nullable().optional(),
  waterLiters: z.number().min(0).max(20).nullable().optional(),
  energyLevel: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().trim().max(300).optional().default(""),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = metricSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid body metrics payload" }, 400);
  }

  const d = parsed.data;
  await sql(
    `insert into body_metrics (
      id, owner_sub, log_date, weight, body_fat_percent, sleep_hours, water_liters, energy_level, notes, is_sample
    ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, false)
    on conflict (owner_sub, log_date)
    do update set
      weight = excluded.weight,
      body_fat_percent = coalesce(excluded.body_fat_percent, body_metrics.body_fat_percent),
      sleep_hours = coalesce(excluded.sleep_hours, body_metrics.sleep_hours),
      water_liters = coalesce(excluded.water_liters, body_metrics.water_liters),
      energy_level = coalesce(excluded.energy_level, body_metrics.energy_level),
      notes = excluded.notes,
      is_sample = false`,
    [
      crypto.randomUUID(),
      viewer.ownerSub,
      d.logDate,
      d.weight,
      d.bodyFatPercent ?? null,
      d.sleepHours ?? null,
      d.waterLiters ?? null,
      d.energyLevel ?? null,
      d.notes,
    ],
  );

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
