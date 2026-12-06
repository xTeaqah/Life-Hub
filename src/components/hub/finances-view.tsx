"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Briefcase,
  History,
  Landmark,
  Plus,
  Settings,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { HubAnalytics } from "@/lib/analytics";
import { computeOwed } from "@/lib/payments";
import {
  dayHeading,
  formatCurrency,
  formatCurrencyExact,
  formatShortDate,
  groupByDate,
} from "@/lib/format";
import type { HubSnapshot } from "@/lib/types";
import { BillsCard, type BillPayload } from "@/components/hub/bills-card";
import { ForexPanel } from "@/components/hub/forex/panel";
import { InvestPanel } from "@/components/hub/invest/panel";
import { SkinsPanel } from "@/components/hub/skins/panel";
import { PaidFromChoice, type PaidFrom } from "@/components/hub/paid-from-choice";

interface FinancesViewProps {
  snapshot: HubSnapshot;
  analytics: HubAnalytics;
  busy: boolean;
  onAddTransaction: (payload: {
    type: "income" | "expense";
    source: "personal" | "work_expense";
    category: string;
    description: string;
    amount: number;
    txDate: string;
    taxDeductible: boolean;
    countsTowardOwed?: boolean;
    paidFrom?: "bank" | "cash";
  }) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
  onSetIncomeOwed: (id: string, countsTowardOwed: boolean) => Promise<void>;
  onMoveAccount: (id: string, account: PaidFrom) => Promise<void>;
  onTransfer: (payload: { from: PaidFrom; to: PaidFrom; amount: number }) => Promise<void>;
  onSaveBalances: (payload: { bankBalance?: number; cashBalance?: number }) => Promise<void>;
  onSaveBudget: (payload: { category: string; monthlyLimit: number }) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
  onAddGoal: (payload: {
    name: string;
    category: string;
    currentAmount: number;
    targetAmount: number;
    monthlyContribution: number;
  }) => Promise<void>;
  onContributeGoal: (id: string, addAmount: number) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onSaveBill: (payload: BillPayload) => Promise<void>;
  onToggleBill: (id: string, enabled: boolean) => Promise<void>;
  onDeleteBill: (id: string) => Promise<void>;
}

const EXPENSE_CATEGORIES = [
  "Groceries",
  "Housing",
  "Dining Out",
  "Gym & Health",
  "Transport",
  "Utilities & Bills",
  "Lifestyle",
  "Software & Tools",
  "Investments",
  "Other",
];

const INCOME_CATEGORIES = [
  "Work pay",
  "Side Income",
  "Dividends & Interest",
  "Bonus / Retainer",
  "Refund",
  "Other Income",
];

