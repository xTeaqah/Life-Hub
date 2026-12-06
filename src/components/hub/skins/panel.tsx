"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Crosshair,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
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
import type { SkinsState } from "@/lib/skins/store";
import { SKIN_IDEAS, type PricedSkin } from "@/lib/skins/types";
import {
  SkinsConcentrationCard,
  SkinsMixCard,
  SkinsMoversCard,
  SkinsStressCard,
  SkinsWarnings,
} from "./analysis";

function signedPct(value: number): string {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

const SOURCE_LABEL = { live: "Steam price", manual: "Your price", cost: "At cost" } as const;

export function SkinsPanel() {
  const [state, setState] = useState<SkinsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<PricedSkin | null>(null);
  const [steamId, setSteamId] = useState("");
  const [form, setForm] = useState({
    idea: "custom",
    marketHashName: "",
    quantity: "1",
    avgCost: "",
    manualPrice: "",
  });
  const [edit, setEdit] = useState({ quantity: "", avgCost: "", manualPrice: "" });
  const started = useRef(false);

  const call = useCallback(async (url: string, method: string, body?: unknown): Promise<SkinsState | null> => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        cache: "no-store",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as
        | (SkinsState & { error?: string; sync?: { added: number; total: number } })
        | null;
      if (data && "holdings" in data) {
        setState(data);
        if (data.profile?.steamId) setSteamId(data.profile.steamLabel || data.profile.steamId);
      }
      if (!res.ok || !data) {
        throw new Error(data?.error ?? `Request failed (${res.status})`);
      }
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
      const first = await call("/api/skins", "GET");
      if (first && first.holdings.length > 0) await call("/api/skins/refresh", "POST");
    })();
  }, [call]);

  function pickIdea(id: string) {
    const idea = SKIN_IDEAS.find((s) => s.marketHashName === id);
    if (!idea) {
      setForm({ ...form, idea: "custom" });
      return;
    }
    setForm({ ...form, idea: id, marketHashName: idea.marketHashName });
  }

  async function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    const quantity = Number(form.quantity);
    if (!form.marketHashName.trim() || !(quantity > 0)) return;
    const next = await call("/api/skins/holdings", "POST", {
      marketHashName: form.marketHashName.trim(),
      quantity,
      avgCost: Math.max(0, Number(form.avgCost) || 0),
      manualPrice: form.manualPrice === "" ? null : Math.max(0, Number(form.manualPrice) || 0),
    });
    if (next) {
      setForm({ idea: "custom", marketHashName: "", quantity: "1", avgCost: "", manualPrice: "" });
      setAddOpen(false);
      await call("/api/skins/refresh", "POST");
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const quantity = Number(edit.quantity);
    if (!(quantity > 0)) return;
    const next = await call(`/api/skins/holdings/${editing.id}`, "PATCH", {
      quantity,
      avgCost: Math.max(0, Number(edit.avgCost) || 0),
      manualPrice: edit.manualPrice === "" ? null : Math.max(0, Number(edit.manualPrice) || 0),
    });
    if (next) setEditing(null);
  }

  if (!state) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground" role="status">
        {error ?? "Loading your CS2 skins..."}
      </p>
    );
  }

  const money = (value: number) => formatCurrencyExact(value, state.currency);

  return (
    <div className="space-y-8" data-testid="skins-panel">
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
                <Crosshair className="size-5 text-emerald-600" />
                CS2 skins
              </p>
              <p className="text-sm text-muted-foreground">
                Inventory value, mix, concentration, and Steam Market marks in one place.
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              {state.holdings.length > 0 && (
                <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={() => void call("/api/skins/refresh", "POST")}>
                  <RefreshCw className="size-3.5" />
                  Prices
                </Button>
              )}
              <Button type="button" size="sm" className="gap-1.5" onClick={() => setAddOpen(true)}>
                <Plus className="size-4" />
                Add skin
              </Button>
            </div>
          </div>

          <form
            className="grid gap-2 sm:grid-cols-[1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              void call("/api/skins/sync", "POST", { steamId });
            }}
          >
            <div className="min-w-0 space-y-1">
              <Label htmlFor="steam-id">Steam inventory sync</Label>
              <Input
                id="steam-id"
                value={steamId}
                onChange={(e) => setSteamId(e.target.value)}
                placeholder="Trade URL, SteamID64, or profile link"
                aria-label="Steam trade URL or ID"
              />
              <p className="text-[11px] text-muted-foreground">
                Paste your Steam trade URL. Inventory must be Public. Synced skins start at £0 cost — edit each one with what you paid.
                {state.profile.lastSyncedAt
                  ? ` Last synced ${new Date(state.profile.lastSyncedAt).toLocaleString("en-GB")}.`
                  : ""}
              </p>
            </div>
            <Button type="submit" variant="outline" className="gap-1.5 self-end" disabled={busy || !steamId.trim()}>
              <Link2 className="size-4" />
              Sync
            </Button>
          </form>
        </CardContent>
      </Card>

      {state.holdings.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Add a skin manually or sync a public Steam inventory to unlock portfolio insights.
          </CardContent>
        </Card>
      ) : (
        <>
          <section className="space-y-3" aria-label="Portfolio snapshot">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Card>
                <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Value</CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold tabular-nums" data-testid="skins-value">
                    {money(state.summary.value)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {state.summary.livePriced}/{state.summary.items} live-priced
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Paid in</CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold tabular-nums">{money(state.summary.cost)}</p>
                  {state.summary.missingCost > 0 && (
                    <p className="text-xs text-amber-700 dark:text-amber-400">
                      {state.summary.missingCost} missing cost
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Gain / loss</CardHeader>
                <CardContent>
                  <p className={`text-2xl font-bold tabular-nums ${gainClass(state.summary.gain)}`}>
                    {money(state.summary.gain)}
                  </p>
                  {state.summary.gainPercent !== null && (
                    <p className={`text-xs ${gainClass(state.summary.gain)}`}>
                      {signedPct(state.summary.gainPercent)}
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Steam net</CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold tabular-nums">{money(state.summary.steamNet)}</p>
                  <p className="text-xs text-muted-foreground">
                    After ~15% fees (−{money(state.summary.steamFee)})
                  </p>
                </CardContent>
              </Card>
              <Card className="col-span-2 lg:col-span-1">
                <CardHeader className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">Items</CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold tabular-nums">{state.summary.quantity}</p>
                  <p className="text-xs text-muted-foreground">{state.summary.items} unique</p>
                </CardContent>
              </Card>
            </div>

            {state.lastPriceUpdate && (
              <p className="text-xs text-muted-foreground">
                Steam Market prices updated{" "}
                {new Date(state.lastPriceUpdate).toLocaleTimeString("en-GB", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                . Lowest listing estimates can move quickly.
              </p>
            )}
          </section>

          <SkinsWarnings state={state} />
          <SkinsMixCard state={state} />
          <SkinsConcentrationCard state={state} />
          <SkinsMoversCard state={state} />
          <SkinsStressCard state={state} />

          <section className="space-y-3" aria-label="Holdings">
            <SectionTitle icon={<Crosshair className="size-4" />} title="Holdings" />
            <Card>
              <CardContent className="divide-y p-0">
                {state.holdings
                  .slice()
                  .sort((a, b) => b.value - a.value)
                  .map((skin) => (
                    <div key={skin.id} className="flex items-center gap-3 px-4 py-3" data-testid="skin-row">
                      {skin.iconUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={skin.iconUrl} alt="" className="size-10 shrink-0 rounded object-contain" />
                      ) : (
                        <div className="flex size-10 shrink-0 items-center justify-center rounded bg-muted">
                          <Crosshair className="size-4 text-muted-foreground" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{skin.name}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                            {skin.category}
                          </Badge>
                          {skin.exterior && (
                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                              {skin.exterior}
                            </Badge>
                          )}
                          {skin.isStatTrak && (
                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                              StatTrak
                            </Badge>
                          )}
                          <span>×{skin.quantity}</span>
                          <span>
                            {money(skin.price)} · {SOURCE_LABEL[skin.priceSource]}
                          </span>
                          {skin.volume !== null && <span>Vol {skin.volume}</span>}
                          <span>{skin.weight.toFixed(0)}% of skins</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums">{money(skin.value)}</p>
                        {skin.gainPercent !== null ? (
                          <p className={`text-xs tabular-nums ${gainClass(skin.gain)}`}>
                            {signedPct(skin.gainPercent)}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">No cost set</p>
                        )}
                      </div>
                      <div className="flex shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground"
                          aria-label={`Edit ${skin.name}`}
                          onClick={() => {
                            setEditing(skin);
                            setEdit({
                              quantity: String(skin.quantity),
                              avgCost: String(skin.avgCost),
                              manualPrice: skin.manualPrice === null ? "" : String(skin.manualPrice),
                            });
                          }}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground"
                          disabled={busy}
                          aria-label={`Delete ${skin.name}`}
                          onClick={() => void call(`/api/skins/holdings/${skin.id}`, "DELETE")}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
              </CardContent>
            </Card>
          </section>
        </>
      )}

      <p className="text-xs text-muted-foreground">
        Skin values come from the Steam Community Market and are for personal tracking only. Steam
        net assumes the usual ~15% market fee. Figures are not offers to buy or sell.
      </p>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add a skin</DialogTitle>
            <DialogDescription>Use the exact Steam market name, including wear in brackets.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void submitAdd(e)} className="space-y-3">
            <div className="min-w-0 space-y-1">
              <Label>Start from a common skin</Label>
              <Select value={form.idea} onValueChange={(v) => v && pickIdea(v)}>
                <SelectTrigger className="w-full" aria-label="Common skins">
                  <SelectValue>
                    {form.idea === "custom"
                      ? "Something else"
                      : SKIN_IDEAS.find((s) => s.marketHashName === form.idea)?.name}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="custom">Something else</SelectItem>
                  {SKIN_IDEAS.map((skin) => (
                    <SelectItem key={skin.marketHashName} value={skin.marketHashName}>
                      {skin.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="skin-hash">Steam market name</Label>
              <Input
                id="skin-hash"
                value={form.marketHashName}
                onChange={(e) => setForm({ ...form, marketHashName: e.target.value, idea: "custom" })}
                placeholder="AK-47 | Redline (Field-Tested)"
                required
                aria-label="Steam market name"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="skin-qty">Quantity</Label>
                <Input
                  id="skin-qty"
                  type="number"
                  min="1"
                  step="1"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  aria-label="Skin quantity"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="skin-cost">Paid (£)</Label>
                <Input
                  id="skin-cost"
                  type="number"
                  min="0"
                  step="any"
                  value={form.avgCost}
                  onChange={(e) => setForm({ ...form, avgCost: e.target.value })}
                  aria-label="Skin cost"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="skin-manual">Your price (£)</Label>
                <Input
                  id="skin-manual"
                  type="number"
                  min="0"
                  step="any"
                  value={form.manualPrice}
                  onChange={(e) => setForm({ ...form, manualPrice: e.target.value })}
                  aria-label="Manual skin price"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={busy || !form.marketHashName.trim()}>
                Add skin
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing?.name}</DialogTitle>
            <DialogDescription>Update quantity, what you paid, or a fallback price.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void submitEdit(e)} className="grid grid-cols-3 gap-3">
            <div className="min-w-0 space-y-1">
              <Label>Quantity</Label>
              <Input
                type="number"
                min="1"
                step="1"
                value={edit.quantity}
                onChange={(e) => setEdit({ ...edit, quantity: e.target.value })}
                aria-label="Edit skin quantity"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label>Paid (£)</Label>
              <Input
                type="number"
                min="0"
                step="any"
                value={edit.avgCost}
                onChange={(e) => setEdit({ ...edit, avgCost: e.target.value })}
                aria-label="Edit skin cost"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label>Your price (£)</Label>
              <Input
                type="number"
                min="0"
                step="any"
                value={edit.manualPrice}
                onChange={(e) => setEdit({ ...edit, manualPrice: e.target.value })}
                aria-label="Edit manual skin price"
              />
            </div>
            <DialogFooter className="col-span-3">
              <Button type="submit" disabled={busy}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
