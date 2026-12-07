import { describe, expect, it } from 'vitest';
import {
  isClosedIstMonth,
  istMonthEndUtc,
  istMonthOf,
  istMonthStartUtc,
  previousIstMonth,
  rankBoard,
  recognitionInitials,
  shortlistExclusion,
  sliceBoard,
} from '../src/ustaad/recognition';
import { monthCaption } from '../src/ustaad/recognition-copy';
import { USTAAD_CONSENT_PURPOSES } from '../src/ustaad/codes';
import { USTAAD_SETTINGS } from '../src/ustaad/settings';
import { COIN_REASON_CODES } from '../src/coins';
import { ROLES, type Permission } from '../src/rbac';
const roleCan = (r: keyof typeof ROLES, p: Permission) =>
  (ROLES[r].permissions as readonly Permission[]).includes(p);

const a = '0190a000-0000-7000-8000-00000000000a';
const b = '0190a000-0000-7000-8000-00000000000b';
const c = '0190a000-0000-7000-8000-00000000000c';

describe('IST months', () => {
  it('puts 23:59 IST on the last day and 00:01 IST next day in different months', () => {
    // 2026-11-30 23:59 IST = 18:29 UTC; 2026-12-01 00:01 IST = 2026-11-30 18:31 UTC.
    expect(istMonthOf(new Date('2026-11-30T18:29:00Z'))).toBe('2026-11');
    expect(istMonthOf(new Date('2026-11-30T18:31:00Z'))).toBe('2026-12');
  });
  it('gives the UTC bounds of an IST month', () => {
    expect(istMonthStartUtc('2026-12').toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(istMonthEndUtc('2026-12').toISOString()).toBe('2026-12-31T18:30:00.000Z');
    expect(istMonthEndUtc('2026-12').getTime()).toBe(istMonthStartUtc('2027-01').getTime());
  });
  it('steps back across a year', () => {
    expect(previousIstMonth('2027-01')).toBe('2026-12');
    expect(previousIstMonth('2026-12')).toBe('2026-11');
  });
  it('knows when a month is over (IST)', () => {
    expect(isClosedIstMonth('2026-11', new Date('2026-11-30T18:29:00Z'))).toBe(false);
    expect(isClosedIstMonth('2026-11', new Date('2026-11-30T18:30:00Z'))).toBe(true);
  });
  it('refuses a malformed month', () => {
    expect(() => istMonthStartUtc('2026-13')).toThrow(RangeError);
    expect(() => istMonthStartUtc('26-1')).toThrow(RangeError);
  });
});

describe('rankBoard', () => {
  it('orders by points, then by member id (stable), with distinct ranks', () => {
    const ranked = rankBoard([
      { memberId: c, points: 40 },
      { memberId: b, points: 90 },
      { memberId: a, points: 40 },
    ]);
    expect(ranked.map((r) => [r.memberId, r.rank])).toEqual([
      [b, 1],
      [a, 2],
      [c, 3],
    ]);
  });
  it('gives the same order whatever the input order', () => {
    const rows = [
      { memberId: a, points: 5 },
      { memberId: b, points: 5 },
      { memberId: c, points: 5 },
    ];
    expect(rankBoard(rows)).toEqual(rankBoard([...rows].reverse()));
  });
  it('pages by position', () => {
    const ranked = rankBoard(
      Array.from({ length: 45 }, (_, i) => ({
        memberId: `0190a000-0000-7000-8000-${String(i).padStart(12, '0')}`,
        points: 100 - i,
      })),
    );
    const p1 = sliceBoard(ranked, undefined, 20);
    expect(p1.items).toHaveLength(20);
    expect(p1.items[0]?.rank).toBe(1);
    const p2 = sliceBoard(ranked, p1.nextCursor ?? undefined, 20);
    expect(p2.items[0]?.rank).toBe(21);
    const p3 = sliceBoard(ranked, p2.nextCursor ?? undefined, 20);
    expect(p3.items).toHaveLength(5);
    expect(p3.nextCursor).toBeNull();
  });
  it('treats a forged cursor as the first page', () => {
    const ranked = rankBoard([{ memberId: a, points: 1 }]);
    expect(sliceBoard(ranked, 'not-a-cursor', 20).items[0]?.rank).toBe(1);
  });
});

describe('shortlistExclusion', () => {
  const ok = {
    activeStrikes: 0,
    sanctionedThisMonth: false,
    monthsSinceLastWin: null,
    activeDays: 3,
    noRepeatMonths: 6,
    minActiveDays: 0,
  };
  it('passes a clean member', () => {
    expect(shortlistExclusion(ok)).toBeNull();
  });
  it('excludes a member with a strike or a sanction this month', () => {
    expect(shortlistExclusion({ ...ok, activeStrikes: 1 })).toBe('strike');
    expect(shortlistExclusion({ ...ok, sanctionedThisMonth: true })).toBe('sanction');
  });
  it('excludes a recent winner while the no-repeat window is on', () => {
    expect(shortlistExclusion({ ...ok, monthsSinceLastWin: 3 })).toBe('recent_winner');
    // Security review 2026-12-08: "within 6 months" includes the sixth month.
    expect(shortlistExclusion({ ...ok, monthsSinceLastWin: 6 })).toBe('recent_winner');
    expect(shortlistExclusion({ ...ok, monthsSinceLastWin: 7 })).toBeNull();
    expect(shortlistExclusion({ ...ok, monthsSinceLastWin: 1, noRepeatMonths: 0 })).toBeNull();
  });
  it('never lets a member win twice in one month, even with the window off (another city)', () => {
    expect(shortlistExclusion({ ...ok, monthsSinceLastWin: 0, noRepeatMonths: 0 })).toBe('recent_winner');
  });
  it('excludes too few active days only when the minimum is set', () => {
    expect(shortlistExclusion({ ...ok, activeDays: 2, minActiveDays: 5 })).toBe('few_active_days');
    expect(shortlistExclusion({ ...ok, activeDays: 0, minActiveDays: 0 })).toBeNull();
  });
});

describe('public name and caption', () => {
  it('uses initials without consent', () => {
    expect(recognitionInitials('Ramesh Kumar Sahu')).toBe('R. K. S.');
    expect(recognitionInitials('रमेश वर्मा')).toBe('र. व.');
    expect(recognitionInitials('  ')).toBe('');
  });
  it('builds a caption in both languages with the shown name', () => {
    const en = monthCaption('en', { name: 'Ramesh Sahu', month: '2026-11', city: 'Raipur' });
    expect(en).toContain('Ramesh Sahu');
    expect(en).toContain('November 2026');
    expect(en).toContain('Raipur');
    const hi = monthCaption('hi', { name: 'रमेश साहू', month: '2026-11', city: 'रायपुर' });
    expect(hi).toContain('नवंबर 2026');
    expect(hi).toContain('रायपुर');
  });
});

describe('registry entries', () => {
  it('adds the public recognition consent, the coin reason and the settings', () => {
    expect(USTAAD_CONSENT_PURPOSES).toContain('ustaad_public_recognition');
    expect(COIN_REASON_CODES).toContain('ustaad_of_month');
    expect(USTAAD_SETTINGS['ustaad.month.coins']).toMatchObject({ kind: 'int', default: 500 });
    expect(USTAAD_SETTINGS['ustaad.leaderboard.size']).toMatchObject({ kind: 'int', default: 50 });
  });
  it('keeps the pick with the super admin (coin grants are super admin only)', () => {
    expect(roleCan('super_admin', 'ustaad:recognition')).toBe(true);
    expect(roleCan('community_manager', 'ustaad:recognition')).toBe(false);
    expect(roleCan('marketing', 'ustaad:recognition')).toBe(false);
  });
});
