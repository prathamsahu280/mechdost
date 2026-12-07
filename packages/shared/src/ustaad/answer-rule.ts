import type { UstaadLevel } from './codes';
import { rankAtLeast } from './ladder';

/**
 * Who may answer network questions (spec 23 § 9.2, founder 2026-12-08: "Karigar needs an approved verification before
 * answering"): a **verified** member at or above `ustaad.perks.answer_min_level` (default `naya` = Karigar). The admin
 * setting `ustaad.qa.apprentice_can_answer` lets verified members below that level answer too; nobody unverified ever
 * answers (an `ustaad_pending` Karigar waits for the verification). One rule for the API gate, the repo and
 * `/ustaad/me` (`canAnswer`).
 *
 * Kept in a schema-free module on purpose (bug 2026-11-29): the db repo imports it at runtime, and importing it from
 * the DTO file created the zod schemas before `@hono/zod-openapi` extended zod, so every API test failed to load with
 * "JoinDto.openapi is not a function". Never import DTO modules from packages/db at runtime.
 */
export function canAnswerQuestions(
  member: { level: string; verificationState: string },
  rule: { minLevel: UstaadLevel; apprenticeCanAnswer: boolean },
): boolean {
  if (member.verificationState !== 'verified') return false;
  if (rule.apprenticeCanAnswer) return true;
  return rankAtLeast(member.level, rule.minLevel);
}

/** Setting keys the answer rule reads (one read per request). */
export const ANSWER_RULE_KEYS = ['ustaad.qa.apprentice_can_answer', 'ustaad.perks.answer_min_level'] as const;

/** The rule from the setting values read with `ANSWER_RULE_KEYS` (an unknown level falls back to Karigar). */
export function answerRuleOf(values: Readonly<Record<string, unknown>>): {
  minLevel: UstaadLevel;
  apprenticeCanAnswer: boolean;
} {
  const v = values['ustaad.perks.answer_min_level'];
  const minLevel: UstaadLevel = v === 'pakka' || v === 'bada' || v === 'master' ? v : 'naya';
  return { minLevel, apprenticeCanAnswer: values['ustaad.qa.apprentice_can_answer'] === true };
}
