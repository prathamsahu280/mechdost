import { describe, expect, it } from 'vitest';
import { engagementReached, nextDismissal, softAskEligible } from '../src/lib/push/push-state';

const base = {
  configured: true,
  env: 'default' as const,
  enabled: false,
  snoozed: false,
  moment: 'order' as const,
  shownBefore: false,
};

describe('soft-ask rules (founder 2026-12-21)', () => {
  it('shows when push is configured, undecided and not snoozed', () => {
    expect(softAskEligible(base)).toBe(true);
    expect(softAskEligible({ ...base, env: 'ios-needs-home-screen' })).toBe(true);
  });
  it('never when unconfigured, snoozed, already on, denied or unsupported', () => {
    expect(softAskEligible({ ...base, configured: false })).toBe(false);
    expect(softAskEligible({ ...base, snoozed: true })).toBe(false);
    expect(softAskEligible({ ...base, enabled: true })).toBe(false);
    for (const env of ['denied', 'unsupported', 'granted'] as const)
      expect(softAskEligible({ ...base, env })).toBe(false);
  });
  it('the account moment is only for someone who has not met the sheet', () => {
    expect(softAskEligible({ ...base, moment: 'account' })).toBe(true);
    expect(softAskEligible({ ...base, moment: 'account', shownBefore: true })).toBe(false);
    expect(softAskEligible({ ...base, moment: 'booking', shownBefore: true })).toBe(true);
  });
  it('the first "Not now" snoozes for the admin days, the second rests 90 days and resets', () => {
    expect(nextDismissal(0, 2, 14)).toEqual({ count: 1, restDays: 14 });
    expect(nextDismissal(1, 2, 14)).toEqual({ count: 0, restDays: 90 });
    expect(nextDismissal(0, 1, 14)).toEqual({ count: 0, restDays: 90 });
    expect(nextDismissal(-3, 2, 7)).toEqual({ count: 1, restDays: 7 });
  });
});

describe('general (engagement) moment', () => {
  const e = { pages: 3, seconds: 60, returning: false, minPages: 3, minSeconds: 60 };
  it('needs both the pages and the visible seconds', () => {
    expect(engagementReached(e)).toBe(true);
    expect(engagementReached({ ...e, pages: 2 })).toBe(false);
    expect(engagementReached({ ...e, seconds: 59 })).toBe(false);
  });
  it('a second visit within 7 days needs only two pages', () => {
    expect(engagementReached({ ...e, pages: 2, seconds: 5, returning: true })).toBe(true);
    expect(engagementReached({ ...e, pages: 1, seconds: 500, returning: true })).toBe(false);
  });
  it('is not limited by the shown-before rule of the account moment', () => {
    expect(softAskEligible({ ...base, moment: 'general', shownBefore: true })).toBe(true);
  });
});
