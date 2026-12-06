"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Bot,
  CandlestickChart,
  Info,
  Lightbulb,
  ListOrdered,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Wallet,
} from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { gainClass, SectionTitle } from "@/components/hub/invest/shared";
import { formatCurrencyExact } from "@/lib/format";
import type { ForexState } from "@/lib/forex/store";
import { FOREX_STRATEGIES } from "@/lib/forex/types";

function money(value: number) {
  return formatCurrencyExact(value, "GBP");
}

function signed(value: number) {
  return `${value > 0 ? "+" : ""}${money(value)}`;
}

export function ForexPanel() {
  const [state, setState] = useState<ForexState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fundAmount, setFundAmount] = useState("1000");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const started = useRef(false);

  const call = useCallback(async (url: string, method = "GET", body?: unknown): Promise<ForexState | null> => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        cache: "no-store",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as (ForexState & { error?: string }) | null;
      if (data && "account" in data) setState(data);
      if (!res.ok || !data) throw new Error(data?.error ?? `Request failed (${res.status})`);
      if (data.error) throw new Error(data.error);
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const first = await call("/api/forex");
      if (first?.bot.enabled) await call("/api/forex/tick", "POST");
    })();
  }, [call]);

  if (!state) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground" role="status">
        {error ?? "Loading forex paper desk..."}
      </p>
    );
  }

  const equityData = state.equity.map((point) => ({
    label: new Date(point.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
    equity: Number(point.equity.toFixed(2)),
    cash: Number(point.cash.toFixed(2)),
  }));

  return (
    <div className="space-y-8" data-testid="forex-panel">
      {error && (
        <p className="rounded-lg border border-red-500/40 bg-red-500/5 p-3 text-sm text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}

      <Card>
        <CardContent className="space-y-3 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-lg font-semibold">
                <Bot className="size-5 text-emerald-600" />
                Paper forex desk
              </p>
              <p className="text-sm text-muted-foreground">
                Fund a simulated balance and let a rules bot open and close FX trades automatically.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy}
              onClick={() => void call("/api/forex/tick", "POST")}
            >
              <RefreshCw className="size-3.5" />
              Run tick
            </Button>
          </div>
          <p className="flex gap-2 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Paper desk only — Life Hub never holds your money. Advised trades and the bot are
              educational signals for this simulated account, not regulated advice. Live money would
              need your own broker account plus API keys (e.g. OANDA / IG) so orders go there, not here.
            </span>
          </p>
        </CardContent>
      </Card>

      <section className="space-y-3" aria-label="Account">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Equity</CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums" data-testid="forex-equity">
                {money(state.account.equity)}
              </p>
              <p className={`text-xs tabular-nums ${gainClass(state.account.openPnl)}`}>
                Open {signed(state.account.openPnl)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Cash</CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums">{money(state.account.cash)}</p>
              <p className="text-xs text-muted-foreground">Free for new trades</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Realized</CardHeader>
            <CardContent>
              <p className={`text-2xl font-bold tabular-nums ${gainClass(state.account.realizedPnl)}`}>
                {signed(state.account.realizedPnl)}
              </p>
              <p className="text-xs text-muted-foreground">Closed trades</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Funded</CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums">{money(state.account.totalFunded)}</p>
              <p className="text-xs text-muted-foreground">
                Withdrawn {money(state.account.totalWithdrawn)}
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-2" aria-label="Fund and bot">
        <Card>
          <CardContent className="space-y-3 pt-4">
            <SectionTitle icon={<Wallet className="size-4" />} title="Paper funding" />
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="forex-fund">Add funds (£)</Label>
                <Input
                  id="forex-fund"
                  type="number"
                  min="1"
                  step="any"
                  value={fundAmount}
                  onChange={(e) => setFundAmount(e.target.value)}
                  aria-label="Paper fund amount"
                />
              </div>
              <Button
                type="button"
                className="gap-1.5 self-end"
                disabled={busy || !(Number(fundAmount) > 0)}
                onClick={() => void call("/api/forex/fund", "POST", { amount: Number(fundAmount) })}
              >
                <Plus className="size-4" />
                Fund
              </Button>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="forex-withdraw">Withdraw cash (£)</Label>
                <Input
                  id="forex-withdraw"
                  type="number"
                  min="1"
                  step="any"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  aria-label="Paper withdraw amount"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                className="self-end"
                disabled={busy || !(Number(withdrawAmount) > 0)}
                onClick={() =>
                  void call("/api/forex/withdraw", "POST", { amount: Number(withdrawAmount) }).then(
                    (next) => next && setWithdrawAmount(""),
                  )
                }
              >
                Withdraw
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3 pt-4">
            <SectionTitle icon={<Bot className="size-4" />} title="Auto-trade bot">
              <Badge variant={state.bot.enabled ? "default" : "secondary"}>
                {state.bot.enabled ? "Running" : "Paused"}
              </Badge>
            </SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <Label>Strategy</Label>
                <Select
                  value={state.bot.strategy}
                  onValueChange={(value) => {
                    if (!value) return;
                    void call("/api/forex/bot", "PATCH", { strategy: value });
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Bot strategy">
                    <SelectValue>
                      {FOREX_STRATEGIES.find((s) => s.id === state.bot.strategy)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {FOREX_STRATEGIES.map((strategy) => (
                      <SelectItem key={strategy.id} value={strategy.id}>
                        {strategy.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="forex-risk">Risk per trade (%)</Label>
                <Input
                  id="forex-risk"
                  type="number"
                  min="0.5"
                  max="10"
                  step="0.5"
                  defaultValue={state.bot.riskPercent}
                  aria-label="Risk percent"
                  onBlur={(e) => {
                    const riskPercent = Number(e.target.value);
                    if (riskPercent > 0) void call("/api/forex/bot", "PATCH", { riskPercent });
                  }}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {FOREX_STRATEGIES.find((s) => s.id === state.bot.strategy)?.blurb}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="gap-1.5"
                disabled={busy}
                onClick={() =>
                  void call("/api/forex/bot", "PATCH", { enabled: !state.bot.enabled }).then((next) => {
                    if (next && !state.bot.enabled) void call("/api/forex/tick", "POST");
                  })
                }
              >
                {state.bot.enabled ? <Pause className="size-4" /> : <Play className="size-4" />}
                {state.bot.enabled ? "Pause bot" : "Start bot"}
              </Button>
              <p className="self-center text-xs text-muted-foreground">
                Max {state.bot.maxPositions} positions
                {state.bot.lastTickAt
                  ? ` · last tick ${new Date(state.bot.lastTickAt).toLocaleTimeString("en-GB")}`
                  : ""}
              </p>
            </div>
            {state.lastTick && (
              <p className="text-xs text-muted-foreground">
                Last tick: opened {state.lastTick.opened}, closed {state.lastTick.closed}
                {state.lastTick.skipped ? ` · ${state.lastTick.skipped}` : ""}
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3" aria-label="Advised trades">
        <SectionTitle icon={<Lightbulb className="size-4" />} title="Advised trades">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5"
            disabled={busy}
            onClick={() => void call("/api/forex/tick", "POST")}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        </SectionTitle>
        <Card>
          <CardContent className="space-y-3 pt-4">
            <p className="text-sm text-muted-foreground">
              Setups from your current strategy. Take one on the paper desk, or copy the levels into
              your own broker if you trade live elsewhere.
            </p>
            {state.advice.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                No clear setup right now. Try another strategy or refresh after prices move.
              </p>
            ) : (
              <div className="space-y-3">
                {state.advice.map((advice) => (
                  <div
                    key={`${advice.pair}-${advice.side}`}
                    className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                    data-testid="forex-advice"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{advice.pair}</p>
                        <Badge variant={advice.side === "long" ? "default" : "secondary"}>
                          {advice.side === "long" ? "Buy / long" : "Sell / short"}
                        </Badge>
                        {advice.changePercent !== null && (
                          <span className={`text-xs tabular-nums ${gainClass(advice.changePercent)}`}>
                            {advice.changePercent > 0 ? "+" : ""}
                            {advice.changePercent.toFixed(2)}%
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">{advice.reason}</p>
                      <p className="text-xs text-muted-foreground">
                        Entry {advice.entryPrice} · stop {advice.stopLoss.toFixed(advice.pair.includes("JPY") ? 3 : 5)} ·
                        take {advice.takeProfit.toFixed(advice.pair.includes("JPY") ? 3 : 5)} · size ~
                        {money(advice.suggestedNotional)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      className="shrink-0"
                      disabled={busy || advice.alreadyOpen || !advice.canAfford}
                      onClick={() => void call("/api/forex/advice", "POST", { pair: advice.pair })}
                    >
                      {advice.alreadyOpen
                        ? "Already open"
                        : !advice.canAfford
                          ? "Need cash"
                          : "Take on paper"}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3" aria-label="Equity curve">
        <SectionTitle icon={<RefreshCw className="size-4" />} title="Equity curve" />
        <Card>
          <CardContent className="pt-4">
            {equityData.length < 2 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Fund the desk and run a few ticks to build an equity history.
              </p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={equityData} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={56}
                      tickFormatter={(v) => money(Number(v))}
                    />
                    <Tooltip
                      formatter={(value) => money(Number(value ?? 0))}
                      contentStyle={{
                        borderRadius: "0.75rem",
                        border: "1px solid var(--border)",
                        backgroundColor: "var(--card)",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="equity"
                      name="Equity"
                      stroke="#10b981"
                      fill="#10b98133"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="cash"
                      name="Cash"
                      stroke="#64748b"
                      strokeWidth={1.5}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-3 lg:grid-cols-2" aria-label="Markets and positions">
        <Card>
          <CardContent className="space-y-3 pt-4">
            <SectionTitle icon={<CandlestickChart className="size-4" />} title="Live pairs" />
            <p className="text-xs text-muted-foreground">
              {state.quotesLive ? "Twelve Data quotes" : "Demo feed (add TWELVE_DATA_API_KEY for live FX)"}
            </p>
            <div className="divide-y">
              {state.quotes.map((quote) => (
                <div key={quote.pair} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium">{quote.pair}</span>
                  <div className="text-right">
                    <p className="tabular-nums">{quote.price}</p>
                    {quote.changePercent !== null && (
                      <p className={`text-xs tabular-nums ${gainClass(quote.changePercent)}`}>
                        {quote.changePercent > 0 ? "+" : ""}
                        {quote.changePercent.toFixed(2)}%
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3 pt-4">
            <SectionTitle icon={<Activity className="size-4" />} title="Open positions" />
            {state.openPositions.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">
                No open trades. Start the bot and run a tick after funding.
              </p>
            ) : (
              <div className="divide-y">
                {state.openPositions.map((position) => (
                  <div key={position.id} className="flex items-start justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {position.pair}{" "}
                        <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                          {position.side}
                        </Badge>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {money(position.notional)} @ {position.entryPrice}
                        {position.markPrice ? ` → ${position.markPrice}` : ""}
                      </p>
                    </div>
                    <p className={`text-sm font-semibold tabular-nums ${gainClass(position.unrealizedPnl ?? 0)}`}>
                      {signed(position.unrealizedPnl ?? 0)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3" aria-label="Trade log">
        <SectionTitle icon={<ListOrdered className="size-4" />} title="Trade log" />
        <Card>
          <CardContent className="divide-y p-0">
            {state.trades.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No activity yet.</p>
            ) : (
              state.trades.slice(0, 24).map((trade) => (
                <div key={trade.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {trade.action} {trade.pair !== "CASH" ? trade.pair : ""}
                      {trade.side && trade.action !== "fund" && trade.action !== "withdraw"
                        ? ` · ${trade.side}`
                        : ""}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {trade.reason || new Date(trade.createdAt).toLocaleString("en-GB")}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tabular-nums">{money(trade.notional)}</p>
                    {trade.pnl !== null && (
                      <p className={`text-xs tabular-nums ${gainClass(trade.pnl)}`}>{signed(trade.pnl)}</p>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
