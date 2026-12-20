import { describe, expect, it } from 'vitest';
import {
  clockWords,
  DEFAULT_SUPPORT_HOURS,
  isSupportHoursKey,
  readSupportHours,
} from '@mechdost/shared/support-sla';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/** "Support: 9 am – 9 pm, every day" (founder 2026-12-20): the clock words, the sentence and the safe reading of the API answer. */
describe('support hours line', () => {
  it('says the default 540 and 1260 as 9 am and 9 pm', () => {
    expect(clockWords(540, 'en')).toBe('9 am');
    expect(clockWords(1260, 'en')).toBe('9 pm');
    expect(clockWords(540, 'hi')).toBe('सुबह 9 बजे');
    expect(clockWords(1260, 'hi')).toBe('रात 9 बजे');
  });
  it('shows minutes only when there are some, and reads noon and midnight', () => {
    expect(clockWords(570, 'en')).toBe('9:30 am');
    expect(clockWords(720, 'en')).toBe('12 pm');
    expect(clockWords(1440, 'en')).toBe('12 am');
    expect(clockWords(780, 'hi')).toBe('दोपहर 1 बजे');
    expect(clockWords(1050, 'hi')).toBe('शाम 5:30 बजे');
  });
  it('builds the one sentence in both languages', () => {
    const line = (m: typeof en.footer, from: number, to: number, l: 'en' | 'hi') =>
      m.supportHours.replace('{from}', clockWords(from, l)).replace('{to}', clockWords(to, l));
    expect(line(en.footer, 540, 1260, 'en')).toBe('Support: 9 am – 9 pm, every day');
    expect(line(hi.footer, 540, 1260, 'hi')).toBe('सहायता: सुबह 9 बजे – रात 9 बजे, हर दिन');
  });
  it('reads the API answer, and any bad answer is the default', () => {
    expect(readSupportHours({ startMinute: 600, endMinute: 1200 })).toEqual({
      startMinute: 600,
      endMinute: 1200,
    });
    for (const bad of [
      null,
      'x',
      {},
      { startMinute: 'a', endMinute: 5 },
      { startMinute: 900, endMinute: 600 },
    ])
      expect(readSupportHours(bad)).toEqual(DEFAULT_SUPPORT_HOURS);
  });
  it('knows its two setting keys', () => {
    expect(isSupportHoursKey('support.hours_start_minute')).toBe(true);
    expect(isSupportHoursKey('support.hours_end_minute')).toBe(true);
    expect(isSupportHoursKey('support.auto_close_days')).toBe(false);
  });
});
