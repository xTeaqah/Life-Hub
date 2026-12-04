"use client";

import { useState } from "react";
import { CheckCircle2, Circle, Eye, Lightbulb, PiggyBank, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { InvestState } from "@/lib/invest/store";
import { ALLOWANCES } from "@/lib/invest/tax";
import { ACCOUNT_LABEL, ACCOUNTS, type AccountType } from "@/lib/invest/types";
import { Field, gainClass, gbp, gbpExact, SectionTitle, signedPct } from "./shared";

const levelStyle = {
  wait: "border-red-500/40 bg-red-500/5",
  start_small: "border-amber-500/40 bg-amber-500/5",
  go: "border-emerald-500/40 bg-emerald-500/5",
} as const;

export function ReadinessCard({ state }: { state: InvestState }) {
  const { readiness } = state;
  return (
    <section className="space-y-3" aria-label="Readiness">
      <SectionTitle icon={<ShieldCheck className="size-4" />} title="Are you ready to invest?" />
      <Card className={levelStyle[readiness.level]}>
        <CardContent className="space-y-3 pt-4">
          <p className="text-sm font-medium" data-testid="readiness-headline">{readiness.headline}</p>
          <ul className="space-y-2">
            {readiness.steps.map((step) => (
              <li key={step.id} className="flex gap-2 text-sm">
                {step.status === "done" ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">{step.title}</p>
                  <p className="text-xs text-muted-foreground">{step.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}

function AllowanceBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const share = Math.min(100, (used / limit) * 100);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {gbp(used)} of {gbp(limit)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

interface TaxProps {
  state: InvestState;
  busy: boolean;
  onAdd: (payload: { account: AccountType; amount: number; date: string; note: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function TaxCard({ state, busy, onAdd, onDelete }: TaxProps) {
  const { allowance, taxYear, contributions } = state;
  const [account, setAccount] = useState<AccountType>("isa");
  const [amount, setAmount] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    if (!(value > 0)) return;
    await onAdd({ account, amount: value, date: state.today, note: "" });
    setAmount("");
  }

  return (
    <section className="space-y-3" aria-label="Tax-free allowances">
      <SectionTitle icon={<PiggyBank className="size-4" />} title={`Tax-free allowances ${taxYear.label}`} />
      <Card>
        <CardContent className="space-y-4 pt-4">
          <AllowanceBar label="ISA allowance (all ISAs)" used={allowance.isaUsed} limit={ALLOWANCES.isa} />
          <AllowanceBar label="of which Lifetime ISA" used={allowance.lisaUsed} limit={ALLOWANCES.lisa} />
          <p className="text-xs text-muted-foreground">
            {taxYear.daysLeft} days left in the tax year. The ISA allowance does not carry over, so
            unused room is lost on 5 April. Money paid into a pension is tracked separately.
          </p>

          <form onSubmit={(e) => void submit(e)} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <Field label="Account">
              <Select value={account} onValueChange={(v) => v && setAccount(v as AccountType)}>
                <SelectTrigger className="w-full" aria-label="Contribution account"><SelectValue>{ACCOUNT_LABEL[account]}</SelectValue></SelectTrigger>
                <SelectContent>
                  {ACCOUNTS.map((a) => (<SelectItem key={a} value={a}>{ACCOUNT_LABEL[a]}</SelectItem>))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Paid in (£)">
              <Input type="number" inputMode="decimal" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Contribution amount" />
            </Field>
            <Button type="submit" size="icon" disabled={busy || !(Number(amount) > 0)} aria-label="Log contribution">
              <Plus className="size-4" />
            </Button>
          </form>

          {contributions.length > 0 && (
            <ul className="divide-y rounded-lg border text-sm">
              {contributions.slice(0, 8).map((c) => (
                <li key={c.id} className="flex items-center gap-2 px-3 py-1.5">
                  <span className="text-xs tabular-nums text-muted-foreground">{c.date.slice(5)}</span>
                  <span className="flex-1">{ACCOUNT_LABEL[c.account]}</span>
                  <span className="font-medium tabular-nums">{gbpExact(c.amount)}</span>
                  <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label="Remove contribution" disabled={busy} onClick={() => void onDelete(c.id)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

export function IdeasCard({ state }: { state: InvestState }) {
  const { model, profile } = state;
  if (!model || !profile) return null;
  return (
    <section className="space-y-3" aria-label="Ideas">
      <SectionTitle icon={<Lightbulb className="size-4" />} title="A simple way to match your plan" />
      <Card>
        <CardContent className="space-y-3 pt-4">
          <div className="space-y-2">
            {model.lines.map((line) => (
              <div key={line.fund.id} className="flex gap-3 text-sm">
                <span className="w-10 shrink-0 text-right font-semibold tabular-nums">{line.weight}%</span>
                <div className="min-w-0">
                  <p className="font-medium">
                    {line.fund.name}
                    {line.fund.symbol && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{line.fund.symbol}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {line.reason}
                    {line.fund.fee > 0 && ` Fee about ${(line.fund.fee * 100).toFixed(2)}% a year.`}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Blended fee about {(model.blendedFee * 100).toFixed(2)}% a year.
            {model.singleFund && (
              <>
                {" "}Prefer one fund? <span className="font-medium text-foreground">{model.singleFund.name}</span> keeps this mix
                for you automatically ({(model.singleFund.fee * 100).toFixed(2)}% a year).
              </>
            )}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Examples of widely used low-cost UK-available funds, not a recommendation to buy. Compare alternatives and check fees on the provider&apos;s factsheet.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}

interface WatchProps {
  state: InvestState;
  busy: boolean;
  onAdd: (payload: { symbol: string; exchange: string; name: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function WatchlistCard({ state, busy, onAdd, onDelete }: WatchProps) {
  const [symbol, setSymbol] = useState("");
  const [name, setName] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!symbol.trim()) return;
    await onAdd({ symbol: symbol.trim().toUpperCase(), exchange: "LSE", name: name.trim() });
    setSymbol("");
    setName("");
  }

  return (
    <section className="space-y-3" aria-label="Watchlist">
      <SectionTitle icon={<Eye className="size-4" />} title="Watchlist" />
      <Card>
        <CardContent className="space-y-3 pt-4">
          <form onSubmit={(e) => void submit(e)} className="grid grid-cols-[1fr_1.4fr_auto] items-end gap-2">
            <Field label="Ticker"><Input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="VWRL" aria-label="Watch ticker" /></Field>
            <Field label="Name (optional)"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Vanguard All-World" aria-label="Watch name" /></Field>
            <Button type="submit" size="icon" disabled={busy || !symbol.trim()} aria-label="Add to watchlist"><Plus className="size-4" /></Button>
          </form>
          {state.watchlist.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Track funds and shares you are curious about. {state.quotesEnabled ? "Prices update when you open this page." : "Live prices turn on once a market data key is added to the app."}
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {state.watchlist.map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {item.symbol} <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">{item.exchange}</Badge>
                    </p>
                    {item.name && <p className="truncate text-xs text-muted-foreground">{item.name}</p>}
                  </div>
                  <div className="text-right tabular-nums">
                    {item.price !== null ? (
                      <>
                        <p className="font-medium">{gbpExact(item.price)}</p>
                        {item.changePercent !== null && <p className={`text-xs ${gainClass(item.changePercent)}`}>{signedPct(item.changePercent, 2)} today</p>}
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">No price yet</p>
                    )}
                  </div>
                  <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={`Remove ${item.symbol}`} disabled={busy} onClick={() => void onDelete(item.id)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
