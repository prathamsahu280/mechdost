/**
 * Staff view in the network and Admin → Ustaad → Analytics (founder 2026-12-02): the decisions a staff member sees
 * (members never: no caps → nothing), every tile and series has a label and a hint in English and Hindi, the CSV
 * carries counts only, and the ranges end today in IST.
 */
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import type { ConsoleCaps } from '@mechdost/shared/ustaad/dto/console';
import {
  USTAAD_ANALYTICS_SERIES,
  type UstaadAnalyticsReport,
} from '@mechdost/shared/ustaad/dto/network-analytics';
import { PIN_REASONS } from '@mechdost/shared/ustaad/dto/staff-items';
import {
  analyticsCsv,
  analyticsTiles,
  rangeFor,
  TILE_GROUPS,
  TILE_KEYS,
} from '../src/lib/admin-ustaad-analytics';
import { showsStaffTools, staffDecisionsFor } from '../src/lib/ustaad/staff';

const caps: ConsoleCaps = {
  read: true,
  moderate: true,
  verify: true,
  takedown: true,
  settings: false,
  analytics: true,
  cities: ['RPR'],
};

describe('staff tools in the network', () => {
  it('members (no caps) get no staff tools at all; read-only staff see the panel but no decisions', () => {
    expect(showsStaffTools(null)).toBe(false);
    expect(staffDecisionsFor(null, 'post', 3)).toEqual([]);
    const readOnly = { ...caps, moderate: false };
    expect(showsStaffTools(readOnly)).toBe(true);
    expect(staffDecisionsFor(readOnly, 'post', 3)).toEqual([]);
    expect(showsStaffTools({ ...readOnly, read: false })).toBe(false);
  });
  it('keep only with an open report; a member only warn, restrict or ban', () => {
    expect(staffDecisionsFor(caps, 'post', 0)).toEqual(['remove', 'warn', 'restrict', 'ban']);
    expect(staffDecisionsFor(caps, 'comment', 2)).toEqual(['keep', 'remove', 'warn', 'restrict', 'ban']);
    expect(staffDecisionsFor(caps, 'member', 2)).toEqual(['warn', 'restrict', 'ban']);
  });
  it('every staff key exists in English and Hindi', () => {
    const keys = [
      ...['keep', 'remove', 'warn', 'restrict', 'ban'].flatMap((a) => [
        `act_${a}`,
        `done_${a}`,
        `confirm_${a}`,
      ]),
      ...PIN_REASONS.map((p) => `pin_${p}`),
      ...['pin', 'unpin', 'feature', 'unfeature'].map((a) => `done_${a}`),
      ...['self', 'pin_limit', 'not_visible', 'pending', 'stale', 'forbidden', 'gone', 'generic'].map(
        (e) => `err_${e}`,
      ),
    ];
    for (const k of keys) {
      expect(en.ustaad.staff, k).toHaveProperty(k);
      expect(hi.ustaad.staff, k).toHaveProperty(k);
    }
    for (const k of ['pinnedTag', 'featuredTag']) {
      expect(en.ustaad.feed).toHaveProperty(k);
      expect(hi.ustaad.feed).toHaveProperty(k);
    }
  });
});

const report: UstaadAnalyticsReport = {
  from: '2026-11-26',
  to: '2026-12-02',
  rolledUpTo: '2026-12-01',
  cities: ['RPR'],
  activeToday: 4,
  totals: {
    posts: 10,
    questions: 4,
    questions_answered: 3,
    best_answers: 1,
    reports_opened: 2,
    active_members: 14,
  },
  firstAnswerMedianMin: 42,
  actionMedianMin: 90,
  membersTotal: 20,
  activeR7: 9,
  activeR30: 10,
  pinnedPosts: 1,
  featuredPosts: 0,
  series: [{ day: '2026-12-01', values: { posts: 3 } }],
  byLevel: [],
  bySpeciality: [],
  byPincode: [],
  topTags: [],
  reportReasons: [],
  topContributors: [{ memberId: null, handle: null, izzat: 12 }],
  retention: { cohortMembers: 5, d1Bp: 4000, d7Bp: null, d30Bp: null },
};

describe('analytics view model', () => {
  it('every tile key and group has an English and Hindi label and a "what to improve" hint', () => {
    const tiles = analyticsTiles(report).flatMap((g) => g.tiles.map((t) => t.key));
    expect(new Set(tiles)).toEqual(new Set(TILE_KEYS));
    for (const k of TILE_KEYS)
      for (const lang of [en, hi]) {
        expect(lang.ustaad.console, k).toHaveProperty(`an_${k}`);
        expect(lang.ustaad.console, k).toHaveProperty(`an_hint_${k}`);
      }
    for (const g of [...TILE_GROUPS, 'daily'])
      for (const lang of [en, hi]) expect(lang.ustaad.console).toHaveProperty(`an_group_${g}`);
    for (const s of USTAAD_ANALYTICS_SERIES)
      for (const lang of [en, hi]) expect(lang.ustaad.console).toHaveProperty(`an_series_${s}`);
  });
  it('rates in basis points: answer rate, best-answer rate, stickiness from average daily actives', () => {
    const all = analyticsTiles(report).flatMap((g) => g.tiles);
    const v = (k: string) => all.find((t) => t.key === k)?.value;
    expect(v('answer_rate')).toBe(7500);
    expect(v('best_rate')).toBe(3333);
    expect(v('avg_dau')).toBe(14);
    expect(v('stickiness')).toBe(14000);
    expect(v('report_rate')).toBe(200);
    expect(v('first_answer')).toBe(42);
  });
  it('CSV: day series and totals, counts only (no handles or member ids)', () => {
    const csv = analyticsCsv({
      ...report,
      topContributors: [{ memberId: 'm-1', handle: 'ramesh', izzat: 3 }],
    });
    expect(csv.split('\n')[0]).toBe(['day', ...USTAAD_ANALYTICS_SERIES].join(','));
    expect(csv).toContain('2026-12-01,0,0,3');
    expect(csv).toContain('posts,10');
    expect(csv).not.toContain('ramesh');
    expect(csv).not.toContain('m-1');
  });
  it('ranges end today in IST', () => {
    expect(rangeFor('7d', new Date('2026-12-01T20:00:00Z'))).toEqual({
      from: '2026-11-26',
      to: '2026-12-02',
      days: 7,
    });
  });
});
