"use client";

import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Label } from "@/components/ui/label";
import { formatCurrency, formatCurrencyExact } from "@/lib/format";

export const gbp = (value: number) => formatCurrency(value, "GBP");
export const gbpExact = (value: number) => formatCurrencyExact(value, "GBP");

export function pct(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`;
}

export function signedPct(value: number, digits = 1): string {
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

export function gainClass(value: number): string {
  if (value > 0) return "text-emerald-600 dark:text-emerald-400";
  if (value < 0) return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Disclaimer() {
  return (
    <p className="flex gap-2 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
      <Info className="mt-0.5 size-3.5 shrink-0" />
      <span>
        This is education and planning, not regulated financial advice. Figures use rounded, long-run
        assumptions after inflation and are not forecasts. Investments can fall as well as rise, and you
        can get back less than you put in. Fund names and fees are examples, so check each provider&apos;s
        factsheet and current UK tax rules before you invest.
      </span>
    </p>
  );
}

export function SectionTitle({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-base font-semibold">
        {icon}
        {title}
      </h3>
      {children}
    </div>
  );
}

/** A bar for the share you hold, with a tick showing where the target is. */
export function TargetBar({
  label,
  value,
  target,
  color,
}: {
  label: string;
  value: number;
  target?: number;
  color: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {pct(value)}
          {target !== undefined && ` of ${pct(target)} target`}
        </span>
      </div>
      <div className="relative h-2.5 rounded-full bg-muted">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.min(100, Math.max(0, value))}%`, backgroundColor: color }}
        />
        {target !== undefined && (
          <div
            className="absolute top-[-3px] h-[16px] w-0.5 rounded bg-foreground"
            style={{ left: `calc(${Math.min(100, target)}% - 1px)` }}
            aria-hidden
          />
        )}
      </div>
    </div>
  );
}

export const CLASS_COLOR: Record<string, string> = {
  equity: "#10b981",
  bonds: "#6366f1",
  cash: "#f59e0b",
  property: "#ec4899",
  other: "#94a3b8",
};
