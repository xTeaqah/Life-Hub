"use client";

import { useState } from "react";
import {
  Activity,
  ArrowRight,
  Briefcase,
  Check,
  Clock,
  Dumbbell,
  Flame,
  HeartPulse,
  Pill,
  Play,
  Scale,
  Sparkles,
  Square,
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
  formatCurrencyExact,
  formatDuration,
  formatElapsedTimer,
  formatWeight,
} from "@/lib/format";
import type { HubSnapshot, WorkoutRoutine } from "@/lib/types";

export type HubSection = "overview" | "work" | "finances" | "gym" | "health";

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
  onToggleSupplement: (supplementId: string, taken: boolean) => Promise<void>;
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
  onToggleSupplement,
  onQuickWeighIn,
  onStartRoutine,
}: OverviewViewProps) {
  const { settings, today } = snapshot;
  const currency = settings.currency;
  const unit = settings.weightUnit;
  const active = analytics.activeSession;

  const [quickClient, setQuickClient] = useState(
    snapshot.workSessions[0]?.client || "Client Work",
  );
  const [quickProject, setQuickProject] = useState(
    snapshot.workSessions[0]?.project || "Deep Work",
  );
  const [quickRate, setQuickRate] = useState(String(settings.defaultHourlyRate));
  const [quickWeight, setQuickWeight] = useState(
    analytics.health.latestMetric ? String(analytics.health.latestMetric.weight) : "",
  );
  const [savingWeight, setSavingWeight] = useState(false);

  const liveEarned = active
    ? (elapsedSeconds / 3600) * active.hourlyRate
    : 0;

  const greeting = getGreeting();
  const displayName = settings.displayName || snapshot.viewer.name || "there";

  const proteinPct = Math.min(
    100,
    Math.round((analytics.health.todayProtein / Math.max(1, settings.proteinGoal)) * 100),
  );
  const calPct = Math.min(
    100,
    Math.round((analytics.health.todayCalories / Math.max(1, settings.calorieGoal)) * 100),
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

      {/* Live Work Clock-In / Clock-Out Command Strip */}
      <Card
        className={
          active
            ? "border-indigo-500/40 bg-indigo-500/[0.04] shadow-sm"
            : "shadow-xs"
        }
      >
        <CardContent className="p-4 sm:p-5">
          {active ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                <div className="relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                  <Clock className="size-5" />
                  <span className="absolute -top-1 -right-1 flex size-3">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex size-3 rounded-full bg-emerald-500" />
                  </span>
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{active.client}</span>
                    {active.project && (
                      <span className="text-xs text-muted-foreground">
                        • {active.project}
                      </span>
                    )}
                    <Badge
                      variant="outline"
                      className="border-indigo-500/30 text-indigo-600 dark:text-indigo-400"
                    >
                      {formatCurrency(active.hourlyRate, currency)}/hr
                    </Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums">
                      {formatElapsedTimer(elapsedSeconds)}
                    </span>
                    <span className="text-sm font-medium text-emerald-600 tabular-nums dark:text-emerald-400">
                      +{formatCurrencyExact(liveEarned, currency)} earned so far
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() => onClockOut(active.id)}
                  className="gap-2"
                >
                  <Square className="size-3.5 fill-current" />
                  Clock Out &amp; Sync to Finances
                </Button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onClockIn({
                  client: quickClient.trim() || "Client Work",
                  project: quickProject.trim(),
                  hourlyRate: Number(quickRate) || settings.defaultHourlyRate,
                });
              }}
              className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  <Briefcase className="size-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Ready to clock in?</p>
                  <p className="text-xs text-muted-foreground">
                    Clocking out automatically records your shift income in Finances.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={quickClient}
                  onChange={(e) => setQuickClient(e.target.value)}
                  placeholder="Client"
                  className="h-9 w-36 sm:w-40"
                  aria-label="Client name"
                />
                <Input
                  value={quickProject}
                  onChange={(e) => setQuickProject(e.target.value)}
                  placeholder="Project"
                  className="h-9 w-36 sm:w-44"
                  aria-label="Project name"
                />
                <Input
                  type="number"
                  step="1"
                  value={quickRate}
                  onChange={(e) => setQuickRate(e.target.value)}
                  placeholder="Rate/hr"
                  className="h-9 w-24 tabular-nums"
                  aria-label="Hourly rate"
                />
                <Button
                  type="submit"
                  disabled={busy}
                  className="h-9 gap-1.5 bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  <Play className="size-3.5 fill-current" />
                  Clock In
                </Button>
              </div>
            </form>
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
                Target: {formatWeight(settings.targetWeight, unit)}
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Protein today</span>
                <span className="font-medium tabular-nums">
                  {analytics.health.todayProtein}g / {settings.proteinGoal}g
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
            {analytics.insights.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Log a shift, workout, or meal to unlock cross-domain insights.
              </p>
            ) : (
              analytics.insights.map((item) => (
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
