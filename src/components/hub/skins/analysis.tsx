"use client";

import {
  AlertTriangle,
  Layers3,
  PieChart as PieChartIcon,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrencyExact } from "@/lib/format";
import type { SkinsState } from "@/lib/skins/store";
import type { CurrencyCode } from "@/lib/types";
import { gainClass, SectionTitle, TargetBar } from "@/components/hub/invest/shared";

const CATEGORY_COLORS: Record<string, string> = {
  Knives: "#10b981",
  Gloves: "#14b8a6",
  Rifles: "#0ea5e9",
  Pistols: "#f59e0b",
  SMGs: "#84cc16",
  Heavy: "#f97316",
  Cases: "#64748b",
  Stickers: "#ec4899",
  Other: "#94a3b8",
};

const EXTERIOR_COLORS: Record<string, string> = {
  "Factory New": "#34d399",
  "Minimal Wear": "#6ee7b7",
  "Field-Tested": "#38bdf8",
  "Well-Worn": "#fbbf24",
  "Battle-Scarred": "#fb7185",
  "No wear": "#94a3b8",
};

const levelStyle = {
  high: "border-red-500/40 bg-red-500/5 text-red-700 dark:text-red-400",
  warn: "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-400",
  info: "border-border text-muted-foreground",
} as const;

function money(value: number, currency: CurrencyCode) {
  return formatCurrencyExact(value, currency);
}

