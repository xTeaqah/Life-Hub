"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  Briefcase,
  CheckCircle2,
  Clock,
  HeartPulse,
  LayoutGrid,
  LogOut,
  Moon,
  RefreshCw,
  Settings2,
  Share,
  Smartphone,
  Sparkles,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { computeHubAnalytics } from "@/lib/analytics";
import { formatCurrencyExact, formatElapsedTimer } from "@/lib/format";
import type { FoodProduct } from "@/lib/food";
import type { HubSnapshot, RoutineExercise, UserSettings, WorkoutRoutine } from "@/lib/types";
import { computeSessionEarnings } from "@/lib/work-pay";
import { FinancesView } from "./finances-view";
import { GymView } from "./gym-view";
import { HealthView } from "./health-view";
import { sectionFromUrl } from "@/lib/deep-link";
import { type HubSection, OverviewView } from "./overview-view";
import { NotificationsDialog } from "./notifications-dialog";
import { SettingsDialog } from "./settings-dialog";
import { StreakBadge } from "./streak-badge";
import { SignInScreen } from "./sign-in-screen";
import { type NewTodoPayload, TodosView } from "./todos-view";
import { WorkView } from "./work-view";

type NavId = "overview" | "work" | "finances" | "body";

const NAV_ITEMS: {
  id: NavId;
  label: string;
  shortLabel: string;
  icon: typeof LayoutGrid;
  activeClass: string;
}[] = [
  {
    id: "overview",
    label: "Today",
    shortLabel: "Today",
    icon: LayoutGrid,
    activeClass: "text-foreground",
  },
  {
    id: "work",
    label: "My Work",
    shortLabel: "Work",
    icon: Briefcase,
    activeClass: "text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "finances",
    label: "Finances",
    shortLabel: "Money",
    icon: Wallet,
    activeClass: "text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "body",
    label: "Body",
    shortLabel: "Body",
    icon: HeartPulse,
    activeClass: "text-teal-600 dark:text-teal-400",
  },
];

function navIsActive(id: NavId, tab: HubSection): boolean {
  if (id === "body") return tab === "gym" || tab === "health";
  if (id === "overview") return tab === "overview" || tab === "todos";
  return tab === id;
}

async function describeFailure(res: Response): Promise<{ mode: string | null; message: string }> {
  const body = (await res.json().catch(() => null)) as { error?: string; mode?: string } | null;
  return {
    mode: body?.mode ?? null,
    message: body?.error ?? `Failed to load hub (${res.status})`,
  };
}

