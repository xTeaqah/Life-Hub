import crypto from "node:crypto";
import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { barcodeSchema } from "@/lib/food";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const mealSchema = z.object({
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: z.string().trim().min(1).max(40).default("Meal"),
  name: z.string().trim().min(1).max(120),
  calories: z.number().int().min(0).max(10000),
  protein: z.number().int().min(0).max(500),
  carbs: z.number().int().min(0).max(1000),
  fat: z.number().int().min(0).max(400),
  barcode: barcodeSchema.nullish(),
  grams: z.number().positive().max(5000).nullish(),
});

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const raw = await request.json().catch(() => null);
  const parsed = mealSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid meal payload" }, 400);
  }

  const d = parsed.data;
  await sql(
    `insert into meal_logs (
      id, owner_sub, log_date, meal_type, name, calories, protein, carbs, fat, barcode, grams, is_sample
    ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, false)`,
    [
      crypto.randomUUID(),
      viewer.ownerSub,
      d.logDate,
      d.mealType,
      d.name,
      d.calories,
      d.protein,
      d.carbs,
      d.fat,
      d.barcode ?? null,
      d.grams ?? null,
    ],
  );

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
