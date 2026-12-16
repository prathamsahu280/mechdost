import { describe, expect, it } from 'vitest';
import { safetyCaveats } from '../src/assistant/safety';

describe('safetyCaveats: only a genuine warning is kept, never a price, stock or delivery claim (review 2026-12-17)', () => {
  it.each([
    ['Brake pads Rs 1,200 are available, a mechanic can fit them, delivery in 1 day'],
    ['Brake pads ₹1,200 in stock. We deliver in 1 day. A mechanic can fit them.'],
    ['Brake pad Rs 1,200 mein available hai, mechanic fit kar dega, delivery 1 din mein.'],
    ['ब्रेक पैड ₹1,200 में उपलब्ध हैं, मैकेनिक लगा देगा, डिलीवरी 1 दिन में।'],
    ['Exide Xplore battery is available to order and costs Rs 3,980.'],
    [''],
  ])('"%s" has no warning', (text) => {
    expect(safetyCaveats(text)).toBe('');
  });

  it.each([
    [
      'If the brakes feel soft, stop driving and see a mechanic. Brake pads Rs 1,200 are available.',
      'If the brakes feel soft, stop driving and see a mechanic.',
    ],
    [
      'Brake pads Rs 1,200 are available, but if they feel soft stop within 2 km and see a mechanic.',
      'If they feel soft stop within 2 km and see a mechanic.',
    ],
    ['Stop within 2 km if the brake feels soft.', 'Stop within 2 km if the brake feels soft.'],
    [
      'Do not drive more than 5 km on a flat tyre, it is unsafe. Tyres Rs 2,400 are available, delivery in 1 day.',
      'Do not drive more than 5 km on a flat tyre, it is unsafe.',
    ],
    [
      'ब्रेक पैड ₹1,200 में उपलब्ध हैं, अगर ब्रेक कमजोर लगे तो गाड़ी मत चलाइए और मैकेनिक से मिलिए।',
      'अगर ब्रेक कमजोर लगे तो गाड़ी मत चलाइए और मैकेनिक से मिलिए।',
    ],
    [
      'Brake pad Rs 1,200 mein available hai, agar brake soft lage to gaadi mat chalao aur mechanic se dikhao.',
      'Agar brake soft lage to gaadi mat chalao aur mechanic se dikhao.',
    ],
  ])('keeps the warning of "%s"', (text, kept) => {
    expect(safetyCaveats(text)).toBe(kept);
  });
});
