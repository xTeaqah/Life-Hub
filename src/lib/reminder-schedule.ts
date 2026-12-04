export type ReminderKind = "tasks" | "tablets" | "shift" | "owed" | "insights" | "streak";

export interface ReminderSettings {
  timeZone: string;
  tasksEnabled: boolean;
  tasksTime: string;
  tabletsEnabled: boolean;
  tabletsMorningTime: string;
  tabletsEveningTime: string;
  shiftEnabled: boolean;
  shiftAfterHours: number;
  owedEnabled: boolean;
  owedWeekday: number;
  owedTime: string;
  insightsEnabled: boolean;
  insightsWeekday: number;
  insightsTime: string;
  streakEnabled: boolean;
  streakTime: string;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  snoozedUntil: string | null;
}

export const DEFAULT_TIME_ZONE = "Europe/London";

export function defaultReminderSettings(timeZone = DEFAULT_TIME_ZONE): ReminderSettings {
  return {
    timeZone,
    tasksEnabled: true,
    tasksTime: "08:00",
    tabletsEnabled: true,
    tabletsMorningTime: "09:00",
    tabletsEveningTime: "20:00",
    shiftEnabled: true,
    shiftAfterHours: 10,
    owedEnabled: true,
    owedWeekday: 5,
    owedTime: "17:00",
    insightsEnabled: true,
    insightsWeekday: 0,
    insightsTime: "18:00",
    streakEnabled: true,
    streakTime: "19:00",
    quietEnabled: true,
    quietStart: "22:00",
    quietEnd: "07:00",
    snoozedUntil: null,
  };
}

/** How long after its set time a reminder can still go out, in case a check was missed. */
export const SLOT_WINDOW_MINUTES = 10;

/** The second and last nudge for a forgotten clock-out comes this long after the first. */
export const SHIFT_SECOND_NUDGE_HOURS = 2;

export interface LocalTime {
  date: string;
  minutes: number;
  weekday: number;
}

export interface DueSlot {
  kind: ReminderKind;
  slot: string;
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function localTime(timeZone: string, at: Date = new Date()): LocalTime {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
    weekday: Math.max(0, WEEKDAYS.indexOf(get("weekday"))),
  };
}

export function isSnoozed(settings: ReminderSettings, at: Date): boolean {
  return settings.snoozedUntil !== null && new Date(settings.snoozedUntil).getTime() > at.getTime();
}

/** Quiet hours may run past midnight, such as 22:00 to 07:00. */
export function isQuietTime(settings: ReminderSettings, minutes: number): boolean {
  if (!settings.quietEnabled) return false;
  const start = toMinutes(settings.quietStart);
  const end = toMinutes(settings.quietEnd);
  if (start === end) return false;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

function isDue(time: string, minutes: number): boolean {
  const since = minutes - toMinutes(time);
  return since >= 0 && since < SLOT_WINDOW_MINUTES;
}

/** The timed reminders whose moment has just come. Each slot is sent at most once a day. */
export function dueSlots(settings: ReminderSettings, local: LocalTime): DueSlot[] {
  const due: DueSlot[] = [];
  if (settings.tasksEnabled && isDue(settings.tasksTime, local.minutes)) {
    due.push({ kind: "tasks", slot: `tasks@${settings.tasksTime}` });
  }
  if (settings.tabletsEnabled) {
    for (const time of [settings.tabletsMorningTime, settings.tabletsEveningTime]) {
      if (isDue(time, local.minutes)) due.push({ kind: "tablets", slot: `tablets@${time}` });
    }
  }
  if (
    settings.owedEnabled &&
    local.weekday === settings.owedWeekday &&
    isDue(settings.owedTime, local.minutes)
  ) {
    due.push({ kind: "owed", slot: `owed@${settings.owedTime}` });
  }
  if (
    settings.insightsEnabled &&
    local.weekday === settings.insightsWeekday &&
    isDue(settings.insightsTime, local.minutes)
  ) {
    due.push({ kind: "insights", slot: `insights@${settings.insightsTime}` });
  }
  if (settings.streakEnabled && isDue(settings.streakTime, local.minutes)) {
    due.push({ kind: "streak", slot: `streak@${settings.streakTime}` });
  }
  return due;
}

/**
 * A forgotten clock-out gets one nudge, then one more a couple of hours later.
 * Returns which nudge the shift is up to, or null if it is too soon.
 */
export function shiftNudgeStep(minutesOpen: number, afterHours: number): 1 | 2 | null {
  if (minutesOpen >= (afterHours + SHIFT_SECOND_NUDGE_HOURS) * 60) return 2;
  if (minutesOpen >= afterHours * 60) return 1;
  return null;
}
