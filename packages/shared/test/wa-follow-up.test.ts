import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  WA_FOLLOW_UP_BANNERS,
  WA_LINK_CODE,
  followUpNumber,
  followUpSlot,
  followUpDue,
  freeFormMonthStart,
  withinSendingHours,
} from '../src/wa-follow-up';

// India time, on dates that stand for no real campaign.
const ist = (day: number, time: string) =>
  new Date(`2031-03-${String(day).padStart(2, '0')}T${time}:00+05:30`);
const due = (cycle: Date, now: Date, firstSentAt: Date | null = null, delayMin = 90) =>
  followUpDue({ cycleAt: cycle, now, delayMin, firstSentAt });

describe('when a follow-up is due', () => {
  it('sends the first one after the delay, inside 09:00 to 21:00', () => {
    const cycle = ist(3, '11:00');
    expect(due(cycle, ist(3, '12:29'))).toBeNull();
    expect(due(cycle, ist(3, '12:30'))).toBe(1);
  });

  it('keeps out of the night: nothing from 21:00, the next morning instead', () => {
    const cycle = ist(3, '20:00');
    expect(due(cycle, ist(3, '21:30'))).toBeNull();
    expect(due(cycle, ist(4, '08:59'))).toBeNull();
    expect(due(cycle, ist(4, '09:00'))).toBe(1);
    expect(withinSendingHours(ist(3, '20:59'))).toBe(true);
    expect(withinSendingHours(ist(3, '21:00'))).toBe(false);
  });

  it('sends the second near the end of the window and never in its last 30 minutes', () => {
    const cycle = ist(3, '14:00');
    expect(followUpNumber(cycle, ist(4, '11:59'))).toBe(1);
    expect(followUpNumber(cycle, ist(4, '12:00'))).toBe(2);
    expect(due(cycle, ist(4, '12:00'))).toBe(2);
    expect(due(cycle, ist(4, '13:30'))).toBe(2);
    expect(due(cycle, ist(4, '13:31'))).toBeNull();
  });

  it('gives up the second when the window closes before the night ends', () => {
    // Last message 08:00: the window closes at 08:00 next day, its slot 06:00 and nothing allowed is left.
    expect(followUpSlot(ist(3, '08:00'), 2, 90)).toBeNull();
    expect(followUpSlot(ist(3, '23:30'), 2, 90)).toBeNull();
    expect(followUpSlot(ist(3, '22:00'), 2, 90)?.from).toEqual(ist(4, '20:00'));
    expect(followUpSlot(ist(3, '23:00'), 2, 90)).toBeNull();
  });

  it('leaves four hours between the two', () => {
    const cycle = ist(3, '22:00');
    expect(due(cycle, ist(4, '20:00'), ist(4, '17:00'))).toBeNull();
    expect(due(cycle, ist(4, '20:00'), ist(4, '09:00'))).toBe(2);
  });

  it('counts the month in India time', () => {
    expect(freeFormMonthStart(new Date('2031-02-28T19:00:00Z'))).toEqual(new Date('2031-02-28T18:30:00Z'));
  });

  it('has pictures that exist and codes that carry nothing', () => {
    for (const path of Object.values(WA_FOLLOW_UP_BANNERS).flatMap((b) => [b.en, b.hi]))
      expect(
        existsSync(fileURLToPath(new URL(`../../../apps/web/public/wa/${path}`, import.meta.url))),
        path,
      ).toBe(true);
    expect(WA_LINK_CODE.test('abcdefghijklmnopqrstuv')).toBe(true);
    expect(WA_LINK_CODE.test('+919876543210')).toBe(false);
  });
});
