"use client";

import { useState } from "react";
import { Pencil, Plus, RefreshCw, Trash2, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FUND_IDEAS } from "@/lib/invest/funds";
import type { InvestState } from "@/lib/invest/store";
import {
  ACCOUNT_LABEL,
  ACCOUNTS,
  ASSET_CLASS_LABEL,
  ASSET_CLASSES,
  REGION_LABEL,
  REGIONS,
  type AccountType,
  type AssetClass,
  type HoldingKind,
  type PricedHolding,
  type Region,
} from "@/lib/invest/types";
import { CLASS_COLOR, Field, gainClass, gbp, gbpExact, SectionTitle, signedPct, TargetBar } from "./shared";

export interface HoldingPayload {
  name: string;
  symbol: string;
  exchange: string;
  kind: HoldingKind;
  assetClass: AssetClass;
  region: Region;
  account: AccountType;
  units: number;
  avgCost: number;
  manualPrice: number | null;
}

export interface HoldingPatch {
  account?: AccountType;
  units?: number;
  avgCost?: number;
  manualPrice?: number | null;
}

interface PortfolioProps {
  state: InvestState;
  busy: boolean;
  onAdd: (payload: HoldingPayload) => Promise<void>;
  onUpdate: (id: string, patch: HoldingPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

const SOURCE_LABEL = { live: "Live price", manual: "Your price", cost: "At cost" } as const;

function emptyForm() {
  return {
    idea: "custom",
    name: "",
    symbol: "",
    exchange: "LSE",
    kind: "fund" as HoldingKind,
    assetClass: "equity" as AssetClass,
    region: "global" as Region,
    account: "isa" as AccountType,
    units: "",
    avgCost: "",
    manualPrice: "",
  };
}

export function PortfolioCard({ state, busy, onAdd, onUpdate, onDelete, onRefresh }: PortfolioProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<PricedHolding | null>(null);
  const [edit, setEdit] = useState({ units: "", avgCost: "", manualPrice: "", account: "isa" as AccountType });

  const { summary, holdings, profile, weights } = state;

  function pickIdea(id: string) {
    const idea = FUND_IDEAS.find((f) => f.id === id);
    if (!idea) {
      setForm({ ...form, idea: "custom" });
      return;
    }
    setForm({
      ...form,
      idea: id,
      name: idea.name,
      symbol: idea.symbol,
      exchange: idea.exchange || "LSE",
      kind: "fund",
      assetClass: idea.assetClass === "other" ? "equity" : idea.assetClass,
      region: idea.region,
    });
  }

  async function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    const units = Number(form.units);
    if (!form.name.trim() || !(units > 0)) return;
    await onAdd({
      name: form.name.trim(),
      symbol: form.symbol.trim(),
      exchange: form.symbol.trim() ? form.exchange.trim() : "",
      kind: form.kind,
      assetClass: form.assetClass,
      region: form.region,
      account: form.account,
      units,
      avgCost: Math.max(0, Number(form.avgCost) || 0),
      manualPrice: form.manualPrice === "" ? null : Math.max(0, Number(form.manualPrice) || 0),
    });
    setForm(emptyForm());
    setAddOpen(false);
  }

  function startEdit(holding: PricedHolding) {
    setEditing(holding);
    setEdit({
      units: String(holding.units),
      avgCost: String(holding.avgCost),
      manualPrice: holding.manualPrice === null ? "" : String(holding.manualPrice),
      account: holding.account,
    });
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const units = Number(edit.units);
    if (!(units > 0)) return;
    await onUpdate(editing.id, {
      units,
      avgCost: Math.max(0, Number(edit.avgCost) || 0),
      manualPrice: edit.manualPrice === "" ? null : Math.max(0, Number(edit.manualPrice) || 0),
      account: edit.account,
    });
    setEditing(null);
  }

  const classRows = [
    { key: "equity", label: "Shares", value: weights.equity + weights.other, target: profile?.target.equity },
    { key: "bonds", label: "Bonds", value: weights.bonds, target: profile?.target.bonds },
    { key: "cash", label: "Cash", value: weights.cash, target: profile?.target.cash },
  ];

  return (
    <section className="space-y-3" aria-label="Portfolio">
      <SectionTitle icon={<Wallet className="size-4" />} title="Your portfolio">
        <div className="flex gap-2">
          {state.quotesEnabled && holdings.some((h) => h.symbol) && (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={() => void onRefresh()}>
              <RefreshCw className="size-3.5" />
              Prices
            </Button>
          )}
          <Button type="button" size="sm" className="gap-1.5" onClick={() => setAddOpen(true)}>
            <Plus className="size-4" />
            Add holding
          </Button>
        </div>
      </SectionTitle>

      {holdings.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Add what you own, such as a fund in your ISA or a share, to see your mix, risk and projections.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Card>
              <CardHeader className="px-3 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground sm:px-4 sm:text-xs">Value</CardHeader>
              <CardContent className="px-3 sm:px-4">
                <p className="text-base font-bold tabular-nums sm:text-2xl" data-testid="invest-value">
                  {gbpExact(summary.value)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="px-3 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground sm:px-4 sm:text-xs">Paid in</CardHeader>
              <CardContent className="px-3 sm:px-4">
                <p className="text-base font-bold tabular-nums sm:text-2xl">{gbpExact(summary.cost)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="px-3 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground sm:px-4 sm:text-xs">Gain / loss</CardHeader>
              <CardContent>
                <p className={`text-base font-bold tabular-nums sm:text-2xl ${gainClass(summary.gain)}`}>
                  {gbpExact(summary.gain)}
                </p>
                {summary.gainPercent !== null && (
                  <p className={`text-xs ${gainClass(summary.gain)}`}>{signedPct(summary.gainPercent)}</p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="space-y-3 pt-4">
              <p className="text-sm font-medium">
                Your mix{profile ? " vs your target" : ""}
              </p>
              {classRows.map((row) => (
                <TargetBar key={row.key} label={row.label} value={row.value} target={row.target} color={CLASS_COLOR[row.key]} />
              ))}
              {state.drift && state.drift.max >= 5 && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  You are {state.drift.max.toFixed(0)} points away from your target in at least one
                  area. See &quot;This month&quot; below for how to steer back with new money.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="divide-y p-0">
              {holdings.map((holding) => (
                <div key={holding.id} className="flex items-center gap-3 px-4 py-3" data-testid="holding-row">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{holding.name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                        {ACCOUNT_LABEL[holding.account]}
                      </Badge>
                      <span>{holding.units.toLocaleString("en-GB", { maximumFractionDigits: 4 })} units</span>
                      <span>
                        {gbpExact(holding.price)} · {SOURCE_LABEL[holding.priceSource]}
                      </span>
                      <span>{holding.weight.toFixed(0)}% of portfolio</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">{gbp(holding.value)}</p>
                    {holding.gainPercent !== null && (
                      <p className={`text-xs tabular-nums ${gainClass(holding.gain)}`}>
                        {signedPct(holding.gainPercent)}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0">
                    <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={`Edit ${holding.name}`} onClick={() => startEdit(holding)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground" disabled={busy} aria-label={`Delete ${holding.name}`} onClick={() => void onDelete(holding.id)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          {holdings.some((h) => h.priceSource === "cost") && (
            <p className="text-xs text-muted-foreground">
              Holdings marked &quot;At cost&quot; have no current price yet. Edit them to type today&apos;s price
              {state.quotesEnabled ? ", or add a ticker such as VWRL on LSE to get live prices" : ""}.
            </p>
          )}
        </>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add a holding</DialogTitle>
            <DialogDescription>Enter what you own. Prices are in pounds per unit.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void submitAdd(e)} className="space-y-3">
            <Field label="Start from a common fund">
              <Select value={form.idea} onValueChange={(v) => v && pickIdea(v)}>
                <SelectTrigger className="w-full" aria-label="Common funds">
                  <SelectValue>{form.idea === "custom" ? "Something else" : FUND_IDEAS.find((f) => f.id === form.idea)?.name}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="custom">Something else</SelectItem>
                  {FUND_IDEAS.filter((f) => f.id !== "cash").map((fund) => (
                    <SelectItem key={fund.id} value={fund.id}>
                      {fund.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Vanguard FTSE Global All Cap" required aria-label="Holding name" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Ticker (optional)" hint="For live prices, e.g. VWRL">
                <Input value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })} placeholder="VWRL" aria-label="Ticker" />
              </Field>
              <Field label="Exchange">
                <Input value={form.exchange} onChange={(e) => setForm({ ...form, exchange: e.target.value })} placeholder="LSE" aria-label="Exchange" />
              </Field>
              <Field label="Type">
                <Select value={form.kind} onValueChange={(v) => v && setForm({ ...form, kind: v as HoldingKind })}>
                  <SelectTrigger className="w-full" aria-label="Type"><SelectValue>{form.kind === "fund" ? "Fund / ETF" : "Single share"}</SelectValue></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fund">Fund / ETF</SelectItem>
                    <SelectItem value="stock">Single share</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Account">
                <Select value={form.account} onValueChange={(v) => v && setForm({ ...form, account: v as AccountType })}>
                  <SelectTrigger className="w-full" aria-label="Account"><SelectValue>{ACCOUNT_LABEL[form.account]}</SelectValue></SelectTrigger>
                  <SelectContent>
                    {ACCOUNTS.map((a) => (<SelectItem key={a} value={a}>{ACCOUNT_LABEL[a]}</SelectItem>))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Asset class">
                <Select value={form.assetClass} onValueChange={(v) => v && setForm({ ...form, assetClass: v as AssetClass })}>
                  <SelectTrigger className="w-full" aria-label="Asset class"><SelectValue>{ASSET_CLASS_LABEL[form.assetClass]}</SelectValue></SelectTrigger>
                  <SelectContent>
                    {ASSET_CLASSES.map((a) => (<SelectItem key={a} value={a}>{ASSET_CLASS_LABEL[a]}</SelectItem>))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Region">
                <Select value={form.region} onValueChange={(v) => v && setForm({ ...form, region: v as Region })}>
                  <SelectTrigger className="w-full" aria-label="Region"><SelectValue>{REGION_LABEL[form.region]}</SelectValue></SelectTrigger>
                  <SelectContent>
                    {REGIONS.map((r) => (<SelectItem key={r} value={r}>{REGION_LABEL[r]}</SelectItem>))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Units owned">
                <Input type="number" inputMode="decimal" min="0" step="any" value={form.units} onChange={(e) => setForm({ ...form, units: e.target.value })} required aria-label="Units owned" />
              </Field>
              <Field label="Average price paid (£)">
                <Input type="number" inputMode="decimal" min="0" step="any" value={form.avgCost} onChange={(e) => setForm({ ...form, avgCost: e.target.value })} required aria-label="Average price paid" />
              </Field>
              <Field label="Today's price (£, optional)" hint="Used when there is no live price.">
                <Input type="number" inputMode="decimal" min="0" step="any" value={form.manualPrice} onChange={(e) => setForm({ ...form, manualPrice: e.target.value })} aria-label="Today's price" />
              </Field>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={busy || !form.name.trim() || !(Number(form.units) > 0)}>Add holding</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing?.name}</DialogTitle>
            <DialogDescription>Update what you own or its current price.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void submitEdit(e)} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Units owned">
                <Input type="number" inputMode="decimal" min="0" step="any" value={edit.units} onChange={(e) => setEdit({ ...edit, units: e.target.value })} aria-label="Edit units" />
              </Field>
              <Field label="Average price paid (£)">
                <Input type="number" inputMode="decimal" min="0" step="any" value={edit.avgCost} onChange={(e) => setEdit({ ...edit, avgCost: e.target.value })} aria-label="Edit average price" />
              </Field>
              <Field label="Today's price (£)" hint="Leave empty to use cost.">
                <Input type="number" inputMode="decimal" min="0" step="any" value={edit.manualPrice} onChange={(e) => setEdit({ ...edit, manualPrice: e.target.value })} aria-label="Edit today's price" />
              </Field>
              <Field label="Account">
                <Select value={edit.account} onValueChange={(v) => v && setEdit({ ...edit, account: v as AccountType })}>
                  <SelectTrigger className="w-full" aria-label="Edit account"><SelectValue>{ACCOUNT_LABEL[edit.account]}</SelectValue></SelectTrigger>
                  <SelectContent>
                    {ACCOUNTS.map((a) => (<SelectItem key={a} value={a}>{ACCOUNT_LABEL[a]}</SelectItem>))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={busy}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