function SectionSwitch({
  value,
  onChange,
}: {
  value: "money" | "invest" | "skins" | "forex";
  onChange: (value: "money" | "invest" | "skins" | "forex") => void;
}) {
  const options = [
    { id: "money", label: "Money" },
    { id: "invest", label: "Invest" },
    { id: "skins", label: "Skins" },
    { id: "forex", label: "Forex" },
  ] as const;
  return (
    <div role="tablist" aria-label="Finances section" className="inline-flex rounded-lg bg-muted p-1">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={value === option.id}
          onClick={() => onChange(option.id)}
          className={`rounded-md px-4 py-1 text-sm font-medium transition-colors ${
            value === option.id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function FinancesView({
  snapshot,
  analytics,
  busy,
  onAddTransaction,
  onDeleteTransaction,
  onSetIncomeOwed,
  onMoveAccount,
  onTransfer,
  onSaveBalances,
  onSaveBudget,
  onDeleteBudget,
  onAddGoal,
  onContributeGoal,
  onDeleteGoal,
  onSaveBill,
  onToggleBill,
  onDeleteBill,
}: FinancesViewProps) {
  const { settings, today } = snapshot;
  const currency = settings.currency;

  const [section, setSection] = useState<"money" | "invest" | "skins" | "forex">("money");
  const [txFilter, setTxFilter] = useState<"all" | "income" | "expense" | "work">("all");
  const [txOpen, setTxOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({ from: "bank" as PaidFrom, amount: "" });
  const [showAllTx, setShowAllTx] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);

  const [txForm, setTxForm] = useState({
    type: "expense" as "income" | "expense",
    category: "Groceries",
    description: "",
    amount: "",
    txDate: today,
    countsTowardOwed: true,
    paidFrom: "bank" as PaidFrom,
  });

  const [budgetForm, setBudgetForm] = useState({
    category: "Groceries",
    monthlyLimit: "400",
  });

  const [goalForm, setGoalForm] = useState({
    name: "",
    category: "Investments",
    currentAmount: "0",
    targetAmount: "10000",
    monthlyContribution: "500",
  });

  const owed = useMemo(
    () => computeOwed(snapshot.workSessions, snapshot.transactions),
    [snapshot.workSessions, snapshot.transactions],
  );

  const filteredTxs = snapshot.transactions.filter((tx) => {
    if (txFilter === "income") return tx.type === "income";
    if (txFilter === "expense") return tx.type === "expense";
    if (txFilter === "work") return tx.source === "work_session" || tx.source === "work_expense";
    return true;
  });
  const txGroups = groupByDate(filteredTxs, (tx) => tx.txDate);
  const visibleTxGroups = showAllTx ? txGroups : txGroups.slice(0, 5);

  async function handleTxSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(txForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    await onAddTransaction({
      type: txForm.type,
      source: "personal",
      category: txForm.category,
      description: txForm.description.trim(),
      amount,
      txDate: txForm.txDate,
      taxDeductible: false,
      countsTowardOwed: txForm.type === "income" && txForm.countsTowardOwed,
      paidFrom:
        txForm.type === "expense" || !txForm.countsTowardOwed ? txForm.paidFrom : undefined,
    });
    setTxForm({ ...txForm, description: "", amount: "" });
    setTxOpen(false);
  }

  async function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(transferForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    await onTransfer({
      from: transferForm.from,
      to: transferForm.from === "bank" ? "cash" : "bank",
      amount,
    });
    setTransferForm({ ...transferForm, amount: "" });
    setTransferOpen(false);
  }

  async function handleBudgetSubmit(e: React.FormEvent) {
    e.preventDefault();
    const limit = Number(budgetForm.monthlyLimit);
    if (!Number.isFinite(limit) || limit <= 0) return;
    await onSaveBudget({ category: budgetForm.category.trim(), monthlyLimit: limit });
    setBudgetOpen(false);
  }

  async function handleGoalSubmit(e: React.FormEvent) {
    e.preventDefault();
    await onAddGoal({
      name: goalForm.name.trim(),
      category: goalForm.category,
      currentAmount: Number(goalForm.currentAmount) || 0,
      targetAmount: Math.max(1, Number(goalForm.targetAmount) || 1000),
      monthlyContribution: Number(goalForm.monthlyContribution) || 0,
    });
    setGoalForm({
      name: "",
      category: "Investments",
      currentAmount: "0",
      targetAmount: "10000",
      monthlyContribution: "500",
    });
    setGoalOpen(false);
  }

  if (section === "invest") {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Investing</h1>
            <p className="text-sm text-muted-foreground">
              A plan built around your risk, your tax-free allowances and your holdings.
            </p>
          </div>
          <SectionSwitch value={section} onChange={setSection} />
        </div>
        <InvestPanel />
      </div>
    );
  }

  if (section === "skins") {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">CS2 skins</h1>
            <p className="text-sm text-muted-foreground">
              Inventory value, mix, concentration, and Steam Market marks next to your money.
            </p>
          </div>
          <SectionSwitch value={section} onChange={setSection} />
        </div>
        <SkinsPanel />
      </div>
    );
  }

  if (section === "forex") {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Forex</h1>
            <p className="text-sm text-muted-foreground">
              Paper funding and a rules bot that auto-trades major FX pairs.
            </p>
          </div>
          <SectionSwitch value={section} onChange={setSection} />
        </div>
        <ForexPanel />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Finances &amp; Wealth</h1>
          <p className="text-sm text-muted-foreground">
            Auto-fed from My Work. Control spending, hit budgets, and grow your net worth.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SectionSwitch value={section} onChange={setSection} />
          <Button
            size="sm"
            onClick={() => setTxOpen(true)}
            className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <Plus className="size-4" />
            Add Transaction
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Wallet className="size-4" />
              </span>
              <span className="leading-tight">Total money</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold tracking-tight tabular-nums" data-testid="total-balance">
              {formatCurrencyExact(
                Math.round((settings.bankBalance + settings.cashBalance) * 100) / 100,
                currency,
              )}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Bank and cash combined</p>
          </CardContent>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          <BalanceCard
            key={`bank-${settings.bankBalance}`}
            title="Amount in Bank"
            icon={<Landmark className="size-4" />}
            saved={settings.bankBalance}
            currency={currency}
            testId="bank-balance"
            inputId="bank-balance-input"
            busy={busy}
            onSave={(amount) => onSaveBalances({ bankBalance: amount })}
          />
          <BalanceCard
            key={`cash-${settings.cashBalance}`}
            title="Amount in Cash"
            icon={<Banknote className="size-4" />}
            saved={settings.cashBalance}
            currency={currency}
            testId="cash-balance"
            inputId="cash-balance-input"
            busy={busy}
            onSave={(amount) => onSaveBalances({ cashBalance: amount })}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={() => setTransferOpen(true)}
        >
          <ArrowLeftRight className="size-4" />
          Move money
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="gap-1.5 text-muted-foreground"
          onClick={() => setHistoryOpen(true)}
        >
          <History className="size-4" />
          Balance history
        </Button>
      </div>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <span className="flex size-7 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Wallet className="size-4" />
            </span>
            Due to be paid
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          <p className="text-2xl font-bold tabular-nums" data-testid="finance-due">
            {formatCurrencyExact(owed.total, currency)}
          </p>
          <p className="text-xs text-muted-foreground">
            {owed.extraPay > 0
              ? `${formatCurrencyExact(owed.extraPay, currency)} of this is extra pay you logged. Mark it paid from My Work once you've been paid.`
              : "Unpaid shifts, expenses to claim, and extra pay you add here."}
          </p>
        </CardContent>
      </Card>

      <BillsCard
        bills={snapshot.bills}
        currency={currency}
        bank={settings.bankBalance}
        cash={settings.cashBalance}
        categories={EXPENSE_CATEGORIES}
        busy={busy}
        onSave={onSaveBill}
        onToggle={onToggleBill}
        onDelete={onDeleteBill}
      />

      {/* Unified Ledger */}
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Wallet className="size-4 text-emerald-600 dark:text-emerald-400" />
            Transactions Ledger
          </CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "All"],
                ["income", "Income"],
                ["expense", "Expenses"],
                ["work", "From Work"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={txFilter === key ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setTxFilter(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {filteredTxs.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No transactions match this filter yet.
            </div>
          ) : (
            <div className="space-y-4">
              {visibleTxGroups.map((group) => (
                <div key={group.date}>
                  <p className="pb-1 text-xs font-medium text-muted-foreground">
                    {dayHeading(group.date, today)}
                  </p>
                  <div className="divide-y">
                    {group.items.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                        tx.type === "income"
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {tx.type === "income" ? (
                        <ArrowDownLeft className="size-4" />
                      ) : (
                        <ArrowUpRight className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-medium">
                          {tx.description || tx.category}
                        </p>
                        {(tx.source === "work_session" ||
                          tx.source === "work_expense") && (
                          <Badge
                            variant="outline"
                            className="border-indigo-500/30 text-[10px] text-indigo-600 dark:text-indigo-400"
                          >
                            From Work
                          </Badge>
                        )}
                        {tx.reimbursedAt && tx.source === "work_expense" && (
                          <Badge variant="secondary" className="text-[10px]">
                            Reimbursed
                          </Badge>
                        )}
                        {tx.type === "income" &&
                          tx.source === "personal" &&
                          tx.countsTowardOwed &&
                          !tx.reimbursedAt && (
                            <Badge variant="secondary" className="text-[10px]">
                              Owed
                            </Badge>
                          )}
                        {tx.type === "income" &&
                          tx.source === "personal" &&
                          tx.countsTowardOwed &&
                          tx.reimbursedAt && (
                            <Badge variant="secondary" className="text-[10px]">
                              Paid
                            </Badge>
                          )}
                        {tx.taxDeductible && !tx.reimbursedAt && (
                          <Badge variant="secondary" className="text-[10px]">
                            Tax Deductible
                          </Badge>
                        )}
                        {tx.paidFrom && (
                          <button
                            type="button"
                            disabled={busy}
                            title={`Switch to ${tx.paidFrom === "bank" ? "cash" : "bank"}`}
                            aria-label={`${tx.paidFrom === "bank" ? "Bank" : "Cash"}. Switch to ${tx.paidFrom === "bank" ? "cash" : "bank"}`}
                            onClick={() =>
                              void onMoveAccount(tx.id, tx.paidFrom === "bank" ? "cash" : "bank")
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground hover:bg-secondary/70"
                          >
                            {tx.paidFrom === "bank" ? "Bank" : "Cash"}
                            <ArrowLeftRight className="size-2.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {tx.category}
                        {tx.type === "income" && tx.source === "personal" && !tx.reimbursedAt && (
                          <>
                            {" • "}
                            <button
                              type="button"
                              className="underline-offset-2 hover:underline"
                              disabled={busy}
                              onClick={() =>
                                void onSetIncomeOwed(tx.id, !tx.countsTowardOwed)
                              }
                            >
                              {tx.countsTowardOwed
                                ? "Remove from what I'm owed"
                                : "Add to what I'm owed"}
                            </button>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        tx.type === "income"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : ""
                      }`}
                    >
                      {tx.type === "income" ? "+" : "-"}
                      {formatCurrencyExact(tx.amount, currency)}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-destructive"
                      onClick={() => onDeleteTransaction(tx.id)}
                      aria-label="Delete transaction"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {txGroups.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllTx((open) => !open)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    {showAllTx ? "Show fewer days" : `Show all ${txGroups.length} days`}
                  </button>
                )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Wealth KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total Wealth Tracked
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold tabular-nums">
              {formatCurrency(analytics.finances.totalWealth, currency)}
            </p>
            <p className="text-xs text-muted-foreground">
              Target: {formatCurrency(analytics.finances.totalWealthTarget, currency)} across{" "}
              {snapshot.wealthGoals.length} pots
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Monthly Income
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
              {formatCurrency(analytics.finances.monthIncome, currency)}
            </p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <Briefcase className="size-3 text-indigo-500" />
              {formatCurrency(analytics.finances.monthWorkIncome, currency)} directly from Work
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Monthly Spending
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold tabular-nums">
              {formatCurrency(analytics.finances.monthExpenses, currency)}
            </p>
            <p className="text-xs text-muted-foreground">
              Personal {formatCurrency(analytics.finances.monthPersonalExpenses, currency)} • Work{" "}
              {formatCurrency(analytics.finances.monthWorkExpenses, currency)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Net Cash Flow &amp; Savings Rate
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="flex items-baseline gap-2">
              <p
                className={`text-2xl font-bold tabular-nums ${
                  analytics.finances.monthNetCashFlow >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {analytics.finances.monthNetCashFlow >= 0 ? "+" : ""}
                {formatCurrency(analytics.finances.monthNetCashFlow, currency)}
              </p>
              <Badge variant="secondary" className="tabular-nums">
                {analytics.finances.savingsRatePercent}% saved
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Tax set-aside suggested:{" "}
              <span className="font-medium text-foreground tabular-nums">
                {formatCurrency(analytics.work.estimatedTaxReserve, currency)}
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Wealth Goals ("Become Richer") */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="size-4 text-emerald-600 dark:text-emerald-400" />
              Wealth Goals &amp; Compounding Pots
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Track your emergency runway, investments, tax reserve, and major milestones.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setGoalOpen(true)}>
            + New Goal
          </Button>
        </CardHeader>
        <CardContent>
          {snapshot.wealthGoals.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No wealth goals yet. Add an emergency fund, index fund, or savings target.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {snapshot.wealthGoals.map((goal) => {
                const pct = Math.min(
                  100,
                  Math.round((goal.currentAmount / Math.max(1, goal.targetAmount)) * 100),
                );
                const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
                const monthsToGo =
                  goal.monthlyContribution > 0 && remaining > 0
                    ? Math.ceil(remaining / goal.monthlyContribution)
                    : null;

                return (
                  <div
                    key={goal.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold">{goal.name}</h3>
                          <Badge variant="secondary" className="text-[11px]">
                            {goal.category}
                          </Badge>
                        </div>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatCurrency(goal.currentAmount, currency)}{" "}
                          <span className="text-xs font-normal text-muted-foreground">
                            / {formatCurrency(goal.targetAmount, currency)} ({pct}%)
                          </span>
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-destructive"
                        onClick={() => onDeleteGoal(goal.id)}
                        aria-label="Delete wealth goal"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                    <Progress value={pct} className="h-2" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">
                        {remaining === 0
                          ? "Goal reached!"
                          : monthsToGo
                            ? `~${monthsToGo} mo at ${formatCurrency(goal.monthlyContribution, currency)}/mo`
                            : `${formatCurrency(remaining, currency)} left to target`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          className="h-7 px-2 text-xs tabular-nums"
                          onClick={() => onContributeGoal(goal.id, 100)}
                        >
                          +{formatCurrency(100, currency)}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          className="h-7 px-2 text-xs tabular-nums"
                          onClick={() => onContributeGoal(goal.id, 500)}
                        >
                          +{formatCurrency(500, currency)}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cashflow Chart + Monthly Budgets */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Income vs Spending (Last 14 Days)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.finances.dailyCashflowSeries}>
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
                  formatter={(value, name) => [
                    formatCurrencyExact(Number(value), currency),
                    name === "income" ? "Income" : "Spending",
                  ]}
                  contentStyle={{
                    borderRadius: "0.75rem",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--card)",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="income" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="Spending" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">Monthly Budgets</CardTitle>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setBudgetOpen(true)}
            >
              + Set Limit
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {analytics.finances.budgets.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Set monthly limits for Groceries, Dining Out, or Lifestyle to stay on track.
              </p>
            ) : (
              analytics.finances.budgets.map((b) => (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{b.category}</span>
                      {b.status === "over" && (
                        <Badge variant="destructive" className="text-[10px]">
                          Over
                        </Badge>
                      )}
                      {b.status === "watch" && (
                        <Badge
                          variant="outline"
                          className="border-amber-500/40 text-[10px] text-amber-600 dark:text-amber-400"
                        >
                          {b.percentUsed}%
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium tabular-nums">
                        {formatCurrency(b.spent, currency)} /{" "}
                        {formatCurrency(b.monthlyLimit, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteBudget(b.id)}
                        className="text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${b.category} budget`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all ${
                        b.status === "over"
                          ? "bg-rose-500"
                          : b.status === "watch"
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                      }`}
                      style={{ width: `${Math.min(100, b.percentUsed)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add Transaction Dialog */}
      <Dialog open={txOpen} onOpenChange={setTxOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Transaction</DialogTitle>
            <DialogDescription>
              Record spending, or extra pay such as an hour you worked before clocking in.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTxSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Type</Label>
                <Select
                  value={txForm.type}
                  onValueChange={(v) => {
                    if (v === "income" || v === "expense") {
                      setTxForm({
                        ...txForm,
                        type: v,
                        category:
                          v === "income" ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
                        countsTowardOwed: v === "income",
                      });
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expense">Expense</SelectItem>
                    <SelectItem value="income">Income</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Category</Label>
                <Select
                  value={txForm.category}
                  onValueChange={(v) => {
                    if (v) setTxForm({ ...txForm, category: v });
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(txForm.type === "income"
                      ? INCOME_CATEGORIES
                      : EXPENSE_CATEGORIES
                    ).map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="min-w-0 space-y-1">
              <Label>Description</Label>
              <Input
                value={txForm.description}
                onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
                placeholder="e.g. Weekly groceries, ISA interest"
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
                  value={txForm.amount}
                  onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={txForm.txDate}
                  onChange={(e) => setTxForm({ ...txForm, txDate: e.target.value })}
                  required
                />
              </div>
            </div>
            {(txForm.type === "expense" || !txForm.countsTowardOwed) && (
              <PaidFromChoice
                label={txForm.type === "expense" ? "Paid from" : "Paid into"}
                value={txForm.paidFrom}
                onChange={(paidFrom) => setTxForm({ ...txForm, paidFrom })}
                bank={settings.bankBalance}
                cash={settings.cashBalance}
                currency={currency}
              />
            )}
            {txForm.type === "income" && (
              <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                <span>
                  <span className="block text-sm font-medium">Add to what I&apos;m owed</span>
                  <span className="block text-xs text-muted-foreground">
                    Counts toward the amount you&apos;re due to be paid.
                  </span>
                </span>
                <Switch
                  checked={txForm.countsTowardOwed}
                  onCheckedChange={(checked) =>
                    setTxForm({ ...txForm, countsTowardOwed: Boolean(checked) })
                  }
                  aria-label="Add to what I'm owed"
                />
              </label>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTxOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Move money</DialogTitle>
            <DialogDescription>
              For a cash withdrawal or paying cash into the bank.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransferSubmit} className="space-y-3 pt-1">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">Direction</p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Direction">
                {(
                  [
                    { from: "bank", label: "Bank to cash" },
                    { from: "cash", label: "Cash to bank" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.from}
                    type="button"
                    aria-pressed={transferForm.from === option.from}
                    onClick={() => setTransferForm({ ...transferForm, from: option.from })}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                      transferForm.from === option.from
                        ? "border-emerald-600 bg-emerald-500/10"
                        : "hover:bg-muted/60"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="transfer-amount">Amount</Label>
              <Input
                id="transfer-amount"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={transferForm.amount}
                onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Move
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Balance history</DialogTitle>
            <DialogDescription>
              Everything that changed your bank and cash amounts, newest first.
            </DialogDescription>
          </DialogHeader>
          {snapshot.balanceHistory.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nothing yet. Payments, income and transfers will show here.
            </p>
          ) : (
            <ul className="max-h-[60vh] divide-y overflow-y-auto rounded-lg border">
              {snapshot.balanceHistory.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{item.note || item.kind}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.account === "bank" ? "Bank" : "Cash"} •{" "}
                      {formatShortDate(item.createdAt.slice(0, 10))}
                    </p>
                  </div>
                  <p
                    className={`shrink-0 text-sm font-semibold tabular-nums ${
                      item.amount >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {item.amount >= 0 ? "+" : "-"}
                    {formatCurrencyExact(Math.abs(item.amount), currency)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {/* Set Budget Dialog */}
      <Dialog open={budgetOpen} onOpenChange={setBudgetOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Set Monthly Budget</DialogTitle>
            <DialogDescription>
              Pick a spending category and monthly cap to watch your pace.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBudgetSubmit} className="space-y-3 pt-1">
            <div className="min-w-0 space-y-1">
              <Label>Category</Label>
              <Select
                value={budgetForm.category}
                onValueChange={(v) => {
                  if (v) setBudgetForm({ ...budgetForm, category: v });
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1">
              <Label>Monthly Limit</Label>
              <Input
                type="number"
                step="10"
                min="1"
                value={budgetForm.monthlyLimit}
                onChange={(e) =>
                  setBudgetForm({ ...budgetForm, monthlyLimit: e.target.value })
                }
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBudgetOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save Budget
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Wealth Goal Dialog */}
      <Dialog open={goalOpen} onOpenChange={setGoalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Wealth Goal</DialogTitle>
            <DialogDescription>
              Create a savings, investment, or tax reserve target to grow net worth.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGoalSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Goal Name</Label>
                <Input
                  value={goalForm.name}
                  onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })}
                  placeholder="e.g. Index Fund (ISA)"
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Category</Label>
                <Select
                  value={goalForm.category}
                  onValueChange={(v) => {
                    if (v) setGoalForm({ ...goalForm, category: v });
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Investments">Investments</SelectItem>
                    <SelectItem value="Emergency Fund">Emergency Fund</SelectItem>
                    <SelectItem value="Tax Reserve">Tax Reserve</SelectItem>
                    <SelectItem value="Property">Property</SelectItem>
                    <SelectItem value="Savings">Savings</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="min-w-0 space-y-1">
                <Label>Current</Label>
                <Input
                  type="number"
                  min="0"
                  value={goalForm.currentAmount}
                  onChange={(e) =>
                    setGoalForm({ ...goalForm, currentAmount: e.target.value })
                  }
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Target</Label>
                <Input
                  type="number"
                  min="1"
                  value={goalForm.targetAmount}
                  onChange={(e) =>
                    setGoalForm({ ...goalForm, targetAmount: e.target.value })
                  }
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label>Monthly Plan</Label>
                <Input
                  type="number"
                  min="0"
                  value={goalForm.monthlyContribution}
                  onChange={(e) =>
                    setGoalForm({ ...goalForm, monthlyContribution: e.target.value })
                  }
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setGoalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Create Goal
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BalanceCard({
  title,
  icon,
  saved,
  currency,
  testId,
  inputId,
  busy,
  onSave,
}: {
  title: string;
  icon: React.ReactNode;
  saved: number;
  currency: HubSnapshot["settings"]["currency"];
  testId: string;
  inputId: string;
  busy: boolean;
  onSave: (amount: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState(saved.toFixed(2));
  const [editing, setEditing] = useState(false);

  function closeEditor() {
    setDraft(saved.toFixed(2));
    setEditing(false);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const amount = Number(draft);
    if (!Number.isFinite(amount)) return;
    await onSave(Math.round(amount * 100) / 100);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            {icon}
          </span>
          <span className="leading-tight">{title}</span>
        </CardTitle>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 text-muted-foreground"
          aria-label={`Edit ${title}`}
          aria-expanded={editing}
          onClick={() => (editing ? closeEditor() : setEditing(true))}
        >
          <Settings className="size-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-2xl font-bold tabular-nums" data-testid={testId}>
          {formatCurrencyExact(saved, currency)}
        </p>
        {editing && (
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-2">
            <Input
              id={inputId}
              type="number"
              step="0.01"
              inputMode="decimal"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              aria-label={title}
              className="h-8"
            />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy} className="flex-1">
                Save
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={closeEditor}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
