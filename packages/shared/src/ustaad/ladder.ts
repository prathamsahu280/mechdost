/**
 * The five-level ladder with unlocks (founder 2026-12-08; spec 23 § 9.2). Pure: no schema, no zod, safe to import from
 * packages/db at runtime (see `answer-rule.ts` for why that matters).
 *
 * The six stored level codes stay (data and `ustaad_level_reached` history); the ladder is a view over them:
 *
 * | Code             | Step           | Shown as                         |
 * | ---------------- | -------------- | -------------------------------- |
 * | `apprentice`     | `chhotu`       | Chhotu (छोटू)                     |
 * | `ustaad_pending` | `karigar`      | Karigar, verification pending    |
 * | `naya`           | `karigar`      | Karigar (कारीगर)                   |
 * | `pakka`          | `ustaad`       | Ustaad (उस्ताद)                    |
 * | `bada`           | `bada_ustaad`  | Bada Ustaad (बड़ा उस्ताद)            |
 * | `master`         | `garage_malik` | Garage Malik (गैराज मालिक)          |
 *
 * Every unlock is an admin setting naming the lowest level code that gets it (`PERK_MIN_LEVELS`). A perk is used
 * only by a member who is verified, active, not restricted and not frozen (the cash-on-delivery rule, SR-2, SR-11).
 */
import type { UstaadLevel } from './codes';

/** Ladder order of the stored codes (same as `USTAAD_LEVELS`; repeated so the checkout bundle stays small). */
const ORDER: readonly string[] = ['apprentice', 'ustaad_pending', 'naya', 'pakka', 'bada', 'master'];

/** True when `level` is `min` or higher; unknown codes never pass. */
export function rankAtLeast(level: string, min: UstaadLevel): boolean {
  const r = ORDER.indexOf(level);
  return r >= 0 && r >= ORDER.indexOf(min);
}

export const LADDER_STEPS = ['chhotu', 'karigar', 'ustaad', 'bada_ustaad', 'garage_malik'] as const;
export type LadderStep = (typeof LADDER_STEPS)[number];

const STEP_OF: Record<UstaadLevel, LadderStep> = {
  apprentice: 'chhotu',
  ustaad_pending: 'karigar',
  naya: 'karigar',
  pakka: 'ustaad',
  bada: 'bada_ustaad',
  master: 'garage_malik',
};

/** The ladder step a stored level code shows as. */
export function ladderStep(level: UstaadLevel): LadderStep {
  return STEP_OF[level];
}

/** The level code each step is earned at (Karigar = `naya`: `ustaad_pending` is Karigar waiting for verification). */
export const STEP_LEVEL: Record<LadderStep, UstaadLevel> = {
  chhotu: 'apprentice',
  karigar: 'naya',
  ustaad: 'pakka',
  bada_ustaad: 'bada',
  garage_malik: 'master',
};

/** Values an unlock's minimum-level setting may take: Karigar … Garage Malik (Chhotu unlocks are not gated). */
export const PERK_MIN_LEVELS = ['naya', 'pakka', 'bada', 'master'] as const satisfies readonly UstaadLevel[];
export type PerkMinLevel = (typeof PERK_MIN_LEVELS)[number];

export function isPerkMinLevel(v: unknown): v is PerkMinLevel {
  return typeof v === 'string' && (PERK_MIN_LEVELS as readonly string[]).includes(v);
}

/**
 * The unlocks the ladder sheet lists, in order, with the setting that holds each one's minimum level. `ask`, `watch`
 * and `learn` are open to everyone (Chhotu). `cod` reads the checkout setting (an index 0–3 into `PERK_MIN_LEVELS`).
 */
export const LADDER_UNLOCKS = [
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
] as const;
export type LadderUnlock = (typeof LADDER_UNLOCKS)[number];

/** Ustaad-registry setting keys behind each gated unlock (`null` = fixed by the ladder or read elsewhere). */
export const UNLOCK_SETTING: Record<LadderUnlock, string | null> = {
  ask: null,
  answer: 'ustaad.perks.answer_min_level',
  apply_jobs: 'ustaad.perks.apply_jobs_min_level',
  verified_badge: null,
  teach: 'ustaad.verify.vouch_min_level',
  cod: null,
  mechanic_price: 'ustaad.perks.mechanic_price_min_level',
  /** Read by the 7-day credit eligibility (spec 20 / agent C): `ustaadPerkProblem(member, credit_min_level, now)`. */
  credit: 'ustaad.perks.credit_min_level',
  open_workshop: 'ustaad.perks.workshop_min_level',
  post_jobs: 'ustaad.perks.post_jobs_min_level',
};