function signedPct(value: number) {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function tooltipStyle() {
  return {
    borderRadius: "0.75rem",
    border: "1px solid var(--border)",
    backgroundColor: "var(--card)",
  };
}

export function SkinsWarnings({ state }: { state: SkinsState }) {
  if (state.analytics.warnings.length === 0) return null;
  return (
    <section className="space-y-2" aria-label="Skins insights">
      {state.analytics.warnings.map((warning) => (
        <div
          key={warning.title}
          className={`flex gap-2 rounded-lg border p-3 text-sm ${levelStyle[warning.level]}`}
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">{warning.title}</p>
            <p className="text-xs opacity-90">{warning.detail}</p>
          </div>
        </div>
      ))}
    </section>
  );
}

export function SkinsMixCard({ state }: { state: SkinsState }) {
  const currency = state.currency;
  const categoryData = state.analytics.byCategory.map((slice) => ({
    name: slice.key,
    value: Number(slice.value.toFixed(2)),
    weight: Number(slice.weight.toFixed(1)),
    items: slice.items,
    fill: CATEGORY_COLORS[slice.key] ?? CATEGORY_COLORS.Other,
  }));

  return (
    <section className="space-y-3" aria-label="Inventory mix">
      <SectionTitle icon={<PieChartIcon className="size-4" />} title="Inventory mix" />
      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-3 pt-4">
            <p className="text-sm text-muted-foreground">Value by category</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData} layout="vertical" margin={{ left: 8, right: 12, top: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => money(Number(v), currency)}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={72}
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    formatter={(value) => money(Number(value ?? 0), currency)}
                    labelFormatter={(label) => String(label)}
                    contentStyle={tooltipStyle()}
                  />
                  <Bar dataKey="value" name="Value" radius={[0, 4, 4, 0]}>
                    {categoryData.map((row) => (
                      <Cell key={row.name} fill={row.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 pt-4">
            <p className="text-sm text-muted-foreground">Wear mix</p>
            <div className="space-y-3">
              {state.analytics.byExterior.map((slice) => (
                <TargetBar
                  key={slice.key}
                  label={`${slice.key} · ${money(slice.value, currency)}`}
                  value={slice.weight}
                  color={EXTERIOR_COLORS[slice.key] ?? EXTERIOR_COLORS["No wear"]}
                />
              ))}
            </div>
            {state.analytics.byWeapon.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-sm text-muted-foreground">Top weapons / types</p>
                <div className="flex flex-wrap gap-1.5">
                  {state.analytics.byWeapon.slice(0, 6).map((slice) => (
                    <Badge key={slice.key} variant="secondary" className="gap-1.5 font-normal">
                      <span>{slice.key}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {slice.weight.toFixed(0)}%
                      </span>
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

export function SkinsConcentrationCard({ state }: { state: SkinsState }) {
  const currency = state.currency;
  return (
    <section className="space-y-3" aria-label="Concentration">
      <SectionTitle icon={<Layers3 className="size-4" />} title="Concentration" />
      <Card>
        <CardContent className="space-y-4 pt-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Top 3 share</p>
              <p className="text-2xl font-bold tabular-nums">
                {state.analytics.concentration.toFixed(0)}%
              </p>
            </div>
            <p className="max-w-sm text-xs text-muted-foreground">
              How much of your inventory value sits in the three largest skins.
            </p>
          </div>
          <div className="space-y-3">
            {state.top.map((skin, index) => (
              <div key={skin.id} className="flex items-center gap-3">
                <span className="w-4 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                {skin.iconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={skin.iconUrl} alt="" className="size-8 rounded object-contain" />
                ) : (
                  <div className="size-8 rounded bg-muted" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-sm font-medium">{skin.name}</p>
                  <div className="h-2 rounded-full bg-muted">
                    <div
                      className="h-full rounded-full transition-[width] duration-500 ease-out"
                      style={{
                        width: `${Math.min(100, Math.max(0, skin.weight))}%`,
                        backgroundColor: CATEGORY_COLORS[skin.category] ?? CATEGORY_COLORS.Other,
                      }}
                    />
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tabular-nums">{money(skin.value, currency)}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {skin.weight.toFixed(0)}%
                  </p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

export function SkinsMoversCard({ state }: { state: SkinsState }) {
  const currency = state.currency;
  const { winners, losers } = state.analytics;
  if (winners.length === 0 && losers.length === 0) {
    return (
      <section className="space-y-3" aria-label="Movers">
        <SectionTitle icon={<TrendingUp className="size-4" />} title="Movers" />
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            Add what you paid on each skin to unlock winners and losers.
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section className="space-y-3" aria-label="Movers">
      <SectionTitle icon={<TrendingUp className="size-4" />} title="Movers" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="space-y-3 pt-4">
            <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="size-3.5" />
              Best performers
            </p>
            {winners.length === 0 ? (
              <p className="text-sm text-muted-foreground">No gains yet against cost.</p>
            ) : (
              winners.map((skin) => (
                <div key={skin.id} className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-sm">{skin.name}</p>
                  <div className="shrink-0 text-right">
                    <p className={`text-sm font-semibold tabular-nums ${gainClass(skin.gain)}`}>
                      {signedPct(skin.gainPercent ?? 0)}
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {money(skin.gain, currency)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-3 pt-4">
            <p className="flex items-center gap-1.5 text-sm font-medium text-red-600 dark:text-red-400">
              <TrendingDown className="size-3.5" />
              Softest spots
            </p>
            {losers.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing underwater against cost.</p>
            ) : (
              losers.map((skin) => (
                <div key={skin.id} className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-sm">{skin.name}</p>
                  <div className="shrink-0 text-right">
                    <p className={`text-sm font-semibold tabular-nums ${gainClass(skin.gain)}`}>
                      {signedPct(skin.gainPercent ?? 0)}
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {money(skin.gain, currency)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

export function SkinsStressCard({ state }: { state: SkinsState }) {
  const currency = state.currency;
  return (
    <section className="space-y-3" aria-label="What if prices drop">
      <SectionTitle icon={<ShieldAlert className="size-4" />} title="What if prices drop" />
      <Card>
        <CardContent className="space-y-3 pt-4">
          <p className="text-sm text-muted-foreground">
            Rough inventory marks after a broad Steam Market dip, plus cash after ~15% Steam fees.
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {state.analytics.stress.map((row) => (
              <div key={row.label} className="rounded-lg border p-3">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">{row.label}</p>
                <p className="mt-1 text-lg font-bold tabular-nums">{money(row.value, currency)}</p>
                <p className="text-xs text-muted-foreground">
                  Net ~{money(row.steamNet, currency)}
                </p>
                <p className={`text-xs tabular-nums ${gainClass(row.vsCost)}`}>
                  {row.vsCost >= 0 ? "+" : ""}
                  {money(row.vsCost, currency)} vs cost
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
