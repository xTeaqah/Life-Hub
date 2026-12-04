"use client";

import { useState } from "react";
import { Flame } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DAY_SHORT } from "@/lib/weekly-plan";
import type { Streak } from "@/lib/streak";

function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function summary(streak: Streak): string {
  if (streak.current === 0) {
    return streak.best > 0
      ? "Finish a task or clock in today to start a new streak."
      : "Finish a task or clock in to light your first flame.";
  }
  if (streak.atRisk) {
    return "Finish a task or clock in before midnight to keep it going.";
  }
  return streak.current >= streak.best && streak.current > 1
    ? "You're on your longest streak yet."
    : "Done for today. Come back tomorrow to keep it going.";
}

export function StreakBadge({ streak }: { streak: Streak }) {
  const [open, setOpen] = useState(false);
  const lit = streak.current > 0 && streak.doneToday;
  const atRisk = streak.current > 0 && !streak.doneToday;
  const label = `${streak.current}-day streak`;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        data-testid="streak-badge"
        className={`flex h-8 items-center gap-1 rounded-full px-2 text-sm font-semibold tabular-nums transition-colors hover:bg-muted ${
          lit
            ? "text-orange-600 dark:text-orange-400"
            : atRisk
              ? "text-orange-500/70 dark:text-orange-400/70"
              : "text-muted-foreground"
        }`}
      >
        <Flame className={`size-4 ${lit ? "fill-orange-500" : atRisk ? "fill-orange-500/30" : ""}`} />
        {streak.current}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="sr-only">Your streak</DialogTitle>
            <DialogDescription className="sr-only">
              Days in a row with a finished task or a shift.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-1 pt-2 text-center">
            <Flame
              className={`size-14 ${
                lit
                  ? "fill-orange-500 text-orange-500"
                  : atRisk
                    ? "fill-orange-500/30 text-orange-500/70"
                    : "text-muted-foreground"
              }`}
            />
            <p className="text-4xl font-semibold tabular-nums">{streak.current}</p>
            <p className="text-sm text-muted-foreground">day streak</p>
            <p className="mt-2 text-sm">{summary(streak)}</p>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-y-3" aria-label="Last 14 days">
            {streak.recent.map((day, index) => (
              <div key={day.date} className="flex flex-col items-center gap-1">
                <span className="text-[10px] uppercase text-muted-foreground">
                  {DAY_SHORT[weekdayOf(day.date)]?.slice(0, 1)}
                </span>
                <span
                  className={`flex size-7 items-center justify-center rounded-full ${
                    day.done
                      ? "bg-orange-500/15 text-orange-600 dark:text-orange-400"
                      : index === streak.recent.length - 1
                        ? "border border-dashed text-muted-foreground"
                        : "bg-muted text-muted-foreground/40"
                  }`}
                >
                  {day.done ? <Flame className="size-3.5 fill-orange-500" /> : null}
                </span>
              </div>
            ))}
          </div>

          <p className="text-center text-xs text-muted-foreground">
            Best streak: {streak.best} {streak.best === 1 ? "day" : "days"}
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
