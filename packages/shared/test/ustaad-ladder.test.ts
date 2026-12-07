import { describe, expect, it } from 'vitest';
import { canAnswerQuestions } from '../src/ustaad/answer-rule';
import { USTAAD_LEVELS } from '../src/ustaad/codes';
import {
  LADDER_STEPS,
  MECHANIC_DISCOUNT_MAX_BP,
  PERK_MIN_LEVELS,
  STEP_LEVEL,
  ladderStep,
  mechanicUnitPaise,
  rankAtLeast,
  ladderUnlocks,
  ustaadPerkEligible,
  ustaadPerkProblem,
  type UstaadPerkFacts,
} from '../src/ustaad/ladder';
import { USTAAD_SETTINGS } from '../src/ustaad/settings';
import { OPERATIONAL_SETTINGS } from '../src/settings';

const NOW = new Date('2026-12-08T10:00:00Z');
const member = (over: Partial<UstaadPerkFacts> = {}): UstaadPerkFacts => ({
  verificationState: 'verified',
  status: 'active',
  level: 'bada',
  restrictedMode: 'none',
  perksFrozenUntil: null,
  ...over,
});

describe('five-level ladder (founder 2026-12-08)', () => {
  it('maps every stored code to one of the five steps, keeping the codes', () => {
    expect(USTAAD_LEVELS.map(ladderStep)).toEqual([
      'chhotu',
      'karigar',
      'karigar',
      'ustaad',
      'bada_ustaad',
      'garage_malik',
    ]);
    expect(LADDER_STEPS).toHaveLength(5);
    for (const step of LADDER_STEPS) expect(ladderStep(STEP_LEVEL[step])).toBe(step);
  });

  it('ranks codes in ladder order and refuses unknown codes', () => {
    expect(rankAtLeast('master', 'bada')).toBe(true);
    expect(rankAtLeast('pakka', 'bada')).toBe(false);
    expect(rankAtLeast('ustaad_pending', 'naya')).toBe(false);
    expect(rankAtLeast('hacker', 'naya')).toBe(false);
  });
});

describe('perk gate (credit, mechanic price, workshop path, member jobs)', () => {
  it('opens for a verified active member at or above the level', () => {
    expect(ustaadPerkProblem(member(), 'bada', NOW)).toBeNull();
    expect(ustaadPerkEligible(member({ level: 'master' }), 'bada', NOW)).toBe(true);
  });

  it('names why it is closed: membership, trust, then level', () => {
    expect(ustaadPerkProblem(null, 'naya', NOW)).toBe('not_member');
    expect(ustaadPerkProblem(member({ status: 'left' }), 'naya', NOW)).toBe('not_member');
    expect(ustaadPerkProblem(member({ verificationState: 'pending' }), 'naya', NOW)).toBe('not_verified');
    expect(ustaadPerkProblem(member({ status: 'banned' }), 'naya', NOW)).toBe('not_verified');
    expect(ustaadPerkProblem(member({ restrictedMode: 'read_only' }), 'naya', NOW)).toBe('not_verified');
    expect(
      ustaadPerkProblem(member({ perksFrozenUntil: new Date('2026-12-09T00:00:00Z') }), 'naya', NOW),
    ).toBe('not_verified');
    expect(
      ustaadPerkProblem(member({ perksFrozenUntil: new Date('2026-12-01T00:00:00Z') }), 'naya', NOW),
    ).toBeNull();
    expect(ustaadPerkProblem(member({ level: 'pakka' }), 'bada', NOW)).toBe('level_low');
    expect(ustaadPerkProblem(member({ level: 'ustaad_pending' }), 'naya', NOW)).toBe('level_low');
  });

  it('ships the unlock settings with the founder defaults', () => {
    expect(USTAAD_SETTINGS['ustaad.perks.answer_min_level'].default).toBe('naya');
    expect(USTAAD_SETTINGS['ustaad.perks.apply_jobs_min_level'].default).toBe('naya');
    expect(USTAAD_SETTINGS['ustaad.verify.vouch_min_level'].default).toBe('pakka');
    expect(USTAAD_SETTINGS['ustaad.perks.mechanic_price_min_level'].default).toBe('bada');
    expect(USTAAD_SETTINGS['ustaad.perks.credit_min_level'].default).toBe('bada');
    expect(USTAAD_SETTINGS['ustaad.perks.workshop_min_level'].default).toBe('master');
    expect(USTAAD_SETTINGS['ustaad.perks.post_jobs_min_level'].default).toBe('master');
    expect(USTAAD_SETTINGS['ustaad.perks.credit_min_level'].values).toEqual(PERK_MIN_LEVELS);
    expect(OPERATIONAL_SETTINGS['checkout.mechanic_price_enabled'].default).toBe(false);
    expect(OPERATIONAL_SETTINGS['checkout.mechanic_price_discount_bp'].default).toBe(500);
  });

  it('lists the unlock levels for the ladder sheet, hiding perks that are switched off', () => {
    const base = {
      answer: 'naya',
      applyJobs: 'naya',
      teach: 'pakka',
      codMinIndex: 0,
      codOn: true,
      mechanicPrice: 'bada',
      mechanicPriceOn: false,
      credit: 'bada',
      creditOn: false,
      openWorkshop: 'master',
      postJobs: 'master',
      memberJobsOn: true,
    };
    const rows = ladderUnlocks(base);
    expect(rows.map((r) => r.unlock)).toEqual([
      'ask',
      'answer',
      'apply_jobs',
      'verified_badge',
      'teach',
      'cod',
      'mechanic_price',
      'credit',
      'open_workshop',
      'post_jobs',
    ]);
    const out = Object.fromEntries(rows.filter((r) => r.on).map((r) => [r.unlock, r.level]));
    expect(out).toMatchObject({
      ask: 'apprentice',
      answer: 'naya',
      teach: 'pakka',
      cod: 'naya',
      post_jobs: 'master',
    });
    expect(out.mechanic_price).toBeUndefined();
    expect(out.credit).toBeUndefined();
    const onRows = ladderUnlocks({
      ...base,
      mechanicPriceOn: true,
      creditOn: true,
      codMinIndex: 2,
      answer: 'junk',
    });
    const on = Object.fromEntries(onRows.filter((r) => r.on).map((r) => [r.unlock, r.level]));
    expect(on).toMatchObject({ mechanic_price: 'bada', credit: 'bada', cod: 'bada', answer: 'naya' });
  });
});

