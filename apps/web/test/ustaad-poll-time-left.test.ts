import { describe, expect, it } from 'vitest';
import { pollTimeLeft } from '@/lib/ustaad/feed-format';

// Approved prototype 2026-11-30: an open poll's footer reads "126 votes · 2 days left".
describe('pollTimeLeft', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  it('counts whole days, then hours, then minutes, rounding up', () => {
    expect(pollTimeLeft('2026-12-02T12:00:00Z', now)).toEqual({ unit: 'days', n: 2 });
    expect(pollTimeLeft('2026-12-01T13:00:00Z', now)).toEqual({ unit: 'days', n: 2 });
    expect(pollTimeLeft('2026-11-30T17:30:00Z', now)).toEqual({ unit: 'hours', n: 6 });
    expect(pollTimeLeft('2026-11-30T12:20:00Z', now)).toEqual({ unit: 'minutes', n: 20 });
  });
  it('gives nothing once the time has passed or the date is unreadable', () => {
    expect(pollTimeLeft('2026-11-30T11:59:00Z', now)).toBeNull();
    expect(pollTimeLeft('', now)).toBeNull();
  });
});

describe('poll time-left text', () => {
  it('reads naturally in English and Hindi', async () => {
    const { createTranslator } = await import('next-intl');
    const en = (await import('@mechdost/shared/i18n/en.json')).default;
    const hi = (await import('@mechdost/shared/i18n/hi.json')).default;
    const e = createTranslator({ locale: 'en', messages: en, namespace: 'ustaad.feed' });
    expect(e('pollLeft', { unit: 'days', n: 2 })).toBe('2 days left');
    expect(e('pollLeft', { unit: 'hours', n: 1 })).toBe('1 hour left');
    expect(e('pollLeft', { unit: 'minutes', n: 20 })).toBe('20 minutes left');
    const h = createTranslator({ locale: 'hi', messages: hi, namespace: 'ustaad.feed' });
    expect(h('pollLeft', { unit: 'days', n: 2 })).toBe('2 दिन बाकी');
  });
});
