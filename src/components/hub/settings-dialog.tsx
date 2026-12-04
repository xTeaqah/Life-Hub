"use client";

import { useState } from "react";
import { LogOut, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import type { CurrencyCode, UserSettings, WeightUnit } from "@/lib/types";

interface SettingsDialogProps {
  settings: UserSettings;
  onSave: (patch: Partial<UserSettings>) => Promise<void>;
  onSignOut?: () => Promise<void>;
  trigger?: React.ReactNode;
}

export function SettingsDialog({ settings, onSave, onSignOut, trigger }: SettingsDialogProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    displayName: settings.displayName,
    currency: settings.currency,
    weightUnit: settings.weightUnit,
    defaultHourlyRate: String(settings.defaultHourlyRate),
    taxRatePercent: String(settings.taxRatePercent),
    weeklyWorkHoursGoal: String(settings.weeklyWorkHoursGoal),
    monthlyIncomeGoal: String(settings.monthlyIncomeGoal),
    calorieGoal: String(settings.calorieGoal),
    proteinGoal: String(settings.proteinGoal),
    carbsGoal: String(settings.carbsGoal),
    fatGoal: String(settings.fatGoal),
    targetWeight: String(settings.targetWeight),
    gainPace: settings.gainPace,
    weeklyGymGoal: String(settings.weeklyGymGoal),
  });

  function handleOpenChange(next: boolean) {
    if (next) {
      setForm({
        displayName: settings.displayName,
        currency: settings.currency,
        weightUnit: settings.weightUnit,
        defaultHourlyRate: String(settings.defaultHourlyRate),
        taxRatePercent: String(settings.taxRatePercent),
        weeklyWorkHoursGoal: String(settings.weeklyWorkHoursGoal),
        monthlyIncomeGoal: String(settings.monthlyIncomeGoal),
        calorieGoal: String(settings.calorieGoal),
        proteinGoal: String(settings.proteinGoal),
        carbsGoal: String(settings.carbsGoal),
        fatGoal: String(settings.fatGoal),
        targetWeight: String(settings.targetWeight),
        gainPace: settings.gainPace,
        weeklyGymGoal: String(settings.weeklyGymGoal),
      });
    }
    setOpen(next);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        displayName: form.displayName.trim(),
        currency: form.currency,
        weightUnit: form.weightUnit,
        defaultHourlyRate: Number(form.defaultHourlyRate) || 0,
        taxRatePercent: Number(form.taxRatePercent) || 0,
        weeklyWorkHoursGoal: Number(form.weeklyWorkHoursGoal) || 35,
        monthlyIncomeGoal: Number(form.monthlyIncomeGoal) || 0,
        calorieGoal: Math.round(Number(form.calorieGoal) || 2500),
        proteinGoal: Math.round(Number(form.proteinGoal) || 180),
        carbsGoal: Math.round(Number(form.carbsGoal) || 280),
        fatGoal: Math.round(Number(form.fatGoal) || 75),
        targetWeight: Number(form.targetWeight) || 80,
        gainPace: form.gainPace,
        weeklyGymGoal: Math.round(Number(form.weeklyGymGoal) || 4),
      });
      setOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {trigger ? (
        <span onClick={() => handleOpenChange(true)} className="inline-flex">
          {trigger}
        </span>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => handleOpenChange(true)}
          className="w-full justify-start gap-2"
        >
          <Settings2 className="size-4" />
          Targets &amp; Units
        </Button>
      )}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Life Hub Targets &amp; Preferences</DialogTitle>
          <DialogDescription>
            Customize your currency, units, self-employed tax set-aside, and daily
            fitness &amp; nutrition targets.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5 pt-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="s-name">Name</Label>
              <Input
                id="s-name"
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                placeholder="Your name"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Currency</Label>
              <Select
                value={form.currency}
                onValueChange={(v) => {
                  if (v) setForm({ ...form, currency: v as CurrencyCode });
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GBP">GBP (£)</SelectItem>
                  <SelectItem value="USD">USD ($)</SelectItem>
                  <SelectItem value="EUR">EUR (€)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Weight Unit</Label>
              <Select
                value={form.weightUnit}
                onValueChange={(v) => {
                  if (v) setForm({ ...form, weightUnit: v as WeightUnit });
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="kg">Kilograms (kg)</SelectItem>
                  <SelectItem value="lbs">Pounds (lbs)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Work &amp; Finances
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="s-rate">Hourly Rate</Label>
                <Input
                  id="s-rate"
                  type="number"
                  step="0.5"
                  value={form.defaultHourlyRate}
                  onChange={(e) =>
                    setForm({ ...form, defaultHourlyRate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-tax">Tax Set-Aside %</Label>
                <Input
                  id="s-tax"
                  type="number"
                  step="1"
                  value={form.taxRatePercent}
                  onChange={(e) => setForm({ ...form, taxRatePercent: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-whours">Weekly Hours</Label>
                <Input
                  id="s-whours"
                  type="number"
                  step="1"
                  value={form.weeklyWorkHoursGoal}
                  onChange={(e) =>
                    setForm({ ...form, weeklyWorkHoursGoal: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-mincome">Monthly Goal</Label>
                <Input
                  id="s-mincome"
                  type="number"
                  step="100"
                  value={form.monthlyIncomeGoal}
                  onChange={(e) =>
                    setForm({ ...form, monthlyIncomeGoal: e.target.value })
                  }
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Gym &amp; Physical Health
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="s-cal">Daily Calories</Label>
                <Input
                  id="s-cal"
                  type="number"
                  value={form.calorieGoal}
                  onChange={(e) => setForm({ ...form, calorieGoal: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-pro">Protein (g)</Label>
                <Input
                  id="s-pro"
                  type="number"
                  value={form.proteinGoal}
                  onChange={(e) => setForm({ ...form, proteinGoal: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-carbs">Carbs (g)</Label>
                <Input
                  id="s-carbs"
                  type="number"
                  value={form.carbsGoal}
                  onChange={(e) => setForm({ ...form, carbsGoal: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-fat">Fat (g)</Label>
                <Input
                  id="s-fat"
                  type="number"
                  value={form.fatGoal}
                  onChange={(e) => setForm({ ...form, fatGoal: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-tweight">Ideal weight ({form.weightUnit})</Label>
                <Input
                  id="s-tweight"
                  type="number"
                  step="0.1"
                  value={form.targetWeight}
                  onChange={(e) => setForm({ ...form, targetWeight: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Weight pace</Label>
                <Select
                  value={form.gainPace}
                  onValueChange={(value) => {
                    if (value === "steady" || value === "faster") {
                      setForm({ ...form, gainPace: value });
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="steady">
                      {form.weightUnit === "lbs" ? "0.6 lb a week" : "0.25 kg a week"}
                    </SelectItem>
                    <SelectItem value="faster">
                      {form.weightUnit === "lbs" ? "1.1 lb a week" : "0.5 kg a week"}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-gym">Workouts / Week</Label>
                <Input
                  id="s-gym"
                  type="number"
                  value={form.weeklyGymGoal}
                  onChange={(e) => setForm({ ...form, weeklyGymGoal: e.target.value })}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            {onSignOut && (
              <Button
                type="button"
                variant="ghost"
                className="gap-2 sm:mr-auto"
                onClick={() => {
                  setOpen(false);
                  void onSignOut();
                }}
              >
                <LogOut className="size-4" />
                Sign out
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Targets"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      </Dialog>
    </>
  );
}
