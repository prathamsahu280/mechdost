import { describe, expect, it } from 'vitest';
import {
  HOME_REFRESH_EVENT,
  PULL_THRESHOLD,
  agoParts,
  countBadge,
  pickWaiting,
  pullState,
} from '@/lib/ustaad/home-live';

const q = (over: Partial<{ code: string; answers: number; mine: boolean }>) => ({
  code: 'Q1',
  answers: 0,
  mine: false,
  ...over,
});

// Redesign Home (founder approval 2026-11-30, prototype docs/design/ustaad-2026-11-30): the waiting-question card,
// counts on shortcuts, pull to refresh. Every number is a real API count; nothing invented.
describe('waiting question', () => {
  it('picks the first unanswered question that is not mine and not skipped', () => {
    const items = [
      q({ code: 'A', mine: true }),
      q({ code: 'B', answers: 2 }),
      q({ code: 'C' }),
      q({ code: 'D' }),
    ];
    expect(pickWaiting(items, new Set())?.code).toBe('C');
    expect(pickWaiting(items, new Set(['C']))?.code).toBe('D');
    expect(pickWaiting(items, new Set(['C', 'D']))).toBeNull();
  });
});

describe('shortcut counts', () => {
  it('shows nothing for zero, the number when complete, and n+ when the list has more pages', () => {
    expect(countBadge(0, false)).toBeNull();
    expect(countBadge(3, false)).toBe('3');
    expect(countBadge(20, true)).toBe('20+');
  });
});

describe('time ago', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  it('uses minutes under an hour, hours under a day, then days', () => {
    expect(agoParts('2026-11-30T11:42:00Z', now)).toEqual({ value: -18, unit: 'minute' });
    expect(agoParts('2026-11-30T09:00:00Z', now)).toEqual({ value: -3, unit: 'hour' });
    expect(agoParts('2026-11-28T12:00:00Z', now)).toEqual({ value: -2, unit: 'day' });
    expect(agoParts('2026-11-30T11:59:50Z', now)).toEqual({ value: 0, unit: 'minute' });
  });
});

describe('pull to refresh', () => {
  it('only pulls from the top, caps the travel and fires past the threshold', () => {
    expect(pullState(40, 10)).toEqual({ distance: 0, ready: false });
    expect(pullState(0, 30)).toEqual({ distance: 30, ready: false });
    expect(pullState(0, PULL_THRESHOLD + 5).ready).toBe(true);
    expect(pullState(0, 500).distance).toBe(110);
    expect(pullState(0, -20)).toEqual({ distance: 0, ready: false });
  });
  it('has one event name the Home lists listen to', () => {
    expect(HOME_REFRESH_EVENT).toBe('ustaad:home-refresh');
  });
});