describe('answer rule: Karigar needs an approved verification', () => {
  const rule = { minLevel: 'naya' as const, apprenticeCanAnswer: false };
  it('lets a verified Karigar and up answer', () => {
    expect(canAnswerQuestions({ level: 'naya', verificationState: 'verified' }, rule)).toBe(true);
    expect(canAnswerQuestions({ level: 'master', verificationState: 'verified' }, rule)).toBe(true);
  });
  it('refuses Chhotu, a pending Karigar and anyone unverified', () => {
    expect(canAnswerQuestions({ level: 'apprentice', verificationState: 'verified' }, rule)).toBe(false);
    expect(canAnswerQuestions({ level: 'ustaad_pending', verificationState: 'pending' }, rule)).toBe(false);
    expect(canAnswerQuestions({ level: 'naya', verificationState: 'unverified' }, rule)).toBe(false);
  });
  it('follows the admin level and the Chhotu switch, never without verification', () => {
    expect(
      canAnswerQuestions({ level: 'naya', verificationState: 'verified' }, { ...rule, minLevel: 'pakka' }),
    ).toBe(false);
    const open = { ...rule, apprenticeCanAnswer: true };
    expect(canAnswerQuestions({ level: 'apprentice', verificationState: 'verified' }, open)).toBe(true);
    expect(canAnswerQuestions({ level: 'apprentice', verificationState: 'unverified' }, open)).toBe(false);
  });
});

describe('mechanic price math (integer paise)', () => {
  it('takes the discount off, floored to whole paise', () => {
    expect(mechanicUnitPaise({ customerUnitPaise: 450_000, floorPaise: 0, discountBp: 500 })).toBe(427_500);
    // 5 % of 999 = 49.95 → 49 paise off (never more than the set percentage).
    expect(mechanicUnitPaise({ customerUnitPaise: 999, floorPaise: 0, discountBp: 500 })).toBe(950);
  });
  it('never goes below what the shop is paid', () => {
    expect(mechanicUnitPaise({ customerUnitPaise: 100_000, floorPaise: 98_000, discountBp: 500 })).toBe(
      98_000,
    );
    expect(mechanicUnitPaise({ customerUnitPaise: 100_000, floorPaise: 100_000, discountBp: 500 })).toBe(
      100_000,
    );
  });
  it('never raises the price, clamps the discount and ignores bad input', () => {
    expect(mechanicUnitPaise({ customerUnitPaise: 100_000, floorPaise: 120_000, discountBp: 500 })).toBe(
      100_000,
    );
    expect(mechanicUnitPaise({ customerUnitPaise: 100_000, floorPaise: 0, discountBp: 0 })).toBe(100_000);
    expect(mechanicUnitPaise({ customerUnitPaise: 100_000, floorPaise: 0, discountBp: 99_999 })).toBe(
      100_000 - (100_000 * MECHANIC_DISCOUNT_MAX_BP) / 10_000,
    );
    expect(mechanicUnitPaise({ customerUnitPaise: 100_000, floorPaise: 0, discountBp: -50 })).toBe(100_000);
    expect(
      Number.isInteger(mechanicUnitPaise({ customerUnitPaise: 12_345, floorPaise: 0, discountBp: 333 })),
    ).toBe(true);
  });
});
