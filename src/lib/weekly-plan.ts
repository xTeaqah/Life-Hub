import {
  type LocalTime,
  type ReminderSettings,
  SLOT_WINDOW_MINUTES,
  toMinutes,
} from "./reminder-schedule";

/** Days are numbered like Date.getDay(): 0 is Sunday. */
export interface CustomReminder {
  id: string;
  title: string;
  note: string;
  time: string;
  days: number[];
  enabled: boolean;
}

export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The week as people read it, Monday first. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function isCustomDue(reminder: CustomReminder, local: LocalTime): boolean {
  if (!reminder.enabled || !reminder.days.includes(local.weekday)) return false;
  const since = local.minutes - toMinutes(reminder.time);
  return since >= 0 && since < SLOT_WINDOW_MINUTES;
}

export interface PlanEntry {
  key: string;
  time: string;
  title: string;
  automatic: boolean;
  reminder?: CustomReminder;
}

export interface PlanDay {
  day: number;
  label: string;
  entries: PlanEntry[];
}

/** One row per day, Monday to Sunday, mixing the built-in reminders with the custom ones. */
export function buildWeekPlan(settings: ReminderSettings, customs: CustomReminder[]): PlanDay[] {
  return WEEK_ORDER.map((day) => {
    const entries: PlanEntry[] = [];
    const auto = (key: string, time: string, title: string) =>
      entries.push({ key: `${key}-${day}`, time, title, automatic: true });

    if (settings.tasksEnabled) auto("tasks", settings.tasksTime, "Tasks due");
    if (settings.tabletsEnabled) {
      auto("tablets-am", settings.tabletsMorningTime, "Tablets check");
      auto("tablets-pm", settings.tabletsEveningTime, "Tablets check");
    }
    if (settings.owedEnabled && settings.owedWeekday === day) {
      auto("owed", settings.owedTime, "Money owed");
    }
    if (settings.insightsEnabled && settings.insightsWeekday === day) {
      auto("insights", settings.insightsTime, "Highlight of your week");
    }
    if (settings.streakEnabled) auto("streak", settings.streakTime, "Streak check");
    for (const reminder of customs) {
      if (reminder.days.includes(day)) {
        entries.push({
          key: `${reminder.id}-${day}`,
          time: reminder.time,
          title: reminder.title,
          automatic: false,
          reminder,
        });
      }
    }
    entries.sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title));
    return { day, label: DAY_LONG[day], entries };
  });
}