export interface LadderUnlockRow {
  unlock: LadderUnlock;
  /** The level code it opens at. */
  level: UstaadLevel;
  /** False while the admin has the perk switched off (the sheet shows "coming soon", never a false promise). */
  on: boolean;
}

/** The ladder sheet's unlock rows, in order, from the current settings (unknown values fall back to the defaults). */
export function ladderUnlocks(values: {
  answer: unknown;
  applyJobs: unknown;
  teach: unknown;
  codMinIndex: number;
  codOn: boolean;
  mechanicPrice: unknown;
  mechanicPriceOn: boolean;
  credit: unknown;
  creditOn: boolean;
  openWorkshop: unknown;
  postJobs: unknown;
  memberJobsOn: boolean;
}): LadderUnlockRow[] {
  const pick = (v: unknown, def: PerkMinLevel): PerkMinLevel => (isPerkMinLevel(v) ? v : def);
  const cod = PERK_MIN_LEVELS[Math.min(Math.max(Math.trunc(values.codMinIndex), 0), 3)] ?? 'naya';
  return [
    { unlock: 'ask', level: 'apprentice', on: true },
    { unlock: 'answer', level: pick(values.answer, 'naya'), on: true },
    { unlock: 'apply_jobs', level: pick(values.applyJobs, 'naya'), on: true },
    { unlock: 'verified_badge', level: 'pakka', on: true },
    { unlock: 'teach', level: pick(values.teach, 'pakka'), on: true },
    { unlock: 'cod', level: cod, on: values.codOn },
    { unlock: 'mechanic_price', level: pick(values.mechanicPrice, 'bada'), on: values.mechanicPriceOn },
    { unlock: 'credit', level: pick(values.credit, 'bada'), on: values.creditOn },
    { unlock: 'open_workshop', level: pick(values.openWorkshop, 'master'), on: true },
    { unlock: 'post_jobs', level: pick(values.postJobs, 'master'), on: values.memberJobsOn },
  ];
}

/** What a perk check needs from `ustaad_members` (same columns as the cash-on-delivery rule). */
export interface UstaadPerkFacts {
  verificationState: string;
  status: string;
  level: string;
  restrictedMode: string;
  perksFrozenUntil: Date | null;
}

export type UstaadPerkProblem = 'not_member' | 'not_verified' | 'level_low';

/**
 * Why this member may not use a perk gated at `minLevel`, or null when they may. Order: membership → trust (verified,
 * active, not restricted, perks not frozen) → level. `ustaad_pending` never passes (it is below `naya`).
 */
export function ustaadPerkProblem(
  m: UstaadPerkFacts | null,
  minLevel: PerkMinLevel,
  now: Date,
): UstaadPerkProblem | null {
  if (!m || m.status === 'left') return 'not_member';
  const frozen = m.perksFrozenUntil !== null && m.perksFrozenUntil.getTime() > now.getTime();
  if (m.verificationState !== 'verified' || m.status !== 'active' || m.restrictedMode !== 'none' || frozen)
    return 'not_verified';
  return rankAtLeast(m.level, minLevel) ? null : 'level_low';
}

/** The gate other features read (credit, mechanic price, workshop path, member jobs): true when the perk is open. */
export function ustaadPerkEligible(m: UstaadPerkFacts | null, minLevel: PerkMinLevel, now: Date): boolean {
  return ustaadPerkProblem(m, minLevel, now) === null;
}

// ── Mechanic price on parts (spec 07 § Mechanic price; closes PENDING #27) ──────────────────────────────────────

/** Largest discount the admin may set (basis points): 30 %. */
export const MECHANIC_DISCOUNT_MAX_BP = 3000;

/**
 * The mechanic's unit price (integer paise): the customer price less `discountBp`, rounded so the discount is whole
 * paise (floored: the mechanic never gets more than the set percentage), and never below `floorPaise` — what the shop
 * is paid (the admin price rule, spec 07). A coupon or Coins on top are capped at the margin left above that price
 * (`lineDiscountHeadroom` in the checkout repo), so the line as paid never goes below what the shop is paid. Returns
 * the customer price when there is nothing to take off.
 */
export function mechanicUnitPaise(input: {
  customerUnitPaise: number;
  floorPaise: number;
  discountBp: number;
}): number {
  const { customerUnitPaise: unit, floorPaise, discountBp } = input;
  if (!Number.isSafeInteger(unit) || unit <= 0) return unit;
  const bp = Math.min(Math.max(Math.trunc(discountBp), 0), MECHANIC_DISCOUNT_MAX_BP);
  const off = Math.floor((unit * bp) / 10_000);
  const floor = Math.max(0, Math.trunc(floorPaise));
  return Math.min(unit, Math.max(unit - off, floor));
}
