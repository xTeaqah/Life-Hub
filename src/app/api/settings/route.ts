import { z } from "zod";
import { jsonPrivate, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { loadHubSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

const settingsSchema = z.object({
  displayName: z.string().trim().max(80).optional(),
  currency: z.enum(["GBP", "USD", "EUR"]).optional(),
  weightUnit: z.enum(["kg", "lbs"]).optional(),
  defaultHourlyRate: z.number().min(0).max(10000).optional(),
  taxRatePercent: z.number().min(0).max(60).optional(),
  weeklyWorkHoursGoal: z.number().min(1).max(120).optional(),
  monthlyIncomeGoal: z.number().min(0).max(1000000).optional(),
  calorieGoal: z.number().int().min(800).max(10000).optional(),
  proteinGoal: z.number().int().min(20).max(600).optional(),
  carbsGoal: z.number().int().min(0).max(1500).optional(),
  fatGoal: z.number().int().min(10).max(400).optional(),
  targetWeight: z.number().min(30).max(500).optional(),
  gainPace: z.enum(["steady", "faster"]).optional(),
  weeklyGymGoal: z.number().int().min(1).max(14).optional(),
});

export async function PATCH(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = await request.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return jsonPrivate({ error: "Invalid settings payload" }, 400);
  }

  const d = parsed.data;
  await sql(
    `update user_settings set
      display_name = coalesce($2, display_name),
      currency = coalesce($3, currency),
      weight_unit = coalesce($4, weight_unit),
      default_hourly_rate = coalesce($5, default_hourly_rate),
      tax_rate_percent = coalesce($6, tax_rate_percent),
      weekly_work_hours_goal = coalesce($7, weekly_work_hours_goal),
      monthly_income_goal = coalesce($8, monthly_income_goal),
      calorie_goal = coalesce($9, calorie_goal),
      protein_goal = coalesce($10, protein_goal),
      carbs_goal = coalesce($11, carbs_goal),
      fat_goal = coalesce($12, fat_goal),
      target_weight = coalesce($13, target_weight),
      gain_pace = coalesce($14, gain_pace),
      weekly_gym_goal = coalesce($15, weekly_gym_goal),
      updated_at = now()
     where owner_sub = $1`,
    [
      viewer.ownerSub,
      d.displayName ?? null,
      d.currency ?? null,
      d.weightUnit ?? null,
      d.defaultHourlyRate ?? null,
      d.taxRatePercent ?? null,
      d.weeklyWorkHoursGoal ?? null,
      d.monthlyIncomeGoal ?? null,
      d.calorieGoal ?? null,
      d.proteinGoal ?? null,
      d.carbsGoal ?? null,
      d.fatGoal ?? null,
      d.targetWeight ?? null,
      d.gainPace ?? null,
      d.weeklyGymGoal ?? null,
    ],
  );

  const snapshot = await loadHubSnapshot(viewer);
  return jsonPrivate(snapshot);
}