export function LifeHubApp() {
  const [snapshot, setSnapshot] = useState<HubSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [passwordSignIn, setPasswordSignIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<HubSection>("overview");
  const [darkMode, setDarkMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [routineToStart, setRoutineToStart] = useState<WorkoutRoutine | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Detect theme preference & standalone PWA mode after mount
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const saved = window.localStorage.getItem("life-hub-theme");
      const prefersDark =
        saved === "dark" ||
        (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
      setDarkMode(prefersDark);
      document.documentElement.classList.toggle("dark", prefersDark);

      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsStandalone(standalone);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // A notification link opens the section it is about, whether the app was closed or open.
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const section = sectionFromUrl(window.location.href);
      if (!section) return;
      setActiveTab(section);
      window.history.replaceState(null, "", window.location.pathname);
    });
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type !== "open-url" || typeof data.url !== "string") return;
      const section = sectionFromUrl(data.url);
      if (section) setActiveTab(section);
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      window.cancelAnimationFrame(raf);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, []);

  function toggleTheme() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      window.localStorage.setItem("life-hub-theme", next ? "dark" : "light");
      return next;
    });
  }

  const fetchHub = useCallback(async () => {
    try {
      const res = await fetch("/api/hub", { cache: "no-store" });
      if (!res.ok) {
        const failure = await describeFailure(res);
        if (res.status === 401 || res.status === 403) {
          setPasswordSignIn(failure.mode === "password");
          setAuthRequired(true);
          setLoading(false);
          return;
        }
        throw new Error(failure.message);
      }
      const data = (await res.json()) as HubSnapshot;
      setSnapshot(data);
      setError(null);
      setAuthRequired(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Life Hub.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/hub", { cache: "no-store" })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          const failure = await describeFailure(res);
          if (!active) return;
          if (res.status === 401 || res.status === 403) {
            setPasswordSignIn(failure.mode === "password");
            setAuthRequired(true);
            return;
          }
          throw new Error(failure.message);
        }
        const data = (await res.json()) as HubSnapshot;
        if (!active) return;
        setSnapshot(data);
        setError(null);
        setAuthRequired(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load Life Hub.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const analytics = useMemo(
    () => (snapshot ? computeHubAnalytics(snapshot) : null),
    [snapshot],
  );

  // Tick every second only when an active work shift is running
  useEffect(() => {
    if (!analytics?.activeSession) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [analytics?.activeSession]);

  const elapsedSeconds = analytics?.activeSession
    ? Math.max(
        0,
        Math.floor(
          (nowMs - new Date(analytics.activeSession.clockIn).getTime()) / 1000,
        ),
      )
    : 0;

  async function mutate(
    url: string,
    options: RequestInit,
    successMessage?: string,
  ): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        ...options,
        headers: {
          "content-type": "application/json",
          ...(options.headers ?? {}),
        },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Request failed (${res.status})`);
      }
      const next = (await res.json()) as HubSnapshot;
      setSnapshot(next);
      if (successMessage) showToast(successMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  // Domain action handlers
  async function handleSaveSettings(patch: Partial<UserSettings>) {
    await mutate(
      "/api/settings",
      { method: "PATCH", body: JSON.stringify(patch) },
      "Targets & preferences saved",
    );
  }

  async function handleSampleData(action: "clear" | "seed") {
    await mutate(
      "/api/sample-data",
      { method: "POST", body: JSON.stringify({ action }) },
      action === "clear" ? "Sample data cleared — ready for your data" : "Sample data loaded",
    );
  }

  async function handleClockIn(payload: {
    client: string;
    project: string;
    hourlyRate: number;
    notes?: string;
  }) {
    await mutate(
      "/api/work/sessions",
      {
        method: "POST",
        body: JSON.stringify({ action: "clock_in", ...payload }),
      },
      `Clocked in for ${payload.client}`,
    );
  }

  async function handleClockOut(sessionId: string, notes?: string) {
    await mutate(
      "/api/work/sessions",
      {
        method: "POST",
        body: JSON.stringify({ action: "clock_out", sessionId, notes }),
      },
      "Clocked out — earnings synced to Finances",
    );
  }

  async function handleLogManualShift(payload: {
    client: string;
    project: string;
    hourlyRate: number;
    durationMinutes: number;
    date: string;
    notes: string;
  }) {
    await mutate(
      "/api/work/sessions",
      {
        method: "POST",
        body: JSON.stringify({ action: "log_manual", ...payload }),
      },
      "Shift saved & synced to Finances",
    );
  }

  async function handleDeleteSession(id: string) {
    await mutate(
      `/api/work/sessions/${id}`,
      { method: "DELETE" },
      "Work session removed",
    );
  }

  async function handleEditSession(
    id: string,
    payload: {
      client: string;
      project: string;
      hourlyRate: number;
      durationMinutes: number;
      notes: string;
    },
  ) {
    await mutate(
      `/api/work/sessions/${id}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      "Shift updated & synced to Finances",
    );
  }

  async function handleMarkPaid(payment: {
    sessionIds: string[];
    expenseIds: string[];
    incomeIds: string[];
    account: "bank" | "cash";
  }) {
    await mutate(
      "/api/work/payments",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "mark_paid", ...payment }),
      },
      payment.account === "bank" ? "Marked as paid. Added to your bank" : "Marked as paid. Added to your cash",
    );
  }

  async function handleUndoPayment() {
    await mutate(
      "/api/work/payments",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "undo_last" }),
      },
      "Last payment undone",
    );
  }

  async function handleAddTransaction(payload: {
    type: "income" | "expense";
    source: "personal" | "work_expense";
    category: string;
    description: string;
    amount: number;
    txDate: string;
    taxDeductible: boolean;
    countsTowardOwed?: boolean;
    paidFrom?: "bank" | "cash";
  }) {
    await mutate(
      "/api/finances/transactions",
      { method: "POST", body: JSON.stringify(payload) },
      payload.source === "work_expense"
        ? "Work expense saved & synced to Finances"
        : "Transaction logged",
    );
  }

  async function handleDeleteTransaction(id: string) {
    await mutate(
      `/api/finances/transactions/${id}`,
      { method: "DELETE" },
      "Transaction deleted",
    );
  }

  async function handleSetIncomeOwed(id: string, countsTowardOwed: boolean) {
    await mutate(
      `/api/finances/transactions/${id}`,
      { method: "PATCH", body: JSON.stringify({ countsTowardOwed }) },
      countsTowardOwed
        ? "Added to what you're owed"
        : "Removed from what you're owed. Your bank and cash did not change",
    );
  }

  async function handleMoveAccount(id: string, account: "bank" | "cash") {
    await mutate(
      `/api/finances/transactions/${id}`,
      { method: "PATCH", body: JSON.stringify({ paidFrom: account }) },
      account === "bank" ? "Switched to bank" : "Switched to cash",
    );
  }

  async function handleTransfer(payload: {
    from: "bank" | "cash";
    to: "bank" | "cash";
    amount: number;
  }) {
    await mutate(
      "/api/finances/transfer",
      { method: "POST", body: JSON.stringify(payload) },
      payload.to === "cash" ? "Moved to cash" : "Moved to bank",
    );
  }

  async function handleSaveBalances(payload: { bankBalance?: number; cashBalance?: number }) {
    await mutate(
      "/api/finances/balances",
      { method: "PATCH", body: JSON.stringify(payload) },
      "Balance saved",
    );
  }

  async function handleSaveBudget(payload: { category: string; monthlyLimit: number }) {
    await mutate(
      "/api/finances/budgets",
      { method: "POST", body: JSON.stringify(payload) },
      `Budget set for ${payload.category}`,
    );
  }

  async function handleDeleteBudget(id: string) {
    await mutate(`/api/finances/budgets/${id}`, { method: "DELETE" }, "Budget removed");
  }

  async function handleSaveBill(payload: {
    id?: string;
    name: string;
    category: string;
    amount: number;
    dayOfMonth: number;
    paidFrom: "bank" | "cash";
  }) {
    const { id, ...body } = payload;
    await mutate(
      id ? `/api/finances/bills/${id}` : "/api/finances/bills",
      { method: id ? "PATCH" : "POST", body: JSON.stringify(body) },
      id ? "Bill updated" : "Bill added",
    );
  }

  async function handleToggleBill(id: string, enabled: boolean) {
    await mutate(
      `/api/finances/bills/${id}`,
      { method: "PATCH", body: JSON.stringify({ enabled }) },
      enabled ? "Bill switched on" : "Bill paused",
    );
  }

  async function handleDeleteBill(id: string) {
    await mutate(`/api/finances/bills/${id}`, { method: "DELETE" }, "Bill removed");
  }

  async function handleAddGoal(payload: {
    name: string;
    category: string;
    currentAmount: number;
    targetAmount: number;
    monthlyContribution: number;
  }) {
    await mutate(
      "/api/finances/goals",
      { method: "POST", body: JSON.stringify(payload) },
      "Wealth goal created",
    );
  }

  async function handleContributeGoal(id: string, addAmount: number) {
    await mutate(
      `/api/finances/goals/${id}`,
      { method: "PATCH", body: JSON.stringify({ addAmount }) },
      "Wealth goal updated",
    );
  }

  async function handleDeleteGoal(id: string) {
    await mutate(`/api/finances/goals/${id}`, { method: "DELETE" }, "Goal removed");
  }

  async function handleSaveRoutine(payload: {
    id?: string;
    name: string;
    focus: string;
    exercises: RoutineExercise[];
  }) {
    await mutate(
      "/api/gym/routines",
      { method: "POST", body: JSON.stringify(payload) },
      "Workout routine saved",
    );
  }

  async function handleDeleteRoutine(id: string) {
    await mutate(`/api/gym/routines/${id}`, { method: "DELETE" }, "Routine deleted");
  }

  async function handleLogWorkout(payload: {
    routineId: string | null;
    routineName: string;
    workoutDate: string;
    durationMinutes: number;
    notes: string;
    sets: { exerciseName: string; weight: number; reps: number; rpe?: number | null }[];
  }) {
    await mutate(
      "/api/gym/workouts",
      { method: "POST", body: JSON.stringify(payload) },
      "Workout logged — PRs updated!",
    );
  }

  async function handleDeleteWorkout(id: string) {
    await mutate(`/api/gym/workouts/${id}`, { method: "DELETE" }, "Workout deleted");
  }

  async function handleLogMetric(payload: {
    logDate: string;
    weight: number;
    bodyFatPercent: number | null;
    sleepHours: number | null;
    waterLiters: number | null;
    energyLevel: number | null;
    notes: string;
  }) {
    await mutate(
      "/api/health/metrics",
      { method: "POST", body: JSON.stringify(payload) },
      "Body check-in saved",
    );
  }

  async function handleLookupBarcode(barcode: string): Promise<FoodProduct | null> {
    const res = await fetch(`/api/food/barcode/${encodeURIComponent(barcode)}`, {
      cache: "no-store",
    });
    if (res.status === 404) return null;
    const body = (await res.json().catch(() => null)) as
      | { product?: FoodProduct; error?: string }
      | null;
    if (!res.ok || !body?.product) {
      throw new Error(body?.error || `Barcode lookup failed (${res.status})`);
    }
    return body.product;
  }

  async function handleAddMeal(payload: {
    logDate: string;
    mealType: string;
    name: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    barcode?: string | null;
    grams?: number | null;
  }) {
    await mutate(
      "/api/health/meals",
      { method: "POST", body: JSON.stringify(payload) },
      `Logged ${payload.name}`,
    );
  }

  async function handleDeleteMeal(id: string) {
    await mutate(`/api/health/meals/${id}`, { method: "DELETE" }, "Meal removed");
  }

  async function handleAddSupplement(payload: {
    name: string;
    dosage: string;
    timing: string;
  }) {
    await mutate(
      "/api/health/supplements",
      { method: "POST", body: JSON.stringify({ action: "create", ...payload }) },
      `Added ${payload.name}`,
    );
  }

  async function handleToggleSupplement(supplementId: string, taken: boolean) {
    if (!snapshot) return;
    await mutate(
      "/api/health/supplements",
      {
        method: "POST",
        body: JSON.stringify({
          action: "toggle_log",
          supplementId,
          logDate: snapshot.today,
          taken,
        }),
      },
      taken ? "Tablet checked off" : "Unchecked",
    );
  }

  async function handleDeleteSupplement(id: string) {
    await mutate(
      `/api/health/supplements/${id}`,
      { method: "DELETE" },
      "Supplement removed",
    );
  }

  async function handleAddTodo(payload: NewTodoPayload) {
    await mutate(
      "/api/todos",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
      payload.repeatDays ? "Repeating task added" : "Task added",
    );
  }

  async function handleToggleTodo(id: string, completed: boolean) {
    await mutate(
      `/api/todos/${id}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ completed }),
      },
      completed ? "Task completed" : "Task reopened",
    );
  }

  async function handleDeleteTodo(id: string) {
    await mutate(`/api/todos/${id}`, { method: "DELETE" }, "Task deleted");
  }

  async function handleToggleSeries(id: string, enabled: boolean) {
    await mutate(
      `/api/todos/series/${id}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled }),
      },
      enabled ? "Repeating task resumed" : "Repeating task paused",
    );
  }

  async function handleStopSeries(id: string) {
    await mutate(`/api/todos/series/${id}`, { method: "DELETE" }, "Repeating task stopped");
  }

  async function handleClearCompletedTodos() {
    await mutate("/api/todos", { method: "DELETE" }, "Completed tasks cleared");
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setSnapshot(null);
    setPasswordSignIn(true);
    setAuthRequired(true);
  }

  function handleStartRoutineFromOverview(routine: WorkoutRoutine) {
    setRoutineToStart(routine);
    setActiveTab("gym");
  }

  // Loading state
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md space-y-4 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="size-6 animate-pulse" />
          </div>
          <p className="text-sm font-medium text-muted-foreground">
            Loading your Life Hub...
          </p>
        </div>
      </div>
    );
  }

  if (authRequired && passwordSignIn) {
    return <SignInScreen onSignedIn={fetchHub} />;
  }

  // Signed-out fallback state
  if (authRequired) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm rounded-2xl border bg-card p-6 text-center shadow-sm">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Sparkles className="size-6" />
          </div>
          <h1 className="mt-4 text-lg font-semibold">Sign in to Life Hub</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Your work, finances, gym logs, and physical health data are private to your
            account. Please sign in to continue.
          </p>
          <Button className="mt-5 w-full" onClick={() => void fetchHub()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  // Fatal load error
  if (!snapshot || !analytics) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm rounded-2xl border bg-card p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto size-10 text-destructive" />
          <h1 className="mt-3 text-lg font-semibold">Could not open Life Hub</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {error || "Something went wrong loading your workspace."}
          </p>
          <Button className="mt-4 w-full gap-2" onClick={() => void fetchHub()}>
            <RefreshCw className="size-4" />
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  const activeShift = analytics.activeSession;
  const activeShiftEarned = activeShift
    ? computeSessionEarnings(Math.floor(elapsedSeconds / 60), activeShift.hourlyRate).earnings
    : 0;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen">
        {/* Desktop Left Navigation Rail */}
        <aside className="hidden w-64 shrink-0 flex-col border-r bg-sidebar lg:flex">
          <div className="flex h-16 items-center gap-2.5 border-b px-5">
            <div className="flex size-8 items-center justify-center rounded-xl bg-foreground text-background">
              <Sparkles className="size-4" />
            </div>
            <div>
              <p className="text-sm font-semibold leading-none">Life Hub</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Personal OS</p>
            </div>
            <div className="ml-auto">
              <StreakBadge streak={snapshot.streak} />
            </div>
          </div>

          <nav className="flex-1 space-y-1 p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = navIsActive(item.id, activeTab);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setActiveTab(
                      item.id === "body"
                        ? activeTab === "gym" || activeTab === "health"
                          ? activeTab
                          : "gym"
                        : item.id,
                    )
                  }
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-2xs"
                      : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className={`size-4 ${isActive ? item.activeClass : ""}`} />
                    {item.label}
                  </span>
                  {item.id === "work" && activeShift && (
                    <span className="flex size-2 rounded-full bg-emerald-500" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Live Shift Mini-Card in Desktop Rail */}
          {activeShift && (
            <div className="mx-3 mb-3 rounded-xl border border-indigo-500/30 bg-indigo-500/[0.06] p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                  <Clock className="size-3.5" />
                  Clocked In
                </span>
                <span className="text-xs font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                  +{formatCurrencyExact(activeShiftEarned, snapshot.settings.currency)}
                </span>
              </div>
              <p className="mt-0.5 font-mono text-base font-bold tabular-nums">
                {formatElapsedTimer(elapsedSeconds)}
              </p>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => void handleClockOut(activeShift.id)}
                className="mt-2 h-7 w-full text-xs"
              >
                Clock Out
              </Button>
            </div>
          )}

          <div className="space-y-1 border-t p-3">
            <SettingsDialog settings={snapshot.settings} onSave={handleSaveSettings} />
            <NotificationsDialog />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setInstallGuideOpen(true)}
              className="w-full justify-start gap-2"
            >
              <Smartphone className="size-4" />
              Use on iPhone
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleTheme}
              className="w-full justify-start gap-2"
            >
              {darkMode ? <Sun className="size-4" /> : <Moon className="size-4" />}
              {darkMode ? "Light Mode" : "Dark Mode"}
            </Button>
            {snapshot.viewer.authMode === "password" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleSignOut()}
                className="w-full justify-start gap-2"
              >
                <LogOut className="size-4" />
                Sign out
              </Button>
            )}
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile Sticky App Header (iPhone safe-area ready) */}
          <header
            className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b bg-background/85 px-4 py-2.5 backdrop-blur-md lg:hidden"
            style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top))" }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
                <Sparkles className="size-3.5" />
              </div>
              <span className="truncate text-sm font-semibold">
                {activeTab === "todos"
                  ? "To-Do"
                  : activeTab === "gym" || activeTab === "health"
                    ? "Body"
                    : (NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? "Life Hub")}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <StreakBadge streak={snapshot.streak} />
              {activeShift && (
                <button
                  type="button"
                  onClick={() => setActiveTab("work")}
                  className="flex items-center gap-1.5 rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white tabular-nums"
                >
                  <span className="size-1.5 animate-pulse rounded-full bg-emerald-300" />
                  {formatElapsedTimer(elapsedSeconds)}
                </button>
              )}
              {!isStandalone && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  onClick={() => setInstallGuideOpen(true)}
                  aria-label="Add to iPhone Home Screen"
                >
                  <Smartphone className="size-4" />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={toggleTheme}
                aria-label="Toggle theme"
              >
                {darkMode ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </Button>
              <NotificationsDialog
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label="Notifications"
                  >
                    <Bell className="size-4" />
                  </Button>
                }
              />
              <SettingsDialog
                settings={snapshot.settings}
                onSave={handleSaveSettings}
                onSignOut={snapshot.viewer.authMode === "password" ? handleSignOut : undefined}
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label="Settings"
                  >
                    <Settings2 className="size-4" />
                  </Button>
                }
              />
            </div>
          </header>

          {/* Main Scrollable Viewport */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pb-10">
            {/* Sample Data Banner */}
            {snapshot.hasSampleData && (
              <div className="mb-5 flex flex-col gap-2 rounded-xl border bg-muted/50 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Badge variant="secondary" className="text-[10px]">
                    Sample Data
                  </Badge>
                  <span>
                    Preloaded with starter data so you can explore every chart &amp; workflow.
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleSampleData("clear")}
                  className="h-7 shrink-0 text-xs"
                >
                  Start Fresh (Clear Sample Data)
                </Button>
              </div>
            )}

            {/* Inline Error Banner */}
            {error && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                <span className="flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0" />
                  {error}
                </span>
                <button type="button" onClick={() => setError(null)}>
                  <X className="size-4" />
                </button>
              </div>
            )}

            {activeTab === "overview" && (
              <OverviewView
                snapshot={snapshot}
                analytics={analytics}
                elapsedSeconds={elapsedSeconds}
                busy={busy}
                onNavigate={setActiveTab}
                onClockIn={handleClockIn}
                onClockOut={handleClockOut}
                onSaveSettings={handleSaveSettings}
                onToggleSupplement={handleToggleSupplement}
                onToggleTodo={handleToggleTodo}
                onQuickWeighIn={async (weight) =>
                  handleLogMetric({
                    logDate: snapshot.today,
                    weight,
                    bodyFatPercent: null,
                    sleepHours: null,
                    waterLiters: null,
                    energyLevel: null,
                    notes: "",
                  })
                }
                onStartRoutine={handleStartRoutineFromOverview}
              />
            )}

            {activeTab === "todos" && (
              <TodosView
                snapshot={snapshot}
                busy={busy}
                onAddTodo={handleAddTodo}
                onToggleTodo={handleToggleTodo}
                onDeleteTodo={handleDeleteTodo}
                onClearCompleted={handleClearCompletedTodos}
                onToggleSeries={handleToggleSeries}
                onStopSeries={handleStopSeries}
              />
            )}

            {activeTab === "work" && (
              <WorkView
                snapshot={snapshot}
                analytics={analytics}
                elapsedSeconds={elapsedSeconds}
                busy={busy}
                onClockIn={handleClockIn}
                onClockOut={handleClockOut}
                onSaveSettings={handleSaveSettings}
                onLogManualShift={handleLogManualShift}
                onDeleteSession={handleDeleteSession}
                onEditSession={handleEditSession}
                onMarkPaid={handleMarkPaid}
                onUndoPayment={handleUndoPayment}
                onLogWorkExpense={async (exp) =>
                  handleAddTransaction({
                    type: "expense",
                    source: "work_expense",
                    category: exp.category,
                    description: exp.description,
                    amount: exp.amount,
                    txDate: exp.txDate,
                    taxDeductible: true,
                    paidFrom: exp.paidFrom,
                  })
                }
                onDeleteTransaction={handleDeleteTransaction}
                onGoToFinances={() => setActiveTab("finances")}
              />
            )}

            {activeTab === "finances" && (
              <FinancesView
                snapshot={snapshot}
                analytics={analytics}
                busy={busy}
                onAddTransaction={handleAddTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                onSetIncomeOwed={handleSetIncomeOwed}
                onMoveAccount={handleMoveAccount}
                onTransfer={handleTransfer}
                onSaveBalances={handleSaveBalances}
                onSaveBudget={handleSaveBudget}
                onDeleteBudget={handleDeleteBudget}
                onAddGoal={handleAddGoal}
                onContributeGoal={handleContributeGoal}
                onDeleteGoal={handleDeleteGoal}
                onSaveBill={handleSaveBill}
                onToggleBill={handleToggleBill}
                onDeleteBill={handleDeleteBill}
              />
            )}

            {(activeTab === "gym" || activeTab === "health") && (
              <div className="space-y-4">
                <div className="inline-flex rounded-lg border p-0.5" role="tablist" aria-label="Body">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "gym"}
                    onClick={() => setActiveTab("gym")}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                      activeTab === "gym"
                        ? "bg-amber-600 text-white"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Gym
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "health"}
                    onClick={() => setActiveTab("health")}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                      activeTab === "health"
                        ? "bg-teal-600 text-white"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Health
                  </button>
                </div>
                {activeTab === "gym" && (
                  <GymView
                    snapshot={snapshot}
                    analytics={analytics}
                    busy={busy}
                    initialRoutineToStart={routineToStart}
                    onClearInitialRoutine={() => setRoutineToStart(null)}
                    onSaveRoutine={handleSaveRoutine}
                    onDeleteRoutine={handleDeleteRoutine}
                    onLogWorkout={handleLogWorkout}
                    onDeleteWorkout={handleDeleteWorkout}
                  />
                )}
                {activeTab === "health" && (
                  <HealthView
                    snapshot={snapshot}
                    analytics={analytics}
                    busy={busy}
                    onLogMetric={handleLogMetric}
                    onAddMeal={handleAddMeal}
                    onDeleteMeal={handleDeleteMeal}
                    onLookupBarcode={handleLookupBarcode}
                    onAddSupplement={handleAddSupplement}
                    onToggleSupplement={handleToggleSupplement}
                    onDeleteSupplement={handleDeleteSupplement}
                    onSaveSettings={handleSaveSettings}
                  />
                )}
              </div>
            )}

            {!snapshot.hasSampleData &&
              snapshot.workSessions.length === 0 &&
              snapshot.workouts.length === 0 && (
                <div className="mt-6 flex justify-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleSampleData("seed")}
                    className="text-xs text-muted-foreground"
                  >
                    Want to preview with sample data? Reload sample data
                  </Button>
                </div>
              )}
          </main>
        </div>
      </div>

      {/* Native iPhone-Style Fixed Bottom Tab Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 backdrop-blur-lg lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = navIsActive(item.id, activeTab);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  setActiveTab(
                    item.id === "body"
                      ? activeTab === "gym" || activeTab === "health"
                        ? activeTab
                        : "gym"
                      : item.id,
                  )
                }
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors active:scale-95 ${
                  isActive ? item.activeClass : "text-muted-foreground"
                }`}
              >
                <span className="relative">
                  <Icon className="size-5" strokeWidth={isActive ? 2.25 : 1.75} />
                  {item.id === "work" && activeShift && (
                    <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-emerald-500 ring-2 ring-background" />
                  )}
                </span>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Floating Toast */}
      {toast && (
        <div className="fixed right-4 bottom-20 z-50 flex items-center gap-2 rounded-full border bg-foreground px-4 py-2 text-xs font-medium text-background shadow-lg lg:bottom-6">
          <CheckCircle2 className="size-3.5 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Add to iPhone Home Screen Dialog */}
      <Dialog open={installGuideOpen} onOpenChange={setInstallGuideOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="size-5" />
              Install Life Hub on your iPhone
            </DialogTitle>
            <DialogDescription>
              Life Hub is built as a full-screen Progressive Web App (PWA) so it launches
              from your iPhone Home Screen with its own app icon and no browser bar.
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-3 pt-1 text-sm">
            <li className="flex items-start gap-3 rounded-lg border p-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                1
              </span>
              <div>
                <p className="font-medium">Open Life Hub in Safari on your iPhone</p>
                <p className="text-xs text-muted-foreground">
                  Use Safari so iOS gives you the native Home Screen install option.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-lg border p-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                2
              </span>
              <div>
                <p className="flex items-center gap-1.5 font-medium">
                  Tap the Share icon <Share className="size-3.5" /> at the bottom
                </p>
                <p className="text-xs text-muted-foreground">
                  Scroll down the share sheet and tap &ldquo;Add to Home Screen&rdquo;.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-lg border p-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                3
              </span>
              <div>
                <p className="font-medium">Tap Add — launch like any iPhone app</p>
                <p className="text-xs text-muted-foreground">
                  Your data syncs automatically across your iPhone and desktop in real time.
                </p>
              </div>
            </li>
          </ol>
        </DialogContent>
      </Dialog>
    </div>
  );
}
