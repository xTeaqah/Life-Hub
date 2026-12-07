"use client";

import { useState } from "react";
import { Play, Settings, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { formatCurrency, formatCurrencyExact, formatElapsedTimer } from "@/lib/format";
import type { UserSettings, WorkSession } from "@/lib/types";
import { LONG_SHIFT_BONUS_GBP, computeSessionEarnings } from "@/lib/work-pay";

interface TimeClockProps {
  settings: UserSettings;
  active: WorkSession | null;
  elapsedSeconds: number;
  busy: boolean;
  onClockIn: (payload: { client: string; project: string; hourlyRate: number }) => Promise<void>;
  onClockOut: (sessionId: string) => Promise<void>;
  onSaveSettings: (patch: Partial<UserSettings>) => Promise<void>;
}

export function TimeClock({
  settings,
  active,
  elapsedSeconds,
  busy,
  onClockIn,
  onClockOut,
  onSaveSettings,
}: TimeClockProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const livePay = active
    ? computeSessionEarnings(Math.floor(elapsedSeconds / 60), active.hourlyRate)
    : null;
  const liveEarned = livePay?.earnings ?? 0;

  return (
    <Card className={active ? "border-indigo-500/40 bg-indigo-500/[0.04] shadow-sm" : "shadow-xs"}>
      <CardContent className="relative p-4 sm:p-5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setSettingsOpen(true)}
          className="absolute top-2 right-2 size-8 text-muted-foreground"
          aria-label="Work settings"
        >
          <Settings className="size-4" />
        </Button>

        <div className="flex flex-col items-center gap-4 pt-1 sm:flex-row sm:justify-between sm:gap-6 sm:pt-0 sm:pr-10">
          <div className="text-center sm:text-left">
            {active ? (
              <>
                <p className="font-mono text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
                  {formatElapsedTimer(elapsedSeconds)}
                </p>
                <p className="mt-1 text-sm font-medium text-emerald-600 tabular-nums dark:text-emerald-400">
                  +{formatCurrencyExact(liveEarned, settings.currency)} at{" "}
                  {formatCurrency(active.hourlyRate, settings.currency)}/hr
                  {livePay?.longShift ? ` incl. £${LONG_SHIFT_BONUS_GBP} bonus` : ""}
                </p>
              </>
            ) : (
              <>
                <p className="text-lg font-semibold">Clocked out</p>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {formatCurrency(settings.defaultHourlyRate, settings.currency)}/hr
                </p>
              </>
            )}
          </div>

          {active ? (
            <Button
              size="lg"
              disabled={busy}
              onClick={() => void onClockOut(active.id)}
              className="h-12 w-full gap-2 bg-red-600 text-base text-white hover:bg-red-700 sm:w-56"
            >
              <Square className="size-4 fill-current" />
              Clock Out
            </Button>
          ) : (
            <Button
              size="lg"
              disabled={busy}
              onClick={() =>
                void onClockIn({
                  client: "Work",
                  project: "",
                  hourlyRate: settings.defaultHourlyRate,
                })
              }
              className="h-12 w-full gap-2 bg-indigo-600 text-base text-white hover:bg-indigo-700 sm:w-56"
            >
              <Play className="size-4 fill-current" />
              Clock In
            </Button>
          )}
        </div>
      </CardContent>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="sm:max-w-sm">
          {settingsOpen && (
            <WorkSettingsForm
              settings={settings}
              onSave={async (patch) => {
                await onSaveSettings(patch);
                setSettingsOpen(false);
              }}
              onCancel={() => setSettingsOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function WorkSettingsForm({
  settings,
  onSave,
  onCancel,
}: {
  settings: UserSettings;
  onSave: (patch: Partial<UserSettings>) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({
    hourlyRate: String(settings.defaultHourlyRate),
    taxRatePercent: String(settings.taxRatePercent),
    weeklyHours: String(settings.weeklyWorkHoursGoal),
    monthlyIncome: String(settings.monthlyIncomeGoal),
  });
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        defaultHourlyRate: clamp(Number(form.hourlyRate) || 0, 0, 10000),
        taxRatePercent: clamp(Number(form.taxRatePercent) || 0, 0, 60),
        weeklyWorkHoursGoal: clamp(Number(form.weeklyHours) || 35, 1, 120),
        monthlyIncomeGoal: clamp(Number(form.monthlyIncome) || 0, 0, 1000000),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Work settings</DialogTitle>
        <DialogDescription>
          Your hourly wage applies the next time you clock in. A shift already running keeps its rate.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-3 pt-1">
        <div className="space-y-1">
          <Label htmlFor="ws-rate">Hourly wage</Label>
          <Input
            id="ws-rate"
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            value={form.hourlyRate}
            onChange={(e) => setForm({ ...form, hourlyRate: e.target.value })}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ws-tax">Tax set-aside (%)</Label>
          <Input
            id="ws-tax"
            type="number"
            inputMode="decimal"
            step="1"
            min="0"
            max="60"
            value={form.taxRatePercent}
            onChange={(e) => setForm({ ...form, taxRatePercent: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="ws-hours">Weekly hours goal</Label>
            <Input
              id="ws-hours"
              type="number"
              inputMode="decimal"
              min="1"
              value={form.weeklyHours}
              onChange={(e) => setForm({ ...form, weeklyHours: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ws-income">Monthly income goal</Label>
            <Input
              id="ws-income"
              type="number"
              inputMode="decimal"
              min="0"
              value={form.monthlyIncome}
              onChange={(e) => setForm({ ...form, monthlyIncome: e.target.value })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            Save
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
