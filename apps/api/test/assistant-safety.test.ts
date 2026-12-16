import { describe, expect, it } from 'vitest';
import { safetyCaveats, safetyLine } from '../src/assistant/safety';

const EN = "If it feels unsafe, please don't drive it. Have a mechanic check it first.";
const HI = 'अगर गाड़ी असुरक्षित लगे, तो उसे न चलाएँ। पहले मैकेनिक से जाँच करवाएँ।';
const HG = 'Agar gaadi unsafe lage to use mat chalaiye. Pehle mechanic se check karwa lijiye.';

describe('the fixed safety line (locale files)', () => {
  it('says the same in the three languages', () => {
    expect(safetyLine('en')).toBe(EN);
    expect(safetyLine('hi')).toBe(HI);
    expect(safetyLine('hinglish')).toBe(HG);
  });
});

describe('safetyCaveats: a clean warning stays as written; a warning with a claim becomes the one fixed line (review 2026-12-17)', () => {
  it.each([
    ['Brake pads Rs 1,200 are available, a mechanic can fit them, delivery in 1 day', 'en'],
    ['Brake pads ₹1,200 in stock. We deliver in 1 day. A mechanic can fit them.', 'en'],
    ['Brake pad Rs 1,200 mein available hai, mechanic fit kar dega, delivery 1 din mein.', 'hinglish'],
    ['ब्रेक पैड ₹1,200 में उपलब्ध हैं, मैकेनिक लगा देगा, डिलीवरी 1 दिन में।', 'hi'],
    ['Exide Xplore battery is available to order and costs Rs 3,980.', 'en'],
    ['a mechanic can fit them', 'en'],
    ['Spill and leak proof battery, Rs 4,321, available to order.', 'en'],
    ['Exide Rs 4,321 is available; ISI safety certified.', 'en'],
    ['fire-resistant, smoke-free exhaust, Rs 450, available', 'en'],
    ['Leak proof battery Rs 4,321 order ke liye available hai.', 'hinglish'],
    ['सुरक्षा प्रमाणित बैटरी ₹4,321 में उपलब्ध है।', 'hi'],
    ['', 'en'],
  ] as const)('"%s" holds no warning: nothing', (text, style) => {
    expect(safetyCaveats(text, style)).toBe('');
  });

  it.each([
    // The reviewer's inputs: no lost warning, no broken sentence, no stray commas.
    ['Brake soft ho to gaadi mat chalao aur pads Rs 1200 mein available hain', 'hinglish', HG],
    ['If it smells of smoke, stop using it and delivery in 2 days.', 'en', EN],
    [
      'Brake pads Rs 1,200 are available, but if they feel soft stop within 2 km and see a mechanic.',
      'en',
      EN,
    ],
    ['If the brakes feel soft, stop driving and see a mechanic, pads cost 1200 rupees.', 'en', EN],
    ['ब्रेक पैड ₹1,200 में उपलब्ध हैं, अगर ब्रेक कमजोर लगे तो गाड़ी मत चलाइए।', 'hi', HI],
    ['अगर ब्रेक कमजोर लगे तो गाड़ी मत चलाइए, पैड 1200 रुपये के हैं।', 'hi', HI],
  ] as const)('"%s" gets the one fixed line', (text, style, line) => {
    const out = safetyCaveats(text, style);
    expect(out).toBe(line);
    expect(out).not.toMatch(/,,|,\s*\./u);
  });

  it.each([
    ['The battery is leaking.'],
    ['It is smoking.'],
    ['If you see smoke or smell sulphur, move away.'],
    ['Danger: do not open the cap.'],
    ['तुरंत रुकिए।'],
    ['ब्रेक फेल हो तो तुरंत रुकें।'],
    ['यह खतरनाक है।'],
    ['A leak proof battery that is leaking is dangerous.'],
    ['Battery se dhuan nikle to turant ruko.'],
    ['If the brakes feel soft, stop driving and see a mechanic.'],
    ['Stop within 2 km if the brake feels soft.'],
    ['Do not drive more than 5 km on a flat tyre, it is unsafe.'],
    ['अगर ब्रेक कमजोर लगे तो गाड़ी मत चलाइए और मैकेनिक से मिलिए।'],
    ['Agar brake soft lage to gaadi mat chalao aur mechanic se dikhao.'],
  ])('a warning with no claim is kept exactly: %s', (text) => {
    expect(safetyCaveats(text, 'en')).toBe(text);
  });

  it('a kept warning and a claim sentence: only the kept warning (never also the fixed line)', () => {
    expect(
      safetyCaveats(
        'If the brakes feel soft, stop driving and see a mechanic. Brake pads Rs 1,200 are available, but stop driving if smoke appears and delivery in 1 day.',
        'en',
      ),
    ).toBe('If the brakes feel soft, stop driving and see a mechanic.');
  });

  it('two clean warnings are both kept', () => {
    expect(
      safetyCaveats('Do not drive it. If it smells of smoke, stop using it. Pads are Rs 1,200.', 'en'),
    ).toBe('Do not drive it. If it smells of smoke, stop using it.');
  });
});
