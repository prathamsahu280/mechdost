/**
 * Badge rules (spec 23 § 9.3; plan task B5). Rules are typed jsonb (`ustaad_badges.rule`, `schema_version` + `kind`);
 * the level job evaluates them with facts counted in SQL and inserts awards (the partial unique index keeps one per
 * member while not revoked). An unknown or malformed rule awards nothing.
 */
import { z } from 'zod';

/** Same shape as the admin DTO (`dto/admin.ts` BadgeRuleDto, workstream G1): thresholds are `count`. */
const count = z.number().int().min(1).max(10_000);
const v1 = z.literal(1);

export const BadgeRuleDto = z.discriminatedUnion('kind', [
  z.object({
    schema_version: v1,
    kind: z.literal('best_answers_with_tag'),
    tag: z.string().min(1).max(60),
    count,
  }),
  z.object({
    schema_version: v1,
    kind: z.literal('helpful_answers_in_segment'),
    segment: z.string().min(1).max(40),
    count,
  }),
  z.object({ schema_version: v1, kind: z.literal('apprentice_answers_in_week'), count }),
  z.object({ schema_version: v1, kind: z.literal('first_post') }),
  z.object({ schema_version: v1, kind: z.literal('first_question') }),
  z.object({ schema_version: v1, kind: z.literal('first_answer') }),
  z.object({ schema_version: v1, kind: z.literal('founding') }),
  // Ustaad of the Month (2026-12-08): awarded by the pick, never by this job.
  z.object({ schema_version: v1, kind: z.literal('staff_award') }),
]);
export type BadgeRule = z.infer<typeof BadgeRuleDto>;

export interface BadgeFacts {
  posts: number;
  questions: number;
  answers: number;
  founding: boolean;
  bestAnswersByTag: Readonly<Record<string, number>>;
  helpfulBySegment: Readonly<Record<string, number>>;
  apprenticeAnswersThisWeek: number;
}

function met(r: BadgeRule, f: BadgeFacts): boolean {
  switch (r.kind) {
    case 'first_post':
      return f.posts >= 1;
    case 'first_question':
      return f.questions >= 1;
    case 'first_answer':
      return f.answers >= 1;
    case 'founding':
      return f.founding;
    case 'staff_award':
      return false;
    case 'best_answers_with_tag':
      return (f.bestAnswersByTag[r.tag] ?? 0) >= r.count;
    case 'helpful_answers_in_segment':
      return (f.helpfulBySegment[r.segment] ?? 0) >= r.count;
    case 'apprentice_answers_in_week':
      return f.apprenticeAnswersThisWeek >= r.count;
  }
}

/** Codes of badges whose rule is met and that the member does not hold yet. */
export function badgesToAward(
  badges: readonly { code: string; rule: unknown }[],
  facts: BadgeFacts,
  held: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  for (const b of badges) {
    if (held.has(b.code)) continue;
    const parsed = BadgeRuleDto.safeParse(b.rule);
    if (parsed.success && met(parsed.data, facts)) out.push(b.code);
  }
  return out;
}

/** Speciality step thresholds (spec 23 § 9.3; settings `ustaad.badges.speciality_*`). */
export interface SpecialityThresholds {
  /** Best answers in the speciality's code for Pakka. */
  pakkaBest: number;
  /** Best answers in the code for Mahir … */
  mahirBest: number;
  /** … from at least this many distinct askers. */
  mahirAskers: number;
}

export const SPECIALITY_DEFAULTS: SpecialityThresholds = { pakkaBest: 10, mahirBest: 40, mahirAskers: 20 };

const STEP_RANK = { shuru: 0, pakka: 1, mahir: 2 } as const;
export type SpecialityStep = keyof typeof STEP_RANK;

/**
 * The step a declared speciality has earned: `shuru` (declared) → `pakka` → `mahir`. Counts are the member's visible
 * best answers on questions whose work or vehicle code is the speciality's code, and their distinct askers. A step is
 * never taken away by this rule (a removed answer does not demote; staff revoke by hand).
 */
export function specialityStepFor(
  current: SpecialityStep,
  facts: { best: number; askers: number },
  t: SpecialityThresholds,
): SpecialityStep {
  const earned: SpecialityStep =
    facts.best >= t.mahirBest && facts.askers >= t.mahirAskers
      ? 'mahir'
      : facts.best >= t.pakkaBest
        ? 'pakka'
        : 'shuru';
  return STEP_RANK[earned] > STEP_RANK[current] ? earned : current;
}
