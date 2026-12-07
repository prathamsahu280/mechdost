import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canAnswerQuestions } from '@mechdost/shared/ustaad/answer-rule';

/**
 * One rule for who may answer (verified, at or above `ustaad.perks.answer_min_level`, or below it while
 * `ustaad.qa.apprentice_can_answer` is on):
 * `canAnswerQuestions` in the shared package. `repo/ustaad/qa.ts` must call it, not keep its own copy.
 */
describe('qa.ts uses the shared answer rule', () => {
  const source = readFileSync(new URL('../src/repo/ustaad/qa.ts', import.meta.url), 'utf8');

  it('has no inline copy of the rule', () => {
    // (the other `track === 'ustaad'` use, Izzat counting, is a different rule)
    expect(source).not.toMatch(/'ustaad'\s*(&&|\|\|)\s*s\[/);
    expect(source).not.toMatch(/apprentice_can_answer'\]\s*[!=]==\s*true\s*\)?\s*\n?\s*throw/);
    expect(source).toContain('canAnswerQuestions(');
  });

  it('pins both values of the setting (founder 2026-12-08: verified Karigar and up; never unverified)', () => {
    const rule = (apprenticeCanAnswer: boolean) => ({ minLevel: 'naya' as const, apprenticeCanAnswer });
    const karigar = { level: 'naya', verificationState: 'verified' };
    const chhotu = { level: 'apprentice', verificationState: 'verified' };
    expect(canAnswerQuestions(karigar, rule(false))).toBe(true);
    expect(canAnswerQuestions(karigar, rule(true))).toBe(true);
    expect(canAnswerQuestions(chhotu, rule(false))).toBe(false);
    expect(canAnswerQuestions(chhotu, rule(true))).toBe(true);
    expect(canAnswerQuestions({ level: 'ustaad_pending', verificationState: 'pending' }, rule(true))).toBe(
      false,
    );
  });
});
