"use client";

import { useState } from "react";
import {
  Check,
  Droplets,
  Dumbbell,
  Flame,
  HeartPulse,
  History,
  Moon,
  Pill,
  Plus,
  ScanBarcode,
  Scale,
  Trash2,
  Utensils,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BarcodeScannerDialog } from "@/components/hub/barcode-scanner-dialog";
import type { HubAnalytics } from "@/lib/analytics";
import { dayHeading, daysAgoISO, formatWeight } from "@/lib/format";
import {
  type AmountMode,
  type FoodProduct,
  defaultAmountMode,
  gramsFromAmount,
  macrosForGrams,
} from "@/lib/food";
import type { HubSnapshot, MealLog, UserSettings } from "@/lib/types";
import { formatPaceAmount, pacePerWeekInUnit, type WeightPlan } from "@/lib/weight-plan";

interface HealthViewProps {
  snapshot: HubSnapshot;
  analytics: HubAnalytics;
  busy: boolean;
  onLogMetric: (payload: {
    logDate: string;
    weight: number;
    bodyFatPercent: number | null;
    sleepHours: number | null;
    waterLiters: number | null;
    energyLevel: number | null;
    notes: string;
  }) => Promise<void>;
  onAddMeal: (payload: {
    logDate: string;
    mealType: string;
    name: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    barcode?: string | null;
    grams?: number | null;
  }) => Promise<void>;
  onDeleteMeal: (id: string) => Promise<void>;
  onLookupBarcode: (barcode: string) => Promise<FoodProduct | null>;
  onAddSupplement: (payload: {
    name: string;
    dosage: string;
    timing: string;
  }) => Promise<void>;
  onToggleSupplement: (supplementId: string, taken: boolean) => Promise<void>;
  onDeleteSupplement: (id: string) => Promise<void>;
  onSaveSettings: (patch: Partial<UserSettings>) => Promise<void>;
}

const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner", "Post-Workout", "Snack"] as const;

const SUPPLEMENT_TIMINGS = ["Morning", "Pre-Workout", "Post-Workout", "Evening"];

function recentMeals(meals: MealLog[]): MealLog[] {
  const seen = new Set<string>();
  const picked: MealLog[] = [];
  const sorted = [...meals].sort((a, b) => b.logDate.localeCompare(a.logDate));
  for (const meal of sorted) {
    const key = [meal.mealType, meal.name, meal.calories, meal.protein, meal.carbs, meal.fat].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(meal);
    if (picked.length === 8) break;
  }
  return picked;
}

const EMPTY_MEAL_FORM = {
  mealType: "Lunch",
  name: "",
  calories: "",
  protein: "",
  carbs: "",
  fat: "",
  grams: "",
};

