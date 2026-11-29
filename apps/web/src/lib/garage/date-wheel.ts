/** A date as the garage wheel holds it: day 1–31, month 0–11 (as in `Date`), full year. */
export interface WheelDate {
  d: number;
  m: number;
  y: number;
}

/** Days in a month (0-based), leap years included. */
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
}

/** The same date with the day moved back to the month's last day when the month is shorter (R2-4, 2026-11-30). */
export function clampWheel(w: WheelDate): WheelDate {
  return { ...w, d: Math.min(w.d, daysInMonth(w.y, w.m)) };
}

/** `YYYY-MM-DD` of a wheel value (clamped, so 31 November never becomes another date silently). */
export function wheelIso(w: WheelDate): string {
  const c = clampWheel(w);
  return `${String(c.y)}-${String(c.m + 1).padStart(2, '0')}-${String(c.d).padStart(2, '0')}`;
}

/** A wheel value from `YYYY-MM-DD`. */
export function wheelFromIso(iso: string): WheelDate {
  const at = new Date(`${iso}T00:00:00Z`);
  return { d: at.getUTCDate(), m: at.getUTCMonth(), y: at.getUTCFullYear() };
}
