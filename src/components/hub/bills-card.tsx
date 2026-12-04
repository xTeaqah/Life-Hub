"use client";

import { useState } from "react";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { PaidFromChoice, type PaidFrom } from "@/components/hub/paid-from-choice";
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
import { Switch } from "@/components/ui/switch";
import { formatCurrencyExact, formatShortDate } from "@/lib/format";
import type { CurrencyCode, RecurringBill } from "@/lib/types";

export interface BillPayload {
  id?: string;
  name: string;
  category: string;
  amount: number;
  dayOfMonth: number;
  paidFrom: PaidFrom;
}

interface BillsCardProps {
  bills: RecurringBill[];
  currency: CurrencyCode;
  bank: number;
  cash: number;
  categories: string[];
  busy: boolean;
  onSave: (payload: BillPayload) => Promise<void>;
  onToggle: (id: string, enabled: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

function ordinal(day: number): string {
  const rest = day % 100;
  if (rest >= 11 && rest <= 13) return `${day}th`;
  return `${day}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"}`;
}

interface Form {
  id?: string;
  name: string;
  amount: string;
  dayOfMonth: number;
  category: string;
  paidFrom: PaidFrom;
}

export function BillsCard({
  bills,
  currency,
  bank,
  cash,
  categories,
  busy,
  onSave,
  onToggle,
  onDelete,
}: BillsCardProps) {
  const [form, setForm] = useState<Form | null>(null);
  const categoryDefault = categories.includes("Utilities & Bills") ? "Utilities & Bills" : categories[0];

  const monthlyTotal = bills.filter((b) => b.enabled).reduce((sum, b) => sum + b.amount, 0);
  const amount = form ? Number(form.amount) : 0;
  const valid = form !== null && form.name.trim() !== "" && Number.isFinite(amount) && amount > 0;

  const open = (bill?: RecurringBill) =>
    setForm(
      bill
        ? {
            id: bill.id,
            name: bill.name,
            amount: String(bill.amount),
            dayOfMonth: bill.dayOfMonth,
            category: bill.category,
            paidFrom: bill.paidFrom,
          }
        : { name: "", amount: "", dayOfMonth: 1, category: categoryDefault, paidFrom: "bank" },
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !valid) return;
    await onSave({
      id: form.id,
      name: form.name.trim(),
      category: form.category,
      amount,
      dayOfMonth: form.dayOfMonth,
      paidFrom: form.paidFrom,
    });
    setForm(null);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="size-4 text-emerald-600 dark:text-emerald-400" />
            Monthly bills
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            {bills.length === 0
              ? "Set a bill once and it comes out of your bank or cash on its day each month."
              : `${formatCurrencyExact(monthlyTotal, currency)} going out each month.`}
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => open()}>
          <Plus className="size-4" />
          Add bill
        </Button>
      </CardHeader>
      {bills.length > 0 && (
        <CardContent>
          <ul className="divide-y rounded-lg border">
            {bills.map((bill) => (
              <li key={bill.id} className="flex items-center gap-3 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => open(bill)}
                  className={`min-w-0 flex-1 text-left ${bill.enabled ? "" : "opacity-50"}`}
                  aria-label={`Edit ${bill.name}`}
                >
                  <span className="block truncate text-sm font-medium">{bill.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {ordinal(bill.dayOfMonth)} of the month, from {bill.paidFrom === "bank" ? "bank" : "cash"}
                    {bill.enabled ? `. Next ${formatShortDate(bill.nextDate)}` : ". Paused"}
                  </span>
                </button>
                <span
                  className={`shrink-0 text-sm font-semibold tabular-nums ${bill.enabled ? "" : "opacity-50"}`}
                >
                  {formatCurrencyExact(bill.amount, currency)}
                </span>
                <Switch
                  checked={bill.enabled}
                  disabled={busy}
                  onCheckedChange={(checked) => void onToggle(bill.id, Boolean(checked))}
                  aria-label={`${bill.name} is on`}
                />
              </li>
            ))}
          </ul>
        </CardContent>
      )}

      <Dialog open={form !== null} onOpenChange={(next) => !next && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit bill" : "New monthly bill"}</DialogTitle>
            <DialogDescription>
              On this day each month the amount is taken out and shows in your ledger.
            </DialogDescription>
          </DialogHeader>
          {form && (
            <form onSubmit={submit} className="space-y-3 pt-1">
              <div className="space-y-1">
                <Label htmlFor="bill-name">Bill</Label>
                <Input
                  id="bill-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Rent"
                  maxLength={80}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bill-amount">Amount</Label>
                  <Input
                    id="bill-amount"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bill-day">Comes out on</Label>
                  <select
                    id="bill-day"
                    value={form.dayOfMonth}
                    onChange={(e) => setForm({ ...form, dayOfMonth: Number(e.target.value) })}
                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
                  >
                    {DAYS.map((day) => (
                      <option key={day} value={day}>
                        the {ordinal(day)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {form.dayOfMonth > 28 && (
                <p className="text-xs text-muted-foreground">
                  In shorter months it comes out on the last day of the month.
                </p>
              )}
              <div className="space-y-1">
                <Label htmlFor="bill-category">Category</Label>
                <select
                  id="bill-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
                >
                  {(categories.includes(form.category) ? categories : [form.category, ...categories]).map(
                    (category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <PaidFromChoice
                label="Comes out of"
                value={form.paidFrom}
                onChange={(paidFrom) => setForm({ ...form, paidFrom })}
                bank={bank}
                cash={cash}
                currency={currency}
              />
              <DialogFooter className="gap-2 sm:justify-between">
                {form.id ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="gap-1.5 text-destructive"
                    disabled={busy}
                    onClick={async () => {
                      if (!form.id) return;
                      await onDelete(form.id);
                      setForm(null);
                    }}
                  >
                    <Trash2 className="size-4" />
                    Delete
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setForm(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={!valid || busy}>
                    {form.id ? "Save" : "Add bill"}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