export function HealthView({
  snapshot,
  analytics,
  busy,
  onLogMetric,
  onAddMeal,
  onDeleteMeal,
  onLookupBarcode,
  onAddSupplement,
  onToggleSupplement,
  onDeleteSupplement,
  onSaveSettings,
}: HealthViewProps) {
  const { settings, today } = snapshot;
  const unit = settings.weightUnit;

  const [metricForm, setMetricForm] = useState({
    logDate: today,
    weight: analytics.health.latestMetric ? String(analytics.health.latestMetric.weight) : "",
    bodyFatPercent:
      analytics.health.latestMetric?.bodyFatPercent != null
        ? String(analytics.health.latestMetric.bodyFatPercent)
        : "",
    sleepHours:
      analytics.health.latestMetric?.sleepHours != null
        ? String(analytics.health.latestMetric.sleepHours)
        : "7.5",
    waterLiters:
      analytics.health.latestMetric?.waterLiters != null
        ? String(analytics.health.latestMetric.waterLiters)
        : "3.0",
    energyLevel: "4",
  });

  const [mealOpen, setMealOpen] = useState(false);
  const [mealForm, setMealForm] = useState(EMPTY_MEAL_FORM);
  const [mealLogDate, setMealLogDate] = useState(today);
  const [foodDay, setFoodDay] = useState(today);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanned, setScanned] = useState<FoodProduct | null>(null);
  const [amountMode, setAmountMode] = useState<AmountMode>("serving");
  const [amountCount, setAmountCount] = useState("1");

  const [suppOpen, setSuppOpen] = useState(false);
  const [suppForm, setSuppForm] = useState({
    name: "",
    dosage: "",
    timing: "Morning",
  });

  const [ty, tm, td] = today.split("-").map(Number);
  const yesterday = daysAgoISO(1, new Date(ty || 2026, (tm || 1) - 1, td || 1));
  const dayMeals = snapshot.meals.filter((m) => m.logDate === foodDay);
  const dayCalories = dayMeals.reduce((a, m) => a + m.calories, 0);
  const dayProtein = dayMeals.reduce((a, m) => a + m.protein, 0);
  const dayCarbs = dayMeals.reduce((a, m) => a + m.carbs, 0);
  const dayFat = dayMeals.reduce((a, m) => a + m.fat, 0);
  const plan = analytics.health.weightPlan;
  const calorieGoal = plan.calorieTarget ?? settings.calorieGoal;
  const proteinGoal = plan.proteinTarget;
  const repeats = recentMeals(snapshot.meals);
  const mealGroups = [
    ...MEAL_TYPES.map((type) => ({
      type,
      items: dayMeals.filter((meal) => meal.mealType === type),
    })),
    {
      type: "Other",
      items: dayMeals.filter(
        (meal) => !MEAL_TYPES.includes(meal.mealType as (typeof MEAL_TYPES)[number]),
      ),
    },
  ].filter((group) => group.items.length > 0);

  const calPct = Math.min(100, Math.round((dayCalories / Math.max(1, calorieGoal)) * 100));
  const proPct = Math.min(100, Math.round((dayProtein / Math.max(1, proteinGoal)) * 100));
  const weekSeries = analytics.health.dailyNutritionSeries;
  const weekOnTrackNote = (() => {
    if (plan.calorieTarget == null) {
      return "Log meals for about a week so your calorie target can lock in against your weight goal.";
    }
    const avg = analytics.health.weekAvgCalories;
    const target = plan.calorieTarget;
    const delta = avg - target;
    if (plan.direction === "gain") {
      if (delta >= -100) return `Week avg ${avg} kcal — on track for ${formatPaceAmount(pacePerWeekInUnit(plan.pace, unit))} ${unit}/week gain.`;
      return `Week avg ${avg} kcal — about ${Math.abs(delta)} kcal/day under your gain target.`;
    }
    if (plan.direction === "lose") {
      if (delta <= 100) return `Week avg ${avg} kcal — on track for ${formatPaceAmount(pacePerWeekInUnit(plan.pace, unit))} ${unit}/week loss.`;
      return `Week avg ${avg} kcal — about ${delta} kcal/day over your loss target.`;
    }
    if (plan.direction === "hold") {
      if (Math.abs(delta) <= 150) return `Week avg ${avg} kcal — holding near your weight goal.`;
      return `Week avg ${avg} kcal — ${delta > 0 ? "a bit high" : "a bit low"} vs your hold target.`;
    }
    return `Week avg ${avg} kcal vs ${target} kcal target.`;
  })();
  const trendWeights = analytics.health.weightTrendSeries.map((point) => point.weight);
  const chartMin =
    trendWeights.length > 0 ? Math.min(...trendWeights, settings.targetWeight) - 0.8 : 0;
  const chartMax =
    trendWeights.length > 0 ? Math.max(...trendWeights, settings.targetWeight) + 0.8 : 1;

  async function handleMetricSubmit(e: React.FormEvent) {
    e.preventDefault();
    const w = Number(metricForm.weight);
    if (!Number.isFinite(w) || w <= 0) return;
    await onLogMetric({
      logDate: metricForm.logDate,
      weight: w,
      bodyFatPercent: metricForm.bodyFatPercent ? Number(metricForm.bodyFatPercent) : null,
      sleepHours: metricForm.sleepHours ? Number(metricForm.sleepHours) : null,
      waterLiters: metricForm.waterLiters ? Number(metricForm.waterLiters) : null,
      energyLevel: metricForm.energyLevel ? Number(metricForm.energyLevel) : null,
      notes: "",
    });
  }

  function applyScannedAmount(
    product: FoodProduct,
    mode: AmountMode,
    countRaw: string,
    baseForm = mealForm,
  ) {
    const count = Number(countRaw);
    const grams = gramsFromAmount(product, mode, count) ?? product.servingGrams ?? 100;
    const macros = macrosForGrams(product.per100g, grams);
    return {
      ...baseForm,
      grams: String(grams),
      calories: String(macros.calories),
      protein: String(macros.protein),
      carbs: String(macros.carbs),
      fat: String(macros.fat),
    };
  }

  async function handleMealSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!mealForm.name.trim()) return;
    const grams = Number(mealForm.grams);
    await onAddMeal({
      logDate: mealLogDate,
      mealType: mealForm.mealType,
      name: mealForm.name.trim(),
      calories: Math.max(0, Math.round(Number(mealForm.calories) || 0)),
      protein: Math.max(0, Math.round(Number(mealForm.protein) || 0)),
      carbs: Math.max(0, Math.round(Number(mealForm.carbs) || 0)),
      fat: Math.max(0, Math.round(Number(mealForm.fat) || 0)),
      barcode: scanned?.barcode ?? null,
      grams: scanned && grams > 0 ? grams : null,
    });
    setFoodDay(mealLogDate);
    setMealForm(EMPTY_MEAL_FORM);
    setScanned(null);
    setScanError(null);
    setAmountCount("1");
    setMealOpen(false);
  }

  function handleMealDialogChange(open: boolean) {
    setMealOpen(open);
    if (!open) {
      setScanned(null);
      setScanError(null);
      setAmountCount("1");
    } else {
      setMealLogDate(foodDay);
    }
  }

  function updateAmountMode(mode: AmountMode) {
    setAmountMode(mode);
    if (!scanned) return;
    setMealForm(applyScannedAmount(scanned, mode, amountCount));
  }

  function updateAmountCount(value: string) {
    setAmountCount(value);
    if (!scanned) return;
    setMealForm(applyScannedAmount(scanned, amountMode, value));
  }

  function updateGrams(value: string) {
    setAmountMode("grams");
    setAmountCount(value);
    const next = { ...mealForm, grams: value };
    const grams = Number(value);
    if (scanned && Number.isFinite(grams) && grams > 0) {
      const m = macrosForGrams(scanned.per100g, grams);
      next.calories = String(m.calories);
      next.protein = String(m.protein);
      next.carbs = String(m.carbs);
      next.fat = String(m.fat);
    }
    setMealForm(next);
  }

  async function handleBarcodeDetected(code: string) {
    setScanOpen(false);
    setMealOpen(true);
    setScanBusy(true);
    setScanError(null);
    setScanned(null);
    try {
      const product = await onLookupBarcode(code);
      if (!product) {
        setScanError(`No nutrition data found for barcode ${code}. Enter the macros manually.`);
        return;
      }
      const mode = defaultAmountMode(product);
      const count = "1";
      setScanned(product);
      setAmountMode(mode);
      setAmountCount(count);
      setMealForm((f) => ({
        ...applyScannedAmount(product, mode, count, f),
        name: product.name.slice(0, 120),
      }));
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Barcode lookup failed.");
    } finally {
      setScanBusy(false);
    }
  }

  async function handleSuppSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!suppForm.name.trim()) return;
    await onAddSupplement({
      name: suppForm.name.trim(),
      dosage: suppForm.dosage.trim(),
      timing: suppForm.timing,
    });
    setSuppForm({ name: "", dosage: "", timing: "Morning" });
    setSuppOpen(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Physical Health</h1>
          <p className="text-sm text-muted-foreground">
            Synced with Gym Progress — track weight gain, nutrition, sleep, and daily tablets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => setMealOpen(true)}
            className="gap-1.5 bg-teal-600 text-white hover:bg-teal-700"
          >
            <Plus className="size-4" />
            Log Meal
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setSuppOpen(true)}
            className="gap-1.5"
          >
            <Pill className="size-4" />
            Add Tablet / Supp
          </Button>
        </div>
      </div>

      <IdealWeightCard
        key={plan.idealWeight}
        plan={plan}
        unit={unit}
        busy={busy}
        onSave={onSaveSettings}
      />

      {/* Weekly nutrition overview */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="size-4 text-teal-600 dark:text-teal-400" />
            This week&apos;s food
          </CardTitle>
          <p className="text-xs text-muted-foreground">{weekOnTrackNote}</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-xs text-muted-foreground">Avg calories</p>
              <p className="text-lg font-bold tabular-nums">{analytics.health.weekAvgCalories}</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-xs text-muted-foreground">Avg protein</p>
              <p className="text-lg font-bold tabular-nums">{analytics.health.weekAvgProtein}g</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-xs text-muted-foreground">Calorie days</p>
              <p className="text-lg font-bold tabular-nums">{analytics.health.calorieHitDays7d}/7</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-xs text-muted-foreground">Protein days</p>
              <p className="text-lg font-bold tabular-nums">{analytics.health.proteinHitDays7d}/7</p>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekSeries}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={36} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "0.75rem",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--card)",
                  }}
                />
                <Bar dataKey="calories" name="Calories" fill="#14b8a6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="protein" name="Protein g" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Nutrition & Macros */}
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Utensils className="size-4 text-teal-600 dark:text-teal-400" />
              Food &amp; macros
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {plan.calorieTarget != null
                ? `${dayCalories} / ${calorieGoal} kcal • ${Math.max(0, calorieGoal - dayCalories)} kcal left vs target`
                : plan.intakeNote}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setScanOpen(true)}
              disabled={scanBusy}
              className="gap-1.5"
            >
              <ScanBarcode className="size-4" />
              Scan
            </Button>
            <Button size="sm" onClick={() => setMealOpen(true)} className="gap-1.5">
              <Plus className="size-4" />
              Custom Meal
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            role="tablist"
            aria-label="Food day"
            className="inline-flex rounded-lg bg-muted p-1"
          >
            {[
              { id: today, label: "Today" },
              { id: yesterday, label: "Yesterday" },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={foodDay === option.id}
                onClick={() => setFoodDay(option.id)}
                className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
                  foodDay === option.id
                    ? "bg-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            ))}
            <Select
              value={weekSeries.some((d) => d.date === foodDay) ? foodDay : today}
              onValueChange={(value) => value && setFoodDay(value)}
            >
              <SelectTrigger className="h-8 w-[7.5rem] border-0 bg-transparent shadow-none" aria-label="Pick a day">
                <SelectValue placeholder="More days" />
              </SelectTrigger>
              <SelectContent>
                {[...weekSeries].reverse().map((day) => (
                  <SelectItem key={day.date} value={day.date}>
                    {dayHeading(day.date, today)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 rounded-lg bg-muted/50 p-3">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Calories</span>
                <span className="font-semibold tabular-nums">{calPct}%</span>
              </div>
              <p className="text-base font-bold tabular-nums">
                {dayCalories}{" "}
                <span className="text-xs font-normal text-muted-foreground">/ {calorieGoal}</span>
              </p>
              <Progress value={calPct} className="h-1.5" />
            </div>
            <div className="space-y-1.5 rounded-lg bg-muted/50 p-3">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Protein</span>
                <span className="font-semibold tabular-nums">{proPct}%</span>
              </div>
              <p className="text-base font-bold tabular-nums">
                {dayProtein}g{" "}
                <span className="text-xs font-normal text-muted-foreground">/ {proteinGoal}g</span>
              </p>
              <Progress value={proPct} className="h-1.5" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            Carbs {dayCarbs}g / {settings.carbsGoal}g · Fat {dayFat}g / {settings.fatGoal}g
            {" · "}
            {dayHeading(foodDay, today)}
          </p>

          {repeats.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Eat again</p>
              <div className="flex flex-wrap gap-2">
                {repeats.map((meal) => (
                  <Button
                    key={`${meal.mealType}-${meal.name}-${meal.calories}`}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    className="h-8 text-xs"
                    onClick={() =>
                      void onAddMeal({
                        logDate: foodDay,
                        mealType: meal.mealType,
                        name: meal.name,
                        calories: meal.calories,
                        protein: meal.protein,
                        carbs: meal.carbs,
                        fat: meal.fat,
                        barcode: meal.barcode,
                        grams: meal.grams,
                      })
                    }
                  >
                    + {meal.name}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {dayMeals.length === 0 ? (
            <div className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
              Nothing logged {foodDay === today ? "today" : `on ${dayHeading(foodDay, today).toLowerCase()}`}.
              Scan a barcode or add a meal.
            </div>
          ) : (
            <div className="space-y-4">
              {mealGroups.map((group) => (
                <div key={group.type}>
                  <p className="pb-1 text-xs font-medium text-muted-foreground">{group.type}</p>
                  <div className="divide-y">
                    {group.items.map((meal) => (
                      <div key={meal.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{meal.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                            {meal.grams != null && `${meal.grams}g • `}
                            {meal.calories} kcal • P {meal.protein}g • C {meal.carbs}g • F {meal.fat}g
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 text-muted-foreground hover:text-destructive"
                          onClick={() => onDeleteMeal(meal.id)}
                          aria-label={`Delete ${meal.name}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Top Health & Gym Synergy KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1.5">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <Scale className="size-3.5 text-teal-600 dark:text-teal-400" />
              Body Weight
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold tabular-nums">
              {analytics.health.latestMetric
                ? formatWeight(analytics.health.latestMetric.weight, unit)
                : "—"}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              7d trend:{" "}
              {analytics.health.rolling7dWeight
                ? formatWeight(analytics.health.rolling7dWeight, unit)
                : "—"}
            </p>
            {analytics.health.weightDeltaTotal !== null && (
              <Badge variant="secondary" className="text-[11px] tabular-nums">
                {analytics.health.weightDeltaTotal > 0 ? "+" : ""}
                {analytics.health.weightDeltaTotal} {unit} gained
              </Badge>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1.5">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <Utensils className="size-3.5 text-teal-600 dark:text-teal-400" />
              Today&apos;s Protein
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            <p className="text-2xl font-bold tabular-nums">
              {analytics.health.todayProtein}g
              <span className="text-sm font-normal text-muted-foreground">
                {" "}
                / {proteinGoal}g
              </span>
            </p>
            <Progress value={proPct} className="h-1.5" />
            <p className="text-xs text-muted-foreground">
              {Math.max(0, proteinGoal - analytics.health.todayProtein)}g left today
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1.5">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <Moon className="size-3.5 text-indigo-500" />
              Recovery (7d Avg)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold tabular-nums">
              {analytics.health.avgSleep7d ? `${analytics.health.avgSleep7d}h` : "—"}
            </p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
              <Droplets className="size-3 text-sky-500" />
              {analytics.health.avgWater7d
                ? `${analytics.health.avgWater7d}L water/day`
                : "Log hydration below"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1.5">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <Dumbbell className="size-3.5 text-amber-500" />
              Gym Sync
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold tabular-nums">
              {analytics.gym.workoutsThisWeek} / {settings.weeklyGymGoal}
            </p>
            <p className="text-xs text-muted-foreground">
              Trained this wk • {analytics.health.proteinHitDays7d}/7 protein days
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Daily Tablets & Supplements Stack */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Pill className="size-4 text-teal-600 dark:text-teal-400" />
              Daily Tablets &amp; Supplement Stack
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Tap to check off Creatine, vitamins, and electrolytes each day to keep your streaks alive.
            </p>
          </div>
          <Badge variant="outline" className="tabular-nums">
            {analytics.health.supplementsTakenToday}/{analytics.health.supplementsTotal} today
          </Badge>
        </CardHeader>
        <CardContent>
          {analytics.health.supplementsWithStatus.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No supplements in your stack yet. Add Creatine, Vitamin D, or Omega-3 above.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {analytics.health.supplementsWithStatus.map((sup) => (
                <div
                  key={sup.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition-all ${
                    sup.takenToday
                      ? "border-teal-500/40 bg-teal-500/[0.06]"
                      : "bg-card"
                  }`}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleSupplement(sup.id, !sup.takenToday)}
                    className="flex flex-1 items-center gap-3 text-left min-w-0"
                  >
                    <span
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        sup.takenToday
                          ? "border-teal-600 bg-teal-600 text-white"
                          : "border-muted-foreground/40"
                      }`}
                    >
                      {sup.takenToday && <Check className="size-4" />}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm font-semibold ${
                          sup.takenToday ? "line-through opacity-75" : ""
                        }`}
                      >
                        {sup.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {sup.dosage ? `${sup.dosage} • ` : ""}
                        {sup.timing}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {sup.streak > 0 && (
                      <span className="flex items-center gap-0.5 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-600 tabular-nums dark:text-amber-400">
                        <Flame className="size-3" />
                        {sup.streak}d
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-destructive"
                      onClick={() => onDeleteSupplement(sup.id)}
                      aria-label={`Remove ${sup.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Weight Trend Chart + Daily Check-In Form */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-base">Weight &amp; 7-Day Smoothed Trend</CardTitle>
              <p className="text-xs text-muted-foreground">
                Dashed line is {formatWeight(settings.targetWeight, unit)}. Amber dots mark gym days.
              </p>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            {analytics.health.weightTrendSeries.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Log your weigh-ins to track your body weight curve.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.health.weightTrendSeries}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    domain={[chartMin, chartMax]}
                    width={44}
                  />
                  <ReferenceLine
                    y={settings.targetWeight}
                    stroke="#0f766e"
                    strokeDasharray="4 4"
                  />
                  <Tooltip
                    formatter={(val, key) => [
                      `${Number(val).toFixed(1)} ${unit}`,
                      key === "trend" ? "7d Avg Trend" : "Scale Weight",
                    ]}
                    contentStyle={{
                      borderRadius: "0.75rem",
                      border: "1px solid var(--border)",
                      backgroundColor: "var(--card)",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="weight"
                    stroke="#94a3b8"
                    strokeWidth={1.5}
                    dot={(props) => {
                      const payload = props.payload as { trained?: boolean } | undefined;
                      const cx = Number(props.cx ?? 0);
                      const cy = Number(props.cy ?? 0);
                      return (
                        <circle
                          key={`dot-${props.index}`}
                          cx={cx}
                          cy={cy}
                          r={payload?.trained ? 4.5 : 3}
                          fill={payload?.trained ? "#f59e0b" : "#94a3b8"}
                        />
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="trend"
                    stroke="#14b8a6"
                    strokeWidth={2.5}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <HeartPulse className="size-4 text-teal-600 dark:text-teal-400" />
              Log Body Check-In
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleMetricSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1">
                  <Label>Date</Label>
                  <Input
                    type="date"
                    value={metricForm.logDate}
                    onChange={(e) =>
                      setMetricForm({ ...metricForm, logDate: e.target.value })
                    }
                    className="text-base sm:text-sm"
                    required
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label>Weight ({unit})</Label>
                  <Input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={metricForm.weight}
                    onChange={(e) =>
                      setMetricForm({ ...metricForm, weight: e.target.value })
                    }
                    placeholder="80.2"
                    className="text-base tabular-nums sm:text-sm"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="min-w-0 space-y-1">
                  <Label>Body Fat %</Label>
                  <Input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={metricForm.bodyFatPercent}
                    onChange={(e) =>
                      setMetricForm({ ...metricForm, bodyFatPercent: e.target.value })
                    }
                    placeholder="13.5"
                    className="text-base tabular-nums sm:text-sm"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label>Sleep (h)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={metricForm.sleepHours}
                    onChange={(e) =>
                      setMetricForm({ ...metricForm, sleepHours: e.target.value })
                    }
                    className="text-base tabular-nums sm:text-sm"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label>Water (L)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={metricForm.waterLiters}
                    onChange={(e) =>
                      setMetricForm({ ...metricForm, waterLiters: e.target.value })
                    }
                    className="text-base tabular-nums sm:text-sm"
                  />
                </div>
              </div>
              <Button type="submit" disabled={busy} className="w-full">
                Save Today&apos;s Check-In
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Log Custom Meal Dialog */}
      <Dialog open={mealOpen} onOpenChange={handleMealDialogChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Meal</DialogTitle>
            <DialogDescription>
              Add what you ate with macros, or scan a pack and say how much of it you had.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleMealSubmit} className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={scanBusy}
                onClick={() => setScanOpen(true)}
              >
                <ScanBarcode className="size-4" />
                {scanned ? "Scan another" : "Scan barcode"}
              </Button>
              {scanBusy && <p className="text-xs text-muted-foreground">Looking up barcode…</p>}
            </div>
            {scanError && (
              <p className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">{scanError}</p>
            )}
            {scanned && (
              <div className="rounded-lg bg-muted/60 p-3 text-xs">
                <p className="font-medium">
                  {scanned.name}
                  {scanned.brand && <span className="text-muted-foreground"> · {scanned.brand}</span>}
                </p>
                <p className="mt-0.5 text-muted-foreground tabular-nums">
                  Per 100g: {scanned.per100g.calories} kcal • P {scanned.per100g.protein}g • C{" "}
                  {scanned.per100g.carbs}g • F {scanned.per100g.fat}g
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {scanned.looksLikePack
                    ? `Looks like a pack${scanned.quantityLabel ? ` (${scanned.quantityLabel})` : ""}${
                        scanned.servingGrams ? ` · serving ~${scanned.servingGrams}g` : ""
                      }${scanned.servingsPerPack ? ` · ~${scanned.servingsPerPack} servings` : ""}.`
                    : scanned.servingGrams
                      ? `Serving size ~${scanned.servingGrams}g.`
                      : "Enter how much you ate."}{" "}
                  Macros update with the amount.
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Day</Label>
                <Select
                  value={mealLogDate}
                  onValueChange={(v) => {
                    if (v) setMealLogDate(v);
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Meal log date">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={today}>Today</SelectItem>
                    <SelectItem value={yesterday}>Yesterday</SelectItem>
                    {[...weekSeries]
                      .reverse()
                      .filter((day) => day.date !== today && day.date !== yesterday)
                      .map((day) => (
                        <SelectItem key={day.date} value={day.date}>
                          {dayHeading(day.date, today)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Meal</Label>
                <Select
                  value={mealForm.mealType}
                  onValueChange={(v) => {
                    if (v) setMealForm({ ...mealForm, mealType: v });
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Breakfast">Breakfast</SelectItem>
                    <SelectItem value="Lunch">Lunch</SelectItem>
                    <SelectItem value="Dinner">Dinner</SelectItem>
                    <SelectItem value="Post-Workout">Post-Workout</SelectItem>
                    <SelectItem value="Snack">Snack</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="min-w-0 space-y-1">
              <Label>Food / Dish</Label>
              <Input
                value={mealForm.name}
                onChange={(e) => setMealForm({ ...mealForm, name: e.target.value })}
                placeholder="e.g. Steak, rice & broccoli"
                required
              />
            </div>
            {scanned && (
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  {scanned.looksLikePack ? "How much of the pack are you eating?" : "How much are you eating?"}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0 space-y-1">
                    <Label>Measure</Label>
                    <Select
                      value={amountMode}
                      onValueChange={(v) => {
                        if (v === "serving" || v === "grams" || v === "pack") updateAmountMode(v);
                      }}
                    >
                      <SelectTrigger className="w-full" aria-label="Amount measure">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {scanned.servingGrams && (
                          <SelectItem value="serving">
                            Servings{scanned.servingGrams ? ` (~${scanned.servingGrams}g)` : ""}
                          </SelectItem>
                        )}
                        <SelectItem value="grams">Grams</SelectItem>
                        {(scanned.packGrams || scanned.servingsPerPack) && (
                          <SelectItem value="pack">Whole packs</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="meal-amount">
                      {amountMode === "serving"
                        ? "Servings"
                        : amountMode === "pack"
                          ? "Packs"
                          : "Grams"}
                    </Label>
                    <Input
                      id="meal-amount"
                      type="number"
                      inputMode="decimal"
                      min={amountMode === "grams" ? "1" : "0.25"}
                      step={amountMode === "grams" ? "1" : "0.25"}
                      value={amountMode === "grams" ? mealForm.grams : amountCount}
                      onChange={(e) =>
                        amountMode === "grams"
                          ? updateGrams(e.target.value)
                          : updateAmountCount(e.target.value)
                      }
                      required
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Logging {mealForm.grams || "—"}g
                  {amountMode === "serving" && scanned.servingGrams
                    ? ` (${amountCount || "?"} × ${scanned.servingGrams}g)`
                    : ""}
                  .
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="min-w-0 space-y-1">
                <Label>Calories</Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  value={mealForm.calories}
                  onChange={(e) => setMealForm({ ...mealForm, calories: e.target.value })}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Protein (g)</Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  value={mealForm.protein}
                  onChange={(e) => setMealForm({ ...mealForm, protein: e.target.value })}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Carbs (g)</Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  value={mealForm.carbs}
                  onChange={(e) => setMealForm({ ...mealForm, carbs: e.target.value })}
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Fat (g)</Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  value={mealForm.fat}
                  onChange={(e) => setMealForm({ ...mealForm, fat: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMealOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save Meal
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <BarcodeScannerDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        onDetected={handleBarcodeDetected}
      />

      {/* Add Supplement Dialog */}
      <Dialog open={suppOpen} onOpenChange={setSuppOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Tablet or Supplement</DialogTitle>
            <DialogDescription>
              Track daily supplements like Creatine, Vitamin D, or Zinc with streak counts.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSuppSubmit} className="space-y-3 pt-1">
            <div className="min-w-0 space-y-1">
              <Label>Name</Label>
              <Input
                value={suppForm.name}
                onChange={(e) => setSuppForm({ ...suppForm, name: e.target.value })}
                placeholder="e.g. Creatine Monohydrate"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Dosage</Label>
                <Input
                  value={suppForm.dosage}
                  onChange={(e) => setSuppForm({ ...suppForm, dosage: e.target.value })}
                  placeholder="e.g. 5g"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Timing</Label>
                <Select
                  value={suppForm.timing}
                  onValueChange={(v) => {
                    if (v) setSuppForm({ ...suppForm, timing: v });
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPLEMENT_TIMINGS.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSuppOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Add to Stack
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function IdealWeightCard({
  plan,
  unit,
  busy,
  onSave,
}: {
  plan: WeightPlan;
  unit: UserSettings["weightUnit"];
  busy: boolean;
  onSave: (patch: Partial<UserSettings>) => Promise<void>;
}) {
  const [ideal, setIdeal] = useState(String(plan.idealWeight));
  const parsed = Number(ideal);
  const canSave = Number.isFinite(parsed) && parsed >= 30 && parsed <= 500;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Scale className="size-4 text-teal-600 dark:text-teal-400" />
          Ideal weight
        </CardTitle>
        <p className="text-sm text-muted-foreground">{plan.headline}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSave) return;
            void onSave({ targetWeight: Math.round(parsed * 10) / 10 });
          }}
        >
          <div className="min-w-0 space-y-1">
            <Label htmlFor="ideal-weight">Ideal ({unit})</Label>
            <Input
              id="ideal-weight"
              type="number"
              step="0.1"
              inputMode="decimal"
              value={ideal}
              onChange={(event) => setIdeal(event.target.value)}
              className="w-32 tabular-nums"
            />
          </div>
          <Button type="submit" size="sm" disabled={busy || !canSave}>
            Save
          </Button>
        </form>

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Pace</p>
          <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="Weekly pace">
            {(["steady", "faster"] as const).map((pace) => {
              const label = `${formatPaceAmount(pacePerWeekInUnit(pace, unit))} ${unit} a week`;
              const selected = plan.pace === pace;
              return (
                <button
                  key={pace}
                  type="button"
                  aria-pressed={selected}
                  disabled={busy}
                  onClick={() => void onSave({ gainPace: pace })}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                    selected ? "bg-teal-600 text-white" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1 text-sm">
          <p>{plan.intakeNote}</p>
          {plan.nudgeNote && <p className="text-muted-foreground">{plan.nudgeNote}</p>}
          <p className="text-muted-foreground">{plan.proteinNote}</p>
          <p className="text-xs text-muted-foreground">
            About 7,700 kcal per kg. The 7-day trend is what checks the pace.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
