"use client";

import { useState } from "react";
import {
  Briefcase,
  Pencil,
  Plus,
  Receipt,
  Trash2,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
import { Textarea } from "@/components/ui/textarea";
import type { HubAnalytics } from "@/lib/analytics";
import {
  dayHeading,
  formatCurrency,
  formatCurrencyExact,
  formatDuration,
  formatShortDate,
  groupByDate,
} from "@/lib/format";
import { OwedCard } from "@/components/hub/owed-card";
import { PaidFromChoice, type PaidFrom } from "@/components/hub/paid-from-choice";
import { TimeClock } from "@/components/hub/time-clock";
import type { HubSnapshot, UserSettings, WorkSession } from "@/lib/types";
import {
  LONG_SHIFT_BONUS_GBP,
  LONG_SHIFT_HOURS,
  computeSessionEarnings,
} from "@/lib/work-pay";
import { Badge } from "@/components/ui/badge";

interface WorkViewProps {
  snapshot: HubSnapshot;
  analytics: HubAnalytics;
  elapsedSeconds: number;
  busy: boolean;
  onClockIn: (payload: { client: string; project: string; hourlyRate: number }) => Promise<void>;
  onClockOut: (sessionId: string) => Promise<void>;
  onSaveSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onLogManualShift: (payload: {
    client: string;
    project: string;
    hourlyRate: number;
    durationMinutes: number;
    date: string;
    notes: string;
  }) => Promise<void>;
  onDeleteSession: (id: string) => Promise<void>;
  onEditSession: (
    id: string,
    payload: {
      client: string;
      project: string;
      hourlyRate: number;
      durationMinutes: number;
      notes: string;
    },
  ) => Promise<void>;
  onMarkPaid: (payment: {
    sessionIds: string[];
    expenseIds: string[];
    incomeIds: string[];
    account: PaidFrom;
  }) => Promise<void>;
  onUndoPayment: () => Promise<void>;
  onLogWorkExpense: (payload: {
    category: string;
    description: string;
    amount: number;
    txDate: string;
    paidFrom: "bank" | "cash";
  }) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
  onGoToFinances: () => void;
}

export function WorkView({
  snapshot,
  analytics,
  elapsedSeconds,
  busy,
  onClockIn,
  onClockOut,
  onSaveSettings,
  onLogManualShift,
  onDeleteSession,
  onEditSession,
  onMarkPaid,
  onUndoPayment,
  onLogWorkExpense,
  onDeleteTransaction,
  onGoToFinances,
}: WorkViewProps) {
  const { settings, today } = snapshot;
  const currency = settings.currency;
  const active = analytics.activeSession;

  // Manual Shift modal
  const [manualOpen, setManualOpen] = useState(false);
  const [showAllSessions, setShowAllSessions] = useState(false);
  const [manualForm, setManualForm] = useState({
    client: snapshot.workSessions[0]?.client || "Client Work",
    project: "",
    hourlyRate: String(settings.defaultHourlyRate),
    hours: "4",
    date: today,
    notes: "",
  });

  // Edit finished shift modal
  const [editingSession, setEditingSession] = useState<WorkSession | null>(null);
  const [editForm, setEditForm] = useState({
    client: "",
    project: "",
    hourlyRate: "",
    hours: "",
    notes: "",
  });

  // Work Expense form
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    category: "Software & Tools",
    description: "",
    amount: "",
    txDate: today,
    paidFrom: "bank" as PaidFrom,
  });

  const completedSessions = snapshot.workSessions.filter((s) => s.clockOut !== null);
  const sessionGroups = groupByDate(completedSessions, (session) => session.clockIn.slice(0, 10));
  const workExpenses = snapshot.transactions.filter((t) => t.source === "work_expense");

  const weekGoalPct = Math.min(
    100,
    Math.round(
      (analytics.work.weekMinutes / 60 / Math.max(1, settings.weeklyWorkHoursGoal)) * 100,
    ),
  );
  const monthGoalPct = Math.min(
    100,
    Math.round(
      (analytics.work.monthGrossEarnings / Math.max(1, settings.monthlyIncomeGoal)) * 100,
    ),
  );

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const mins = Math.max(1, Math.round((Number(manualForm.hours) || 0) * 60));
    await onLogManualShift({
      client: manualForm.client.trim() || "General",
      project: manualForm.project.trim(),
      hourlyRate: Number(manualForm.hourlyRate) || settings.defaultHourlyRate,
      durationMinutes: mins,
      date: manualForm.date,
      notes: manualForm.notes.trim(),
    });
    setManualOpen(false);
  }

  function openEditSession(session: WorkSession) {
    setEditingSession(session);
    setEditForm({
      client: session.client,
      project: session.project,
      hourlyRate: String(session.hourlyRate),
      hours: String(Math.round((session.durationMinutes / 60) * 100) / 100),
      notes: session.notes,
    });
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSession) return;
    const mins = Math.max(1, Math.round((Number(editForm.hours) || 0) * 60));
    await onEditSession(editingSession.id, {
      client: editForm.client.trim() || "General",
      project: editForm.project.trim(),
      hourlyRate: Number(editForm.hourlyRate) || settings.defaultHourlyRate,
      durationMinutes: mins,
      notes: editForm.notes.trim(),
    });
    setEditingSession(null);
  }

  async function handleExpenseSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(expenseForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    await onLogWorkExpense({
      category: expenseForm.category.trim() || "Business Expense",
      description: expenseForm.description.trim(),
      amount: amt,
      txDate: expenseForm.txDate,
      paidFrom: expenseForm.paidFrom,
    });
    setExpenseForm({ ...expenseForm, description: "", amount: "" });
    setExpenseOpen(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Work</h1>
          <p className="text-sm text-muted-foreground">
            Clock in &amp; out, track billable profit, and auto-feed earnings into Finances.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setManualOpen(true)}
          className="gap-1.5"
        >
          <Plus className="size-4" />
          Log past shift
        </Button>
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

      <OwedCard
        sessions={snapshot.workSessions}
        transactions={snapshot.transactions}
        currency={currency}
        today={today}
        hasActiveShift={active !== null}
        busy={busy}
        bankBalance={settings.bankBalance}
        cashBalance={settings.cashBalance}
        onMarkPaid={onMarkPaid}
        onUndoPayment={onUndoPayment}
      />

      {/* Shift Log + Work Expenses */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Briefcase className="size-4 text-indigo-600 dark:text-indigo-400" />
                Shifts
              </CardTitle>
              <button
                type="button"
                onClick={onGoToFinances}
                className="mt-1 text-xs text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Open in Finances
              </button>
            </div>
          </CardHeader>
          <CardContent>
            {completedSessions.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No work shifts recorded yet. Clock in above or log a past shift.
              </div>
            ) : (
              <div className="space-y-4">
                {(showAllSessions ? sessionGroups : sessionGroups.slice(0, 4)).map((group) => (
                  <div key={group.date}>
                    <p className="pb-1 text-xs font-medium text-muted-foreground">
                      {dayHeading(group.date, today)}
                    </p>
                    <div className="divide-y">
                      {group.items.map((s) => (
                        <div
                          key={s.id}
                          className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium">{s.client}</span>
                              {s.project && (
                                <span className="text-xs text-muted-foreground">• {s.project}</span>
                              )}
                            </div>
                            {s.notes && (
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">{s.notes}</p>
                            )}
                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                              <span>
                                {formatDuration(s.durationMinutes)} @{" "}
                                {formatCurrency(s.hourlyRate, currency)}/hr
                              </span>
                              {computeSessionEarnings(s.durationMinutes, s.hourlyRate).longShift && (
                                <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                                  +£{LONG_SHIFT_BONUS_GBP} long shift
                                </Badge>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 sm:gap-3">
                            <span className="text-sm font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                              +{formatCurrencyExact(s.earnings, currency)}
                            </span>
                            {s.paidAt == null && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8 text-muted-foreground hover:text-foreground"
                                onClick={() => openEditSession(s)}
                                aria-label="Edit work session"
                              >
                                <Pencil className="size-4" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-muted-foreground hover:text-destructive"
                              onClick={() => onDeleteSession(s.id)}
                              aria-label="Delete work session"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {sessionGroups.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSessions((open) => !open)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    {showAllSessions ? "Show fewer days" : `Show all ${sessionGroups.length} days`}
                  </button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="size-4 text-amber-600 dark:text-amber-400" />
              Work Expenses
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setExpenseOpen(true)}
            >
              + Add
            </Button>
          </CardHeader>
          <CardContent>
            {workExpenses.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No business expenses logged yet. Expenses logged here are automatically
                marked tax-deductible and added to Finances.
              </p>
            ) : (
              <div className="divide-y">
                {workExpenses.slice(0, 10).map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {e.description || e.category}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {e.category} • {formatShortDate(e.txDate)}
                        {e.reimbursedAt ? " • Reimbursed" : " • Owed back to you"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums">
                        -{formatCurrencyExact(e.amount, currency)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-destructive"
                        onClick={() => onDeleteTransaction(e.id)}
                        aria-label="Delete work expense"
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
      </div>


      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              This Week
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-2xl font-bold tabular-nums">
              {formatCurrency(analytics.work.weekEarnings, currency)}
            </p>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{formatDuration(analytics.work.weekMinutes)} worked</span>
              <span>Goal: {settings.weeklyWorkHoursGoal}h</span>
            </div>
            <Progress value={weekGoalPct} className="h-1.5" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              This Month Gross
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-2xl font-bold tabular-nums">
              {formatCurrency(analytics.work.monthGrossEarnings, currency)}
            </p>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{formatDuration(analytics.work.monthMinutes)} billed</span>
              <span>
                Goal: {formatCurrency(settings.monthlyIncomeGoal, currency)}
              </span>
            </div>
            <Progress value={monthGoalPct} className="h-1.5" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Work Expenses (Month)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold tabular-nums">
              {formatCurrency(analytics.work.monthWorkExpenses, currency)}
            </p>
            <p className="text-xs text-muted-foreground">
              Tax-deductible &amp; synced to Finances
            </p>
            <p className="pt-1 text-xs font-medium text-emerald-600 tabular-nums dark:text-emerald-400">
              Net Profit: {formatCurrency(analytics.work.monthNetProfit, currency)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Est. Tax Set-Aside ({settings.taxRatePercent}%)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
              {formatCurrency(analytics.work.estimatedTaxReserve, currency)}
            </p>
            <p className="text-xs text-muted-foreground">
              Avg rate: {formatCurrency(analytics.work.avgHourlyRate, currency)}/hr
            </p>
            <p className="pt-1 text-xs text-muted-foreground">
              Post-tax take-home:{" "}
              <span className="font-medium text-foreground tabular-nums">
                {formatCurrency(
                  Math.max(
                    0,
                    analytics.work.monthNetProfit - analytics.work.estimatedTaxReserve,
                  ),
                  currency,
                )}
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Earnings Chart + Client Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Daily Earnings (Last 14 Days)</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.work.dailyEarningsSeries}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                  tickFormatter={(v) => formatCurrency(Number(v), currency)}
                />
                <Tooltip
                  formatter={(value) => [
                    formatCurrencyExact(Number(value), currency),
                    "Earned",
                  ]}
                  contentStyle={{
                    borderRadius: "0.75rem",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--card)",
                  }}
                />
                <Bar dataKey="earnings" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Monthly Revenue by Client</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {analytics.work.clientBreakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No completed shifts this month yet.
              </p>
            ) : (
              analytics.work.clientBreakdown.map((c) => {
                const pct =
                  analytics.work.monthGrossEarnings > 0
                    ? Math.round((c.earnings / analytics.work.monthGrossEarnings) * 100)
                    : 0;
                return (
                  <div key={c.client} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium truncate">{c.client}</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(c.earnings, currency)}
                      </span>
                    </div>
                    <Progress value={pct} className="h-1.5" />
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      {c.hours}h logged • {pct}% of month
                    </p>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Log Manual Shift Dialog */}
      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Past Work Shift</DialogTitle>
            <DialogDescription>
              Adds a completed shift and the linked Work Income entry. Shifts of {LONG_SHIFT_HOURS}+
              hours get a £{LONG_SHIFT_BONUS_GBP} bonus automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleManualSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Client</Label>
                <Input
                  value={manualForm.client}
                  onChange={(e) => setManualForm({ ...manualForm, client: e.target.value })}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Project</Label>
                <Input
                  value={manualForm.project}
                  onChange={(e) => setManualForm({ ...manualForm, project: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Hours</Label>
                <Input
                  type="number"
                  step="0.25"
                  min="0.25"
                  value={manualForm.hours}
                  onChange={(e) => setManualForm({ ...manualForm, hours: e.target.value })}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Rate / hr</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={manualForm.hourlyRate}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, hourlyRate: e.target.value })
                  }
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={manualForm.date}
                  onChange={(e) => setManualForm({ ...manualForm, date: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="min-w-0 space-y-1">
              <Label>Notes</Label>
              <Textarea
                rows={2}
                value={manualForm.notes}
                onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
                placeholder="Key deliverables or milestones"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setManualOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save Shift
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Finished Shift Dialog */}
      <Dialog
        open={editingSession !== null}
        onOpenChange={(open) => {
          if (!open) setEditingSession(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Shift</DialogTitle>
            <DialogDescription>
              Fix duration or details after clocking out. Earnings and the Finances income entry
              update automatically. Shifts of {LONG_SHIFT_HOURS}+ hours keep the £
              {LONG_SHIFT_BONUS_GBP} bonus.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Client</Label>
                <Input
                  value={editForm.client}
                  onChange={(e) => setEditForm({ ...editForm, client: e.target.value })}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Project</Label>
                <Input
                  value={editForm.project}
                  onChange={(e) => setEditForm({ ...editForm, project: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Hours</Label>
                <Input
                  type="number"
                  step="0.25"
                  min="0.25"
                  max="24"
                  value={editForm.hours}
                  onChange={(e) => setEditForm({ ...editForm, hours: e.target.value })}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Rate / hr</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={editForm.hourlyRate}
                  onChange={(e) => setEditForm({ ...editForm, hourlyRate: e.target.value })}
                  required
                />
              </div>
            </div>
            {(() => {
              const mins = Math.max(1, Math.round((Number(editForm.hours) || 0) * 60));
              const rate = Number(editForm.hourlyRate) || 0;
              const preview = computeSessionEarnings(mins, rate);
              return (
                <p className="text-xs text-muted-foreground tabular-nums">
                  Updated pay: {formatCurrencyExact(preview.earnings, currency)}
                  {preview.longShift
                    ? ` (includes £${LONG_SHIFT_BONUS_GBP} long-shift bonus)`
                    : ""}
                </p>
              );
            })()}
            <div className="min-w-0 space-y-1">
              <Label>Notes</Label>
              <Textarea
                rows={2}
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                placeholder="Optional notes"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingSession(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Work Expense Dialog */}
      <Dialog open={expenseOpen} onOpenChange={setExpenseOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Tax-Deductible Work Expense</DialogTitle>
            <DialogDescription>
              Deducts from your work net profit and syncs straight into your Finances ledger.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleExpenseSubmit} className="space-y-3 pt-1">
            <div className="min-w-0 space-y-1">
              <Label>Category</Label>
              <Input
                value={expenseForm.category}
                onChange={(e) =>
                  setExpenseForm({ ...expenseForm, category: e.target.value })
                }
                placeholder="Software & Tools, Equipment, Travel..."
                required
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label>Description</Label>
              <Input
                value={expenseForm.description}
                onChange={(e) =>
                  setExpenseForm({ ...expenseForm, description: e.target.value })
                }
                placeholder="e.g. Cloud hosting, client rail ticket"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Amount</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={expenseForm.amount}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, amount: e.target.value })
                  }
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={expenseForm.txDate}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, txDate: e.target.value })
                  }
                  required
                />
              </div>
            </div>
            <PaidFromChoice
              value={expenseForm.paidFrom}
              onChange={(paidFrom) => setExpenseForm({ ...expenseForm, paidFrom })}
              bank={settings.bankBalance}
              cash={settings.cashBalance}
              currency={currency}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setExpenseOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save Expense
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
