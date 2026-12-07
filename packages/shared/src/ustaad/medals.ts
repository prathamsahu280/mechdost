/**
 * Medal case, level emblems and celebration moments (Mechanic Network redesign approved by the founder 2026-11-30,
 * `docs/design/ustaad-2026-11-30`). Pure rules shared by the card repository and the web: progress comes from the
 * same facts the badge award job counts (never an invented number), metals follow the approved colours, and a moment
 * is due only for a real award or level change.
 */
import { BadgeRuleDto, type BadgeFacts } from './badges';
import type { UstaadLevel } from './codes';

export type MedalMetal = 'bronze' | 'silver' | 'gold';

/** Held-badge metal by badge kind (builder's mapping, decision 2026-11-30): level gold, speciality silver, fun bronze. */
export function medalMetal(kind: string): MedalMetal {
  if (kind === 'level') return 'gold';
  if (kind === 'speciality') return 'silver';
  return 'bronze';
}

/** Progress towards a counted badge; null for one-step badges (first post, founding) and unknown rules. */
export function badgeProgress(rule: unknown, facts: BadgeFacts): { have: number; need: number } | null {
  const parsed = BadgeRuleDto.safeParse(rule);
  if (!parsed.success) return null;
  const r = parsed.data;
  const of = (have: number, need: number) => ({ have: Math.min(Math.max(0, have), need), need });
  switch (r.kind) {
    case 'best_answers_with_tag':
      return of(facts.bestAnswersByTag[r.tag] ?? 0, r.count);
    case 'helpful_answers_in_segment':
      return of(facts.helpfulBySegment[r.segment] ?? 0, r.count);
    case 'apprentice_answers_in_week':
      return of(facts.apprenticeAnswersThisWeek, r.count);
    case 'first_post':
    case 'first_question':
    case 'first_answer':
    case 'founding':
    case 'staff_award':
      return null;
  }
}

export type EmblemKey = 'chhotu' | 'naya' | 'pakka' | 'bada' | 'master';
export type EmblemMetal = 'steel' | 'bronze' | 'silver' | 'gold' | 'enamel';

/** The approved ladder (founder 2026-11-30): Chhotu steel → Naya bronze → Pakka silver → Bada gold → Master enamel. */
export const EMBLEM_LADDER: readonly { key: EmblemKey; metal: EmblemMetal }[] = [
  { key: 'chhotu', metal: 'steel' },
  { key: 'naya', metal: 'bronze' },
  { key: 'pakka', metal: 'silver' },
  { key: 'bada', metal: 'gold' },
  { key: 'master', metal: 'enamel' },
];

/** The emblem step of a level: apprentices and members waiting for verification stand on Chhotu. */
export function emblemOf(level: UstaadLevel): { key: EmblemKey; metal: EmblemMetal; index: number } {
  const key: EmblemKey = level === 'apprentice' || level === 'ustaad_pending' ? 'chhotu' : level;
  const index = EMBLEM_LADDER.findIndex((e) => e.key === key);
  const step = EMBLEM_LADDER[index] ?? { key: 'chhotu' as const, metal: 'steel' as const };
  return { ...step, index: Math.max(0, index) };
}

export type Celebration = { kind: 'badge'; code: string } | { kind: 'level'; level: UstaadLevel };

/** How long after a real award a moment may still play on a device that has not shown it yet. */
export const CELEBRATION_WINDOW_DAYS = 14;

/** The key a device stores once a moment has played (one play per device). */
export function celebrationKey(c: Celebration): string {
  return c.kind === 'badge' ? `badge:${c.code}` : `level:${c.level}`;
}

/**
 * Moments due on this device: a level reached in the window (not Chhotu or waiting for verification), then badges
 * awarded in the window, newest first, minus those already shown here.
 */
export function celebrationsDue(
  input: {
    badges: readonly { code: string; awardedAt: string | null }[];
    level: UstaadLevel;
    levelSince: string | null;
  },
  seen: ReadonlySet<string>,
  now: Date,
): Celebration[] {
  const from = now.getTime() - CELEBRATION_WINDOW_DAYS * 86_400_000;
  const inWindow = (iso: string | null): iso is string => {
    if (!iso) return false;
    const t = Date.parse(iso);
    return Number.isFinite(t) && t >= from && t <= now.getTime();
  };
  const out: Celebration[] = [];
  if (input.level !== 'apprentice' && input.level !== 'ustaad_pending' && inWindow(input.levelSince)) {
    const c: Celebration = { kind: 'level', level: input.level };
    if (!seen.has(celebrationKey(c))) out.push(c);
  }
  const badges = input.badges
    .filter((b): b is { code: string; awardedAt: string } => inWindow(b.awardedAt))
    .sort((a, b) => Date.parse(b.awardedAt) - Date.parse(a.awardedAt));
  for (const b of badges) {
    const c: Celebration = { kind: 'badge', code: b.code };
    if (!seen.has(celebrationKey(c))) out.push(c);
  }
  return out;
}

/** Speciality step metal (founder-approved prototype 2026-11-30): Shuru bronze, Pakka silver, Mahir gold. */
export function specialityMetal(step: 'shuru' | 'pakka' | 'mahir'): MedalMetal {
  if (step === 'mahir') return 'gold';
  if (step === 'pakka') return 'silver';
  return 'bronze';
}
