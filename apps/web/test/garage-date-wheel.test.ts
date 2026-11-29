import { describe, expect, it } from 'vitest';
import { clampWheel, daysInMonth, wheelFromIso, wheelIso } from '../src/lib/garage/date-wheel';

/**
 * Simulation r2 (2026-11-30, R2-4): the date wheel listed 1–31 for every month, and picking 31 November quietly saved
 * 30 November. The wheel now lists only the real days of the month and moves the picked day back when the month
 * shrinks (months are 0-based, as in `Date`).
 */
describe('date wheel', () => {
  it('knows the length of each month, leap years included', () => {
    expect(daysInMonth(2026, 10)).toBe(30); // November
    expect(daysInMonth(2026, 11)).toBe(31); // December
    expect(daysInMonth(2027, 1)).toBe(28);
    expect(daysInMonth(2028, 1)).toBe(29);
    expect(daysInMonth(2100, 1)).toBe(28);
  });

  it('moves the day back when the month or year has fewer days', () => {
    expect(clampWheel({ d: 31, m: 10, y: 2026 })).toEqual({ d: 30, m: 10, y: 2026 });
    expect(clampWheel({ d: 29, m: 1, y: 2027 })).toEqual({ d: 28, m: 1, y: 2027 });
    expect(clampWheel({ d: 29, m: 1, y: 2028 })).toEqual({ d: 29, m: 1, y: 2028 });
    expect(clampWheel({ d: 15, m: 5, y: 2026 })).toEqual({ d: 15, m: 5, y: 2026 });
  });

  it('turns a wheel value into an ISO date and back', () => {
    expect(wheelIso({ d: 5, m: 0, y: 2027 })).toBe('2027-01-05');
    expect(wheelIso({ d: 31, m: 10, y: 2026 })).toBe('2026-11-30');
    expect(wheelFromIso('2028-02-29')).toEqual({ d: 29, m: 1, y: 2028 });
  });
});
