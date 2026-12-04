"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, LineChart as LineChartIcon, Percent, ShieldAlert } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { feeDrag } from "@/lib/invest/fees";
import { normalizeWeights, simulate } from "@/lib/invest/projection";
import { stressTest } from "@/lib/invest/stress";
import type { InvestState } from "@/lib/invest/store";
import type { Weights } from "@/lib/invest/types";
import { Field, gainClass, gbp, SectionTitle, pct } from "./shared";

const levelStyle = {
  high: "border-red-500/40 bg-red-500/5 text-red-700 dark:text-red-400",
  warn: "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-400",
  info: "border-border text-muted-foreground",
} as const;

export function ThisMonthCard({ state }: { state: InvestState }) {
  const { profile, rebalance, warnings } = state;
  const monthly = profile?.monthlyContribution ?? 0;

  return (
    <section className="space-y-3" aria-label="This month">
      <SectionTitle icon={<CalendarClock className="size-4" />} title="This month" />
      <Card>
        <CardContent className="space-y-3 pt-4">
          {monthly <= 0 || !rebalance ? (
            <p className="text-sm text-muted-foreground">
              Set a monthly amount in your plan and add your holdings to see exactly where this
              month&apos;s money should go.
            </p>
          ) : (
            <>
              <p className="text-sm">
                Of your <span className="font-semibold">{gbp(monthly)}</span> this month, put:
              </p>
              <div className="grid grid-cols-3 gap-2 text-center">
                {([
                  ["Shares", rebalance.equity],
                  ["Bonds", rebalance.bonds],
                  ["Cash", rebalance.cash],
                ] as const).map(([label, amount]) => (
                  <div key={label} className="rounded-lg border p-2">
                    <p className="text-lg font-bold tabular-nums">{gbp(amount)}</p>
                    <p className="text-xs text-muted-foreground">{label}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {rebalance.fixesDrift
                  ? "This split moves you back to your target using new money only, so nothing needs selling."
                  : `New money alone leaves you about ${rebalance.afterDriftMax.toFixed(0)} points off target. Switching between funds inside an ISA or pension costs no tax if you want to speed it up.`}
              </p>
            </>
          )}
        </CardContent>
      </Card>

      {warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map((warning) => (
            <div key={warning.title} className={`flex gap-2 rounded-lg border p-3 text-sm ${levelStyle[warning.level]}`}>
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-medium">{warning.title}</p>
                <p className="text-xs opacity-90">{warning.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const YEAR_CHOICES = [5, 10, 20, 30];

function compact(value: number): string {
  if (value >= 1_000_000) return `£${(value / 1_000_000).toFixed(1)}m`;
  if (value >= 1000) return `£${Math.round(value / 1000)}k`;
  return `£${Math.round(value)}`;
}

export function ProjectionCard({ state }: { state: InvestState }) {
  const hasHoldings = state.holdings.length > 0;
  const [years, setYears] = useState(20);
  const [monthly, setMonthly] = useState(String(state.profile?.monthlyContribution ?? 0));
  const [mix, setMix] = useState<"current" | "target">(hasHoldings ? "current" : "target");
  const [goal, setGoal] = useState("");

  const weights = useMemo(() => {
    if (mix === "target" && state.profile) {
      const t = state.profile.target;
      return normalizeWeights({ equity: t.equity, bonds: t.bonds, cash: t.cash, other: 0 });
    }
    return normalizeWeights(state.weights);
  }, [mix, state.profile, state.weights]);

  const result = useMemo(
    () =>
      simulate({
        startValue: state.summary.value,
        monthlyContribution: Math.max(0, Number(monthly) || 0),
        years,
        weights,
        runs: 1200,
        target: Number(goal) > 0 ? Number(goal) : undefined,
      }),
    [state.summary.value, monthly, years, weights, goal],
  );

  const data = result.years.map((year, i) => ({
    year,
    floor: result.p10[i],
    band: result.p90[i] - result.p10[i],
    median: result.p50[i],
    paid: result.contributed[i],
  }));
  const last = result.years.length - 1;

  return (
    <section className="space-y-3" aria-label="Projection">
      <SectionTitle icon={<LineChartIcon className="size-4" />} title="Where could this go?" />
      <Card>
        <CardContent className="space-y-4 pt-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Years">
              <Select value={String(years)} onValueChange={(v) => v && setYears(Number(v))}>
                <SelectTrigger className="w-full" aria-label="Years"><SelectValue>{years} years</SelectValue></SelectTrigger>
                <SelectContent>
                  {YEAR_CHOICES.map((y) => (<SelectItem key={y} value={String(y)}>{y} years</SelectItem>))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Per month (£)">
              <Input type="number" inputMode="decimal" min="0" step="any" value={monthly} onChange={(e) => setMonthly(e.target.value)} aria-label="Projection monthly amount" />
            </Field>
            <Field label="Mix">
              <Select value={mix} onValueChange={(v) => v && setMix(v as "current" | "target")}>
                <SelectTrigger className="w-full" aria-label="Mix"><SelectValue>{mix === "current" ? "What I hold" : "My target"}</SelectValue></SelectTrigger>
                <SelectContent>
                  <SelectItem value="current" disabled={!hasHoldings}>What I hold</SelectItem>
                  <SelectItem value="target" disabled={!state.profile}>My target</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Goal (£, optional)">
              <Input type="number" inputMode="decimal" min="0" step="any" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="100000" aria-label="Goal amount" />
            </Field>
          </div>

          <div className="h-64" data-testid="projection-chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis dataKey="year" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}y`} />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={52} tickFormatter={(v) => compact(Number(v))} />
                <Tooltip
                  formatter={(value, name) => {
                    const labels: Record<string, string> = { median: "Typical", paid: "You pay in" };
                    return [gbp(Number(value)), labels[String(name)] ?? String(name)];
                  }}
                  labelFormatter={(label) => `After ${label} years`}
                  contentStyle={{ borderRadius: "0.75rem", border: "1px solid var(--border)", backgroundColor: "var(--card)" }}
                />
                <Area type="monotone" dataKey="floor" stackId="range" stroke="none" fill="transparent" />
                <Area type="monotone" dataKey="band" stackId="range" stroke="none" fill="#10b981" fillOpacity={0.18} name="Likely range" />
                <Line type="monotone" dataKey="median" stroke="#059669" strokeWidth={2} dot={false} name="median" />
                <Line type="monotone" dataKey="paid" stroke="#94a3b8" strokeDasharray="4 4" strokeWidth={1.5} dot={false} name="paid" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Typical outcome</p>
              <p className="text-lg font-bold tabular-nums" data-testid="projection-median">{gbp(result.p50[last])}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Likely range (8 in 10)</p>
              <p className="font-semibold tabular-nums">{gbp(result.p10[last])} to {gbp(result.p90[last])}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">{result.chanceOfTarget !== null ? "Chance of reaching your goal" : "You pay in"}</p>
              <p className="font-semibold tabular-nums">
                {result.chanceOfTarget !== null ? pct(result.chanceOfTarget * 100) : gbp(result.contributed[last])}
              </p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            In today&apos;s money (after inflation). {pct(weights.equity * 100)} shares, {pct(weights.bonds * 100)} bonds,{" "}
            {pct(weights.cash * 100)} cash. Expected about {(result.stats.mean * 100).toFixed(1)}% a year above inflation, with a
            typical yearly swing of {(result.stats.vol * 100).toFixed(0)}%. The shaded band covers 8 in 10 simulated futures, so
            1 in 10 did worse.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}

export function RiskCard({ state }: { state: InvestState }) {
  const hasHoldings = state.summary.value > 0;
  const weights: Weights = hasHoldings
    ? state.weights
    : state.profile
      ? { ...state.profile.target, other: 0 }
      : { equity: 60, bonds: 40, cash: 0, other: 0 };
  const value = hasHoldings ? state.summary.value : 10_000;
  const results = stressTest(weights, value);

  const [feeYears, setFeeYears] = useState("25");
  const [cheap, setCheap] = useState("0.2");
  const [pricey, setPricey] = useState("1.5");
  const drag = feeDrag(
    state.summary.value,
    state.profile?.monthlyContribution ?? 0,
    Math.max(1, Math.min(60, Number(feeYears) || 25)),
    0.06,
    Math.max(0, Number(cheap) || 0) / 100,
    Math.max(0, Number(pricey) || 0) / 100,
  );

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldAlert className="size-4" />
            Stress test
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-xs text-muted-foreground">
            What past crashes would have done to {hasHoldings ? "your portfolio" : "a £10,000 portfolio with your target mix"}.
          </p>
          <div className="divide-y rounded-lg border">
            {results.map(({ scenario, changePercent, changeAmount }) => (
              <div key={scenario.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{scenario.name}</p>
                  <p className="text-xs text-muted-foreground">{scenario.period}</p>
                </div>
                <div className="text-right tabular-nums">
                  <p className={`font-semibold ${gainClass(changeAmount)}`}>{gbp(changeAmount)}</p>
                  <p className="text-xs text-muted-foreground">{changePercent.toFixed(0)}%</p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">Rough, rounded peak-to-trough moves for illustration only.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Percent className="size-4" />
            What fees cost you
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <Field label="Low fee %"><Input type="number" step="any" min="0" value={cheap} onChange={(e) => setCheap(e.target.value)} aria-label="Low fee" /></Field>
            <Field label="High fee %"><Input type="number" step="any" min="0" value={pricey} onChange={(e) => setPricey(e.target.value)} aria-label="High fee" /></Field>
            <Field label="Years"><Input type="number" step="1" min="1" max="60" value={feeYears} onChange={(e) => setFeeYears(e.target.value)} aria-label="Fee years" /></Field>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Extra fees paid over {Math.max(1, Math.min(60, Number(feeYears) || 25))} years</p>
            <p className="text-2xl font-bold tabular-nums text-red-600 dark:text-red-400" data-testid="fee-cost">{gbp(drag.cost)}</p>
            <p className="text-xs text-muted-foreground">
              {gbp(drag.cheap)} at {cheap}% vs {gbp(drag.expensive)} at {pricey}%, assuming 6% a year before fees and your monthly amount.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
