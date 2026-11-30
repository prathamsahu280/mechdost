import { describe, expect, it } from 'vitest';
import type { BadgeFacts } from '../src/ustaad/badges';
import { badgeProgress, celebrationsDue, emblemOf, EMBLEM_LADDER, medalMetal } from '../src/ustaad/medals';

const facts: BadgeFacts = {
  posts: 0,
  questions: 2,
  answers: 1,
  founding: false,
  bestAnswersByTag: { battery: 6 },
  helpfulBySegment: { two_wheeler: 30 },
  apprenticeAnswersThisWeek: 3,
};

describe('badgeProgress (medal case, founder 2026-11-30)', () => {
  it('counts towards a threshold from the same facts the award job uses', () => {
    expect(
      badgeProgress({ schema_version: 1, kind: 'best_answers_with_tag', tag: 'battery', count: 10 }, facts),
    ).toEqual({ have: 6, need: 10 });
    expect(badgeProgress({ schema_version: 1, kind: 'apprentice_answers_in_week', count: 5 }, facts)).toEqual(
      {
        have: 3,
        need: 5,
      },
    );
  });
  it('caps progress at the threshold and treats a missing tag as zero', () => {
    expect(
      badgeProgress(
        { schema_version: 1, kind: 'helpful_answers_in_segment', segment: 'two_wheeler', count: 25 },
        facts,
      ),
    ).toEqual({ have: 25, need: 25 });
    expect(
      badgeProgress(
        { schema_version: 1, kind: 'best_answers_with_tag', tag: 'electrical', count: 10 },
        facts,
      ),
    ).toEqual({ have: 0, need: 10 });
  });
  it('has no bar for one-step badges and for malformed rules (never invents a number)', () => {
    expect(badgeProgress({ schema_version: 1, kind: 'first_post' }, facts)).toBeNull();
    expect(badgeProgress({ schema_version: 1, kind: 'founding' }, facts)).toBeNull();
    expect(badgeProgress({ kind: 'nope' }, facts)).toBeNull();
  });
});

describe('medalMetal', () => {
  it('maps the badge kind to the approved metals: level gold, speciality silver, fun bronze', () => {
    expect(medalMetal('level')).toBe('gold');
    expect(medalMetal('speciality')).toBe('silver');
    expect(medalMetal('fun')).toBe('bronze');
    expect(medalMetal('something-new')).toBe('bronze');
  });
});

describe('emblemOf (level emblems)', () => {
  it('follows the approved ladder Chhotu steel → Naya bronze → Pakka silver → Bada gold → Master enamel', () => {
    expect(EMBLEM_LADDER.map((e) => `${e.key}:${e.metal}`)).toEqual([
      'chhotu:steel',
      'naya:bronze',
      'pakka:silver',
      'bada:gold',
      'master:enamel',
    ]);
  });
  it('places apprentices and members waiting for verification on the Chhotu step', () => {
    expect(emblemOf('apprentice').key).toBe('chhotu');
    expect(emblemOf('ustaad_pending').key).toBe('chhotu');
    expect(emblemOf('pakka').key).toBe('pakka');
  });
});

describe('celebrationsDue (full-screen moments)', () => {
  const now = new Date('2026-11-30T10:00:00Z');
  const recent = '2026-11-29T10:00:00Z';
  const old = '2026-11-01T10:00:00Z';
  it('celebrates a badge earned in the last 14 days once per device', () => {
    const input = {
      badges: [
        { code: 'first_post', awardedAt: recent },
        { code: 'founding_ustaad', awardedAt: old },
        { code: 'battery_expert', awardedAt: null },
      ],
      level: 'naya' as const,
      levelSince: old,
    };
    expect(celebrationsDue(input, new Set(), now)).toEqual([{ kind: 'badge', code: 'first_post' }]);
    expect(celebrationsDue(input, new Set(['badge:first_post']), now)).toEqual([]);
  });
  it('celebrates a recent level up (not for Chhotu or a member waiting for verification)', () => {
    expect(celebrationsDue({ badges: [], level: 'pakka', levelSince: recent }, new Set(), now)).toEqual([
      { kind: 'level', level: 'pakka' },
    ]);
    expect(
      celebrationsDue({ badges: [], level: 'pakka', levelSince: recent }, new Set(['level:pakka']), now),
    ).toEqual([]);
    expect(celebrationsDue({ badges: [], level: 'apprentice', levelSince: recent }, new Set(), now)).toEqual(
      [],
    );
    expect(
      celebrationsDue({ badges: [], level: 'ustaad_pending', levelSince: recent }, new Set(), now),
    ).toEqual([]);
  });
  it('puts a level up first, then badges, newest first', () => {
    const due = celebrationsDue(
      {
        badges: [
          { code: 'a', awardedAt: '2026-11-28T10:00:00Z' },
          { code: 'b', awardedAt: '2026-11-29T10:00:00Z' },
        ],
        level: 'bada',
        levelSince: recent,
      },
      new Set(),
      now,
    );
    expect(due).toEqual([
      { kind: 'level', level: 'bada' },
      { kind: 'badge', code: 'b' },
      { kind: 'badge', code: 'a' },
    ]);
  });
});
