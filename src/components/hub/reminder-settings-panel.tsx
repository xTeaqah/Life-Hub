"use client";

import { useCallback, useEffect, useState } from "react";
import { BellOff, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { isValidTime, type ReminderSettings } from "@/lib/reminder-schedule";
import type { SentReminder } from "@/lib/reminder-settings";
import { WeeklyPlanner } from "@/components/hub/weekly-planner";

interface State {
  settings: ReminderSettings;
  recent: SentReminder[];
  snoozed: boolean;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const KIND_LABEL: Record<string, string> = {
  tasks: "Tasks",
  tablets: "Tablets",
  shift: "Clock out",
  owed: "Money owed",
  insights: "Highlight",
  streak: "Streak",
  custom: "Your reminder",
};

function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      type="time"
      aria-label={label}
      value={value}
      onChange={(e) => {
        if (isValidTime(e.target.value)) onChange(e.target.value);
      }}
      className="h-8 w-[8.25rem]"
    />
  );
}

function Row({
  title,
  hint,
  enabled,
  onToggle,
  children,
}: {
  title: string;
  hint: string;
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={(checked) => onToggle(Boolean(checked))}
          aria-label={title}
        />
      </div>
      {enabled && children ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">{children}</div>
      ) : null}
    </div>
  );
}

function sentLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function ReminderSettingsPanel() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(async (patch: Record<string, unknown>) => {
    setError(null);
    try {
      const response = await fetch("/api/notifications/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!response.ok) throw new Error("Could not save that change.");
      setState((await response.json()) as State);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that change.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/notifications/settings", { cache: "no-store" });
        if (!response.ok) throw new Error("Could not load your reminder settings.");
        const loaded = (await response.json()) as State;
        if (cancelled) return;
        setState(loaded);
        const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (deviceZone && deviceZone !== loaded.settings.timeZone) {
          void save({ timeZone: deviceZone });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load your reminder settings.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [save]);

  if (!state) {
    return error ? (
      <p className="text-destructive" role="alert">
        {error}
      </p>
    ) : null;
  }

  const { settings, recent, snoozed } = state;

  return (
    <div className="space-y-3 border-t pt-3">
      <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
        <p className="text-sm">
          {snoozed
            ? `Paused until ${sentLabel(settings.snoozedUntil as string, settings.timeZone)}`
            : "Reminders are active"}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={() => void save({ snooze: snoozed ? "off" : "day" })}
        >
          {snoozed ? <BellRing className="size-4" /> : <BellOff className="size-4" />}
          {snoozed ? "Resume" : "Pause for a day"}
        </Button>
      </div>

      <Row
        title="Tasks due"
        hint="Tasks due today or overdue."
        enabled={settings.tasksEnabled}
        onToggle={(tasksEnabled) => void save({ tasksEnabled })}
      >
        <span className="text-muted-foreground">At</span>
        <TimeField
          label="Tasks reminder time"
          value={settings.tasksTime}
          onChange={(tasksTime) => void save({ tasksTime })}
        />
      </Row>

      <Row
        title="Tablets"
        hint="Only if you have not ticked them off by then."
        enabled={settings.tabletsEnabled}
        onToggle={(tabletsEnabled) => void save({ tabletsEnabled })}
      >
        <TimeField
          label="Morning tablets time"
          value={settings.tabletsMorningTime}
          onChange={(tabletsMorningTime) => void save({ tabletsMorningTime })}
        />
        <span className="text-muted-foreground">and</span>
        <TimeField
          label="Evening tablets time"
          value={settings.tabletsEveningTime}
          onChange={(tabletsEveningTime) => void save({ tabletsEveningTime })}
        />
      </Row>

      <Row
        title="Forgot to clock out"
        hint="One nudge, then one more two hours later."
        enabled={settings.shiftEnabled}
        onToggle={(shiftEnabled) => void save({ shiftEnabled })}
      >
        <span className="text-muted-foreground">After</span>
        <select
          aria-label="Hours before the clock out reminder"
          value={settings.shiftAfterHours}
          onChange={(e) => void save({ shiftAfterHours: Number(e.target.value) })}
          className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
        >
          {[4, 6, 8, 10, 12, 14].map((hours) => (
            <option key={hours} value={hours}>
              {hours} hours
            </option>
          ))}
        </select>
      </Row>

      <Row
        title="Money owed"
        hint="A weekly note of what you are due to be paid."
        enabled={settings.owedEnabled}
        onToggle={(owedEnabled) => void save({ owedEnabled })}
      >
        <select
          aria-label="Day for the money owed reminder"
          value={settings.owedWeekday}
          onChange={(e) => void save({ owedWeekday: Number(e.target.value) })}
          className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
        >
          {WEEKDAYS.map((day, index) => (
            <option key={day} value={index}>
              {day}
            </option>
          ))}
        </select>
        <span className="text-muted-foreground">at</span>
        <TimeField
          label="Money owed reminder time"
          value={settings.owedTime}
          onChange={(owedTime) => void save({ owedTime })}
        />
      </Row>

      <Row
        title="Weekly highlight"
        hint="One good-news insight from your money, work, tasks or gym."
        enabled={settings.insightsEnabled}
        onToggle={(insightsEnabled) => void save({ insightsEnabled })}
      >
        <select
          aria-label="Day for the weekly highlight"
          value={settings.insightsWeekday}
          onChange={(e) => void save({ insightsWeekday: Number(e.target.value) })}
          className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
        >
          {WEEKDAYS.map((day, index) => (
            <option key={day} value={index}>
              {day}
            </option>
          ))}
        </select>
        <span className="text-muted-foreground">at</span>
        <TimeField
          label="Weekly highlight time"
          value={settings.insightsTime}
          onChange={(insightsTime) => void save({ insightsTime })}
        />
      </Row>

      <Row
        title="Streak nudge"
        hint="Only when a streak of 2 days or more is about to end."
        enabled={settings.streakEnabled}
        onToggle={(streakEnabled) => void save({ streakEnabled })}
      >
        <TimeField
          label="Streak nudge time"
          value={settings.streakTime}
          onChange={(streakTime) => void save({ streakTime })}
        />
      </Row>

      <Row
        title="Quiet hours"
        hint="Nothing is sent in this window."
        enabled={settings.quietEnabled}
        onToggle={(quietEnabled) => void save({ quietEnabled })}
      >
        <TimeField
          label="Quiet hours start"
          value={settings.quietStart}
          onChange={(quietStart) => void save({ quietStart })}
        />
        <span className="text-muted-foreground">to</span>
        <TimeField
          label="Quiet hours end"
          value={settings.quietEnd}
          onChange={(quietEnd) => void save({ quietEnd })}
        />
      </Row>

      <WeeklyPlanner settings={settings} />

      <p className="text-xs text-muted-foreground">
        Times follow this device&apos;s time zone ({settings.timeZone}).
      </p>

      {recent.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-medium">Recently sent</p>
          <ul className="divide-y rounded-lg border">
            {recent.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {KIND_LABEL[item.kind] ?? item.kind}
                    {item.delivered === 0 ? " • not delivered" : ""}
                  </p>
                </div>
                <p className="shrink-0 text-xs text-muted-foreground">
                  {sentLabel(item.sentAt, settings.timeZone)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
