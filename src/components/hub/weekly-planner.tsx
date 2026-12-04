"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isValidTime, type ReminderSettings } from "@/lib/reminder-schedule";
import {
  buildWeekPlan,
  type CustomReminder,
  DAY_SHORT,
  WEEK_ORDER,
} from "@/lib/weekly-plan";

interface Draft {
  id: string | null;
  title: string;
  note: string;
  time: string;
  days: number[];
}

const PRESETS: { label: string; days: number[] }[] = [
  { label: "Every day", days: [0, 1, 2, 3, 4, 5, 6] },
  { label: "Weekdays", days: [1, 2, 3, 4, 5] },
  { label: "Weekend", days: [0, 6] },
];

function sameDays(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((day) => b.includes(day));
}

export function WeeklyPlanner({ settings }: { settings: ReminderSettings }) {
  const [reminders, setReminders] = useState<CustomReminder[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/notifications/reminders", { cache: "no-store" });
        if (!response.ok) throw new Error("Could not load your weekly reminders.");
        const data = (await response.json()) as { reminders: CustomReminder[] };
        if (!cancelled) setReminders(data.reminders);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load your weekly reminders.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const plan = useMemo(() => buildWeekPlan(settings, reminders ?? []), [settings, reminders]);

  const send = useCallback(async (url: string, method: string, body?: unknown) => {
    setError(null);
    setSaving(true);
    try {
      const response = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!response.ok) throw new Error("Could not save that reminder.");
      const data = (await response.json()) as { reminders: CustomReminder[] };
      setReminders(data.reminders);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that reminder.");
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const startNew = (day?: number) =>
    setDraft({
      id: null,
      title: "",
      note: "",
      time: "09:00",
      days: day === undefined ? [1, 2, 3, 4, 5] : [day],
    });

  const startEdit = (reminder: CustomReminder) =>
    setDraft({
      id: reminder.id,
      title: reminder.title,
      note: reminder.note,
      time: reminder.time,
      days: reminder.days,
    });

  const canSave = draft !== null && draft.title.trim() !== "" && draft.days.length > 0;

  const save = async () => {
    if (!draft || !canSave) return;
    const body = {
      title: draft.title.trim(),
      note: draft.note.trim(),
      time: draft.time,
      days: draft.days,
    };
    const ok = draft.id
      ? await send(`/api/notifications/reminders/${draft.id}`, "PATCH", body)
      : await send("/api/notifications/reminders", "POST", body);
    if (ok) setDraft(null);
  };

  const remove = async () => {
    if (!draft?.id) return;
    if (await send(`/api/notifications/reminders/${draft.id}`, "DELETE")) setDraft(null);
  };

  const toggleDay = (day: number) =>
    setDraft((current) =>
      current
        ? {
            ...current,
            days: current.days.includes(day)
              ? current.days.filter((d) => d !== day)
              : [...current.days, day],
          }
        : current,
    );

  return (
    <div className="space-y-3 border-t pt-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Your week</p>
          <p className="text-xs text-muted-foreground">
            Add your own reminders on the days you pick. Quiet hours do not hold these back.
          </p>
        </div>
        <Button type="button" size="sm" className="gap-1.5" onClick={() => startNew()}>
          <Plus className="size-4" />
          Add
        </Button>
      </div>

      {draft && (
        <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
          <Input
            aria-label="Reminder title"
            placeholder="What should I remind you about?"
            maxLength={80}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            autoFocus
          />
          <Input
            aria-label="Reminder note"
            placeholder="Extra detail (optional)"
            maxLength={200}
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">At</span>
            <Input
              type="time"
              aria-label="Reminder time"
              value={draft.time}
              onChange={(e) => {
                if (isValidTime(e.target.value)) setDraft({ ...draft, time: e.target.value });
              }}
              className="h-8 w-[8.25rem]"
            />
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
              {WEEK_ORDER.map((day) => {
                const on = draft.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(day)}
                    className={`h-8 min-w-11 rounded-lg border px-2 text-xs font-medium transition-colors ${
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {DAY_SHORT[day]}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDraft({ ...draft, days: preset.days })}
                  className={`rounded-full px-2.5 py-1 text-xs ${
                    sameDays(draft.days, preset.days)
                      ? "bg-primary/10 font-medium text-primary"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            {draft.id ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 text-destructive"
                disabled={saving}
                onClick={() => void remove()}
              >
                <Trash2 className="size-4" />
                Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="button" size="sm" disabled={!canSave || saving} onClick={() => void save()}>
                {draft.id ? "Save" : "Add reminder"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <ul className="divide-y rounded-lg border">
        {plan.map((day) => (
          <li key={day.day} className="flex gap-3 px-3 py-2">
            <div className="flex w-10 shrink-0 flex-col items-start gap-1">
              <p className="pt-0.5 text-sm font-medium">{DAY_SHORT[day.day]}</p>
              <button
                type="button"
                aria-label={`Add a reminder on ${day.label}`}
                onClick={() => startNew(day.day)}
                className="rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
            <ul className="min-w-0 flex-1 space-y-1">
              {day.entries.length === 0 && (
                <li className="pt-0.5 text-xs text-muted-foreground">Nothing planned</li>
              )}
              {day.entries.map((entry) => (
                <li key={entry.key}>
                  {entry.reminder ? (
                    <button
                      type="button"
                      onClick={() => entry.reminder && startEdit(entry.reminder)}
                      className="flex w-full items-baseline gap-2 rounded-md px-1.5 py-0.5 text-left text-sm hover:bg-muted"
                    >
                      <span className="w-11 shrink-0 tabular-nums text-muted-foreground">
                        {entry.time}
                      </span>
                      <span className="min-w-0 truncate">{entry.title}</span>
                    </button>
                  ) : (
                    <p className="flex items-baseline gap-2 px-1.5 py-0.5 text-sm text-muted-foreground">
                      <span className="w-11 shrink-0 tabular-nums">{entry.time}</span>
                      <span className="min-w-0 truncate">{entry.title}</span>
                      <span className="ml-auto text-[10px] uppercase tracking-wide">auto</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      {reminders === null && !error && (
        <p className="text-xs text-muted-foreground">Loading your week…</p>
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
