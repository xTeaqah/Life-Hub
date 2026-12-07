/** Shifts of this length or longer earn the long-shift bonus. */
export const LONG_SHIFT_HOURS = 15;
export const LONG_SHIFT_MINUTES = LONG_SHIFT_HOURS * 60;
/** Flat bonus added on top of hourly earnings for a long shift. */
export const LONG_SHIFT_BONUS_GBP = 50;

export interface SessionPay {
  base: number;
  bonus: number;
  earnings: number;
  longShift: boolean;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Hourly pay plus a £50 bonus when the shift is 15 hours or longer. */
export function computeSessionEarnings(durationMinutes: number, hourlyRate: number): SessionPay {
  const minutes = Math.max(0, durationMinutes);
  const rate = Math.max(0, hourlyRate);
  const base = roundMoney((minutes / 60) * rate);
  const longShift = minutes >= LONG_SHIFT_MINUTES;
  const bonus = longShift ? LONG_SHIFT_BONUS_GBP : 0;
  return {
    base,
    bonus,
    earnings: roundMoney(base + bonus),
    longShift,
  };
}
