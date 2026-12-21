import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

// Kept from the deleted audit-batch-1a source guards: the hint under the first ticked product is announced as text, so
// it must be real words with no ellipsis ("Pick one more to compare" must not trail off).
describe('compare hint wording', () => {
  it.each([
    ['en', en],
    ['hi', hi],
  ] as const)('%s has the hint wording without an ellipsis', (_l, bundle) => {
    const hint = bundle.compare.hint;
    expect(hint).toBeTruthy();
    expect(hint).not.toMatch(/\.\.\.|…/);
  });
});
