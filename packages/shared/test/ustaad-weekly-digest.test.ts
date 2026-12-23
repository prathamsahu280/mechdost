import { describe, expect, it } from 'vitest';
import { composeNotice, NOTICE_LIMITS, ustaadWeeklySummary } from '../src/notice-catalogue';
import { digestWeekDue } from '../src/ustaad/weekly-digest';

/** The weekly summary of the Mechanic Network (founder 2026-12-24, spec 23 § 12): when it goes out and what it says. */
const ist = (iso: string) => new Date(`${iso}+05:30`);

describe('digestWeekDue', () => {
  it('Monday morning in India: last week, Monday to Sunday, with its ISO week number', () => {
    expect(digestWeekDue(ist('2026-12-28T10:00:00'))).toEqual({
      key: '2026-W52',
      from: ist('2026-12-21T00:00:00'),
      to: ist('2026-12-28T00:00:00'),
    });
  });

  it('the ISO year follows the Thursday (28 December to 3 January is week 53 of 2026)', () => {
    expect(digestWeekDue(ist('2027-01-04T09:00:00'))?.key).toBe('2026-W53');
    expect(digestWeekDue(ist('2027-01-11T09:00:00'))?.key).toBe('2027-W01');
  });

  it('Tuesday is the catch-up day with the same week; every other day is too late', () => {
    expect(digestWeekDue(ist('2026-12-29T20:59:00'))?.key).toBe('2026-W52');
    for (const day of ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
      expect(digestWeekDue(ist(`${day}T12:00:00`)), day).toBeNull();
  });

  it('never between 21:00 and 09:00 in India', () => {
    for (const at of [
      '2026-12-28T00:30:00',
      '2026-12-28T08:59:00',
      '2026-12-28T21:00:00',
      '2026-12-29T03:00:00',
    ])
      expect(digestWeekDue(ist(at)), at).toBeNull();
  });
});

describe('ustaadWeeklySummary', () => {
  it('names only what happened, one and many in both languages', () => {
    expect(ustaadWeeklySummary('en', { answers: 1, replies: 0, likes: 12, questions: 3 })).toBe(
      '1 new answer to your questions, 12 likes on your posts, 3 new questions in your trade',
    );
    expect(ustaadWeeklySummary('en', { answers: 2, replies: 1, likes: 1, questions: 1 })).toBe(
      '2 new answers to your questions, 1 reply on your posts and comments, 1 like on your posts, 1 new question in your trade',
    );
    expect(ustaadWeeklySummary('hi', { answers: 2, replies: 1, likes: 0, questions: 0 })).toBe(
      'आपके सवालों पर 2 नए जवाब, आपकी पोस्ट और कमेंट पर 1 जवाब',
    );
  });

  it('nothing happened = nothing to say', () => {
    expect(ustaadWeeklySummary('en', { answers: 0, replies: 0, likes: 0, questions: 0 })).toBe('');
  });

  it('fits the bell and the lock screen with large numbers', () => {
    const counts = { answers: 99999, replies: 99999, likes: 99999, questions: 99999 };
    for (const locale of ['en', 'hi'] as const) {
      const n = composeNotice('ustaad.weekly_digest', locale, {
        summary: ustaadWeeklySummary(locale, counts),
      });
      expect(n.body.length).toBeLessThan(NOTICE_LIMITS.body);
      expect(n.body).toContain('99999');
      expect(n.body.endsWith('…')).toBe(false);
    }
  });
});
