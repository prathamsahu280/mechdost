import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canAnswerQuestions } from '@mechdost/shared/ustaad/dto/members';

/**
 * One rule for who may answer ("Ustaad always; apprentice only while `ustaad.qa.apprentice_can_answer` is on"):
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

  it('pins both values of the setting', () => {
    expect(canAnswerQuestions('ustaad', false)).toBe(true);
    expect(canAnswerQuestions('ustaad', true)).toBe(true);
    expect(canAnswerQuestions('apprentice', false)).toBe(false);
    expect(canAnswerQuestions('apprentice', true)).toBe(true);
  });
});
