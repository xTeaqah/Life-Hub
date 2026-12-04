"use client";

import { useState } from "react";
import {
  Activity,
  ArrowRight,
  Briefcase,
  Check,
  Dumbbell,
  Flame,
  HeartPulse,
  ListTodo,
  Pill,
  Scale,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import type { HubAnalytics } from "@/lib/analytics";
import {
  formatCurrency,
  formatDuration,
  formatWeight,
} from "@/lib/format";
import { TimeClock } from "@/components/hub/time-clock";
import { sortOpenTodos } from "@/components/hub/todos-view";
import type { HubSnapshot, UserSettings, WorkoutRoutine } from "@/lib/types";

export type HubSection = "overview" | "todos" | "work" | "finances" | "gym" | "health";

interface OverviewViewProps {
  snapshot: HubSnapshot;
  analytics: HubAnalytics;
  elapsedSeconds: number;
  busy: boolean;
  onNavigate: (section: HubSection) => void;
  onClockIn: (payload: {
    client: string;
    project: string;
    hourlyRate: number;
  }) => Promise<void>;
  onClockOut: (sessionId: string) => Promise<void>;
  onSaveSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onToggleSupplement: (supplementId: string, taken: boolean) => Promise<void>;
  onToggleTodo: (id: string, completed: boolean) => Promise<void>;
  onQuickWeighIn: (weight: number) => Promise<void>;
  onStartRoutine: (routine: WorkoutRoutine) => void;
}

export function OverviewView({
  snapshot,
  analytics,
  elapsedSeconds,
  busy,
  onNavigate,
  onClockIn,
  onClockOut,
  onSaveSettings,
  onToggleSupplement,
  onToggleTodo,
  onQuickWeighIn,
  onStartRoutine,
}: OverviewViewProps) {
  const { settings, today } = snapshot;
  const currency = settings.currency;
  const unit = settings.weightUnit;
  const active = analytics.activeSession;

  const [quickWeight, setQuickWeight] = useState(
    analytics.health.latestMetric ? String(analytics.health.latestMetric.weight) : "",
  );
  const [savingWeight, setSavingWeight] = useState(false);

  const insightItems = [
    ...snapshot.highlights.map((item) => ({
      id: item.id,
      domain: item.tab,
      title: item.title,
      detail: item.detail,
    })),
    ...analytics.insights.map((item) => ({
      id: item.id,
      domain: item.domain as HubSection,
      title: item.title,
      detail: item.detail,
    })),
  ].slice(0, 7);

  const dueTodos = sortOpenTodos(
    snapshot.todos.filter((t) => !t.completedAt && t.dueDate !== null && t.dueDate <= today),
  );

  const greeting = getGreeting();
  const displayName = settings.displayName || snapshot.viewer.name || "there";

  const proteinTarget = analytics.health.weightPlan.proteinTarget;
  const calorieTarget = analytics.health.weightPlan.calorieTarget ?? settings.calorieGoal;
  const proteinPct = Math.min(
    100,
    Math.round((analytics.health.todayProtein / Math.max(1, proteinTarget)) * 100),
  );
  const calPct = Math.min(
    100,
    Math.round((analytics.health.todayCalories / Math.max(1, calorieTarget)) * 100),
  );
  const monthWorkPct = Math.min(
    100,
    Math.round(
      (analytics.work.monthGrossEarnings / Math.max(1, settings.monthlyIncomeGoal)) * 100,
    ),
  );
  const gymWeekPct = Math.min(
    100,
    Math.round(
      (analytics.gym.workoutsThisWeek / Math.max(1, settings.weeklyGymGoal)) * 100,
    ),
  );

  async function handleQuickWeightSubmit(e: React.FormEvent) {
    e.preventDefault();
    const w = Number(quickWeight);
    if (!Number.isFinite(w) || w <= 0) return;
    setSavingWeight(true);
    try {
      await onQuickWeighIn(w);
    } finally {
      setSavingWeight(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Command Hero */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {formatFullDate(today)}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {greeting}, {displayName.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your daily pulse across work, wealth, training, and recovery.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 shadow-xs">
          <div className="flex size-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Activity className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Daily Momentum
              </span>
              <Badge variant="secondary" className="tabular-nums font-semibold">
                {analytics.momentumScore}/100
              </Badge>
            </div>
            <div className="mt-1.5 w-36">
              <Progress value={analytics.momentumScore} className="h-1.5" />
            </div>
          </div>
        </div>
      </div>

      <TimeClock
        settings={settings}
        active={active}
        elapsedSeconds={elapsedSeconds}
        busy={busy}
        onClockIn={onClockIn}
        onClockOut={onClockOut}
        onSaveSettings={onSaveSettings}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <span className="flex size-7 items-center justify-center rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <ListTodo className="size-4" />
            </span>
            Today&apos;s Tasks
          </CardTitle>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-xs text-muted-foreground"
            onClick={() => onNavigate("todos")}
          >
            All tasks
            <ArrowRight className="size-3.5" />
          </Button>
        </CardHeader>
        <CardContent className="space-y-1">
          {dueTodos.length === 0 ? (
            <p className="py-1 text-sm text-muted-foreground">
              Nothing due today. Add a task with a due date and it will show up here.
            </p>
          ) : (
            dueTodos.slice(0, 5).map((todo) => (
              <div key={todo.id} className="flex items-center gap-3 py-1">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={false}
                  aria-label={`Complete "${todo.title}"`}
                  disabled={busy}
                  onClick={() => void onToggleTodo(todo.id, true)}
                  className="size-5 shrink-0 rounded-full border-2 border-muted-foreground/40 transition-colors hover:border-emerald-500"
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{todo.title}</span>
                {todo.dueDate !== null && todo.dueDate < today && (
                  <Badge variant="secondary" className="text-[10px] text-red-600 dark:text-red-400">
                    Overdue
                  </Badge>
                )}
              </div>
            ))
          )}
          {dueTodos.length > 5 && (
            <button
              type="button"
              onClick={() => onNavigate("todos")}
              className="pt-1 text-xs text-muted-foreground hover:text-foreground"
            >
              +{dueTodos.length - 5} more
            </button>
          )}
        </CardContent>
      </Card>

      {/* 4 Core Pillar Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* WORK PILLAR */}
        <Card
          className="group cursor-pointer transition-all hover:border-indigo-500/40 hover:shadow-md"
          onClick={() => onNavigate("work")}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <span className="flex size-7 items-center justify-center rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Briefcase className="size-4" />
              </span>
              My Work
            </CardTitle>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-2xl font-bold tracking-tight tabular-nums">
                {formatCurrency(analytics.work.weekEarnings, currency)}
              </p>
              <p className="text-xs text-muted-foreground">
                This week • {formatDuration(analytics.work.weekMinutes)} logged
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Month gross</span>
                <span className="font-medium tabular-nums">
                  {formatCurrency(analytics.work.monthGrossEarnings, currency)} ({monthWorkPct}%)
                </span>
              </div>
              <Progress value={monthWorkPct} className="h-1.5" />
            </div>
            <p className="text-xs text-muted-foreground">
              Est. tax pot:{" "}
              <span className="font-medium text-foreground tabular-nums">
                {formatCurrency(analytics.work.estimatedTaxReserve, currency)}
              </span>
            </p>
          </CardContent>
        </Card>

        {/* FINANCES PILLAR */}
        <Card
          className="group cursor-pointer transition-all hover:border-emerald-500/40 hover:shadow-md"
          onClick={() => onNavigate("finances")}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <span className="flex size-7 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Wallet className="size-4" />
              </span>
              Finances
            </CardTitle>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p
                className={`text-2xl font-bold tracking-tight tabular-nums ${
                  analytics.finances.monthNetCashFlow >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {analytics.finances.monthNetCashFlow >= 0 ? "+" : ""}
                {formatCurrency(analytics.finances.monthNetCashFlow, currency)}
              </p>
              <p className="text-xs text-muted-foreground">
                Monthly net • {analytics.finances.savingsRatePercent}% savings rate
              </p>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs">
              <span className="text-muted-foreground">Wealth goals</span>
              <span className="font-semibold tabular-nums">
                {formatCurrency(analytics.finances.totalWealth, currency)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {analytics.finances.overBudgetCount > 0 ? (
                <span className="font-medium text-rose-600 dark:text-rose-400">
                  {analytics.finances.overBudgetCount} budget over limit
                </span>
              ) : (
                <span>
                  Spent {formatCurrency(analytics.finances.monthExpenses, currency)} this month
                </span>
              )}
            </p>
          </CardContent>
        </Card>

        {/* GYM PILLAR */}
        <Card
          className="group cursor-pointer transition-all hover:border-amber-500/40 hover:shadow-md"
          onClick={() => onNavigate("gym")}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <span className="flex size-7 items-center justify-center rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Dumbbell className="size-4" />
              </span>
              Gym Progress
            </CardTitle>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-2xl font-bold tracking-tight tabular-nums">
                {analytics.gym.workoutsThisWeek} / {settings.weeklyGymGoal}
              </p>
              <p className="text-xs text-muted-foreground">
                Workouts this week •{" "}
                {Math.round(analytics.gym.weekVolume).toLocaleString()} {unit} vol
              </p>
            </div>
            <Progress value={gymWeekPct} className="h-1.5" />
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <p className="truncate text-xs text-muted-foreground">
                Next:{" "}
                <span className="font-medium text-foreground">
                  {analytics.gym.nextRoutine?.name.split("—")[0]?.trim() || "Create routine"}
                </span>
              </p>
              {analytics.gym.nextRoutine && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-6 px-2 text-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartRoutine(analytics.gym.nextRoutine!);
                  }}
                >
                  Start
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* HEALTH PILLAR */}
        <Card
          className="group cursor-pointer transition-all hover:border-teal-500/40 hover:shadow-md"
          onClick={() => onNavigate("health")}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <span className="flex size-7 items-center justify-center rounded-md bg-teal-500/10 text-teal-600 dark:text-teal-400">
                <HeartPulse className="size-4" />
              </span>
              Physical Health
            </CardTitle>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-bold tracking-tight tabular-nums">
                  {analytics.health.latestMetric
                    ? formatWeight(analytics.health.latestMetric.weight, unit)
                    : "—"}
                </p>
                {analytics.health.weightDelta14d !== null && (
                  <Badge
                    variant="secondary"
                    className="text-[11px] font-medium tabular-nums"
                  >
                    {analytics.health.weightDelta14d > 0 ? "+" : ""}
                    {analytics.health.weightDelta14d} {unit} (14d)
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {analytics.health.weightPlan.headline}
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Protein today</span>
                <span className="font-medium tabular-nums">
                  {analytics.health.todayProtein}g / {proteinTarget}g
                </span>
              </div>
              <Progress value={proteinPct} className="h-1.5" />
            </div>
            <p className="text-xs text-muted-foreground">
              Tablets:{" "}
              <span className="font-medium text-foreground tabular-nums">
                {analytics.health.supplementsTakenToday}/{analytics.health.supplementsTotal} taken
              </span>{" "}
              • {calPct}% kcal
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Interactive Daily Habits + Smart Insights */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Today's Tablets & Quick Weigh-in */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Pill className="size-4 text-teal-600 dark:text-teal-400" />
                Today&apos;s Tablets &amp; Daily Check-In
              </CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">
                One-tap daily habits — check off creatine, vitamins, and today&apos;s weight.
              </p>
            </div>
            <Badge variant="outline" className="tabular-nums">
              {analytics.health.supplementsTakenToday}/{analytics.health.supplementsTotal} done
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {analytics.health.supplementsWithStatus.length === 0 ? (
              <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                No supplements added yet.{" "}
                <button
                  type="button"
                  onClick={() => onNavigate("health")}
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  Add your stack in Physical Health
                </button>
                .
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {analytics.health.supplementsWithStatus.map((sup) => (
                  <button
                    key={sup.id}
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleSupplement(sup.id, !sup.takenToday)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-all ${
                      sup.takenToday
                        ? "border-teal-500/40 bg-teal-500/[0.06]"
                        : "bg-card hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          sup.takenToday
                            ? "border-teal-600 bg-teal-600 text-white"
                            : "border-muted-foreground/40"
                        }`}
                      >
                        {sup.takenToday && <Check className="size-3" />}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm font-medium ${
                            sup.takenToday ? "line-through opacity-75" : ""
                          }`}
                        >
                          {sup.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {sup.dosage ? `${sup.dosage} • ` : ""}
                          {sup.timing}
                        </p>
                      </div>
                    </div>
                    {sup.streak > 0 && (
                      <span className="ml-2 flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 tabular-nums dark:text-amber-400">
                        <Flame className="size-3" />
                        {sup.streak}d
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Quick Weigh-In Row */}
            <form
              onSubmit={handleQuickWeightSubmit}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 p-3"
            >
              <div className="flex items-center gap-2 text-sm">
                <Scale className="size-4 text-teal-600 dark:text-teal-400" />
                <span className="font-medium">Quick weigh-in</span>
                <span className="text-xs text-muted-foreground">
                  ({analytics.health.rolling7dWeight
                    ? `7d avg ${analytics.health.rolling7dWeight.toFixed(1)} ${unit}`
                    : "no logs yet"})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  step="0.1"
                  value={quickWeight}
                  onChange={(e) => setQuickWeight(e.target.value)}
                  placeholder={`Weight (${unit})`}
                  className="h-8 w-28 bg-background tabular-nums"
                  aria-label="Today's weight"
                />
                <Button type="submit" size="sm" disabled={savingWeight || !quickWeight}>
                  {savingWeight ? "Saving..." : "Log"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Smart Cross-Domain Insights */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-indigo-600 dark:text-indigo-400" />
              Smart Life Insights
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Live signals connecting your work, finances, training, and nutrition.
            </p>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {insightItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Log a shift, workout, or meal to unlock cross-domain insights.
              </p>
            ) : (
              insightItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.domain)}
                  className="flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted/50"
                >
                  <span
                    className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md ${
                      item.domain === "work"
                        ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                        : item.domain === "finances"
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : item.domain === "gym"
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "bg-teal-500/10 text-teal-600 dark:text-teal-400"
                    }`}
                  >
                    <TrendingUp className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-snug">{item.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function formatFullDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
