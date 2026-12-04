"use client";

import { formatCurrencyExact } from "@/lib/format";
import type { CurrencyCode } from "@/lib/types";

export type PaidFrom = "bank" | "cash";

export function PaidFromChoice({
  label = "Paid from",
  value,
  onChange,
  bank,
  cash,
  currency,
}: {
  label?: string;
  value: PaidFrom;
  onChange: (value: PaidFrom) => void;
  bank: number;
  cash: number;
  currency: CurrencyCode;
}) {
  const options = [
    { id: "bank" as const, label: "Bank", amount: bank },
    { id: "cash" as const, label: "Cash", amount: cash },
  ];

  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{label}</p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={label}>
        {options.map((option) => {
          const selected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.id)}
              className={`rounded-lg border px-3 py-2 text-left ${
                selected
                  ? "border-emerald-600 bg-emerald-500/10"
                  : "hover:bg-muted/60"
              }`}
            >
              <span className="block text-sm font-medium">{option.label}</span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {formatCurrencyExact(option.amount, currency)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
