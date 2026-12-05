"use client";

import { useMemo, useState } from "react";
import { BadgeCheck, FileText, Undo2, Wallet } from "lucide-react";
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
import { InvoiceDialog } from "@/components/hub/invoice-dialog";
import { formatCurrencyExact, formatDuration, formatShortDate } from "@/lib/format";
import { computeOwed, findLastPayment } from "@/lib/payments";
import { PaidFromChoice, type PaidFrom } from "@/components/hub/paid-from-choice";
import type { CurrencyCode, FinanceTransaction, WorkSession } from "@/lib/types";

const VISIBLE_DAYS = 7;

interface OwedCardProps {
  sessions: WorkSession[];
  transactions: FinanceTransaction[];
  currency: CurrencyCode;
  today: string;
  hasActiveShift: boolean;
  busy: boolean;
  bankBalance: number;
  cashBalance: number;
  onMarkPaid: (payment: {
    sessionIds: string[];
    expenseIds: string[];
    incomeIds: string[];
    account: PaidFrom;
  }) => Promise<void>;
  onUndoPayment: () => Promise<void>;
}

export function OwedCard({
  sessions,
  transactions,
  currency,
  today,
  hasActiveShift,
  busy,
  bankBalance,
  cashBalance,
  onMarkPaid,
  onUndoPayment,
}: OwedCardProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [account, setAccount] = useState<PaidFrom>("bank");

  const owed = useMemo(() => computeOwed(sessions, transactions), [sessions, transactions]);
  const lastPayment = useMemo(() => findLastPayment(sessions, transactions), [sessions, transactions]);
  const visibleDays = showAll ? owed.days : owed.days.slice(0, VISIBLE_DAYS);

  async function handleConfirm() {
    await onMarkPaid({
      sessionIds: owed.sessionIds,
      expenseIds: owed.expenseIds,
      incomeIds: owed.incomeIds,
      account,
    });
    setConfirmOpen(false);
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <span className="flex size-7 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Wallet className="size-4" />
          </span>
          Total Amount Owed
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p
              className="text-3xl font-bold tracking-tight tabular-nums"
              data-testid="owed-total"
            >
              {formatCurrencyExact(owed.total, currency)}
            </p>
            <p className="text-xs text-muted-foreground">
              {owed.total <= 0
                ? "You're all paid up"
                : [
                    owed.shifts > 0
                      ? `${formatCurrencyExact(owed.earnings, currency)} earnings (${owed.shifts} shift${owed.shifts === 1 ? "" : "s"}, ${formatDuration(owed.minutes)})`
                      : null,
                    owed.expenseCount > 0
                      ? `${formatCurrencyExact(owed.expenses, currency)} expenses to claim back (${owed.expenseCount})`
                      : null,
                    owed.extraCount > 0
                      ? `${formatCurrencyExact(owed.extraPay, currency)} extra pay (${owed.extraCount})`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" + ")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="lg"
              variant="outline"
              disabled={busy || owed.total <= 0}
              onClick={() => setInvoiceOpen(true)}
              className="gap-2"
            >
              <FileText className="size-4" />
              Send invoice
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={busy || owed.total <= 0}
              onClick={() => setConfirmOpen(true)}
              className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <BadgeCheck className="size-4" />
              Paid
            </Button>
          </div>
        </div>

        {owed.days.length > 0 && (
          <div className="divide-y rounded-lg border">
            {visibleDays.map((day) => (
              <div key={day.date} className="flex items-center justify-between gap-3 px-3 py-2">
                <div>
                  <p className="text-sm font-medium">
                    {day.date === today ? "Today" : formatShortDate(day.date)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      day.shifts > 0 ? formatDuration(day.minutes) : null,
                      day.shifts > 1 ? `${day.shifts} shifts` : null,
                      day.expenses > 0
                        ? `${formatCurrencyExact(day.expenses, currency)} expenses`
                        : null,
                      day.extraPay > 0
                        ? `${formatCurrencyExact(day.extraPay, currency)} extra pay`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                </div>
                <p className="text-sm font-semibold tabular-nums">
                  {formatCurrencyExact(day.amount, currency)}
                </p>
              </div>
            ))}
            {owed.days.length > VISIBLE_DAYS && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="w-full px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
              >
                {showAll ? "Show fewer days" : `Show all ${owed.days.length} days`}
              </button>
            )}
          </div>
        )}

        {hasActiveShift && (
          <p className="text-xs text-muted-foreground">
            Your current shift is added here once you clock out.
          </p>
        )}

        {lastPayment && (
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>
              Last paid {formatCurrencyExact(lastPayment.amount, currency)} on{" "}
              {formatShortDate(lastPayment.paidAt.slice(0, 10))}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void onUndoPayment()}
              className="h-7 gap-1 px-2 text-xs"
            >
              <Undo2 className="size-3.5" />
              Undo
            </Button>
          </div>
        )}
      </CardContent>

      <InvoiceDialog open={invoiceOpen} onOpenChange={setInvoiceOpen} busy={busy} />

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Mark as paid?</DialogTitle>
            <DialogDescription>
              This clears {formatCurrencyExact(owed.total, currency)} from what you are owed and
              adds it to the {account === "bank" ? "bank" : "cash"} amount.
              {owed.expenses > 0
                ? ` Work expenses in it (${formatCurrencyExact(owed.expenses, currency)}) count as paid back, so they come off your spending in Finances.`
                : ""}
              {owed.extraPay > 0
                ? ` Extra pay (${formatCurrencyExact(owed.extraPay, currency)}) stays in Finances as income you've received.`
                : " Nothing new is added as income."}
            </DialogDescription>
          </DialogHeader>
          <PaidFromChoice
            label="Paid into"
            value={account}
            onChange={setAccount}
            bank={bankBalance}
            cash={cashBalance}
            currency={currency}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirm()}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Yes, I&apos;ve been paid
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
