/**
 * What no text written by the model may hold (security review 2026-12-27): anything WhatsApp would make a link, in invite
 * answers, follow-ups and button labels alike.
 */
import { describe, expect, it } from 'vitest';
import { generatedTextProblem } from '../src/assistant/invite-reply';

const check = (text: string) => generatedTextProblem(text, { numbers: new Set(), money: false });

describe('links in generated text', () => {
  it.each([
    ['a bare domain', 'Visit cheapparts.xyz today'],
    ['an unknown ending with a path', 'see example.shop/x'],
    ['a zero-width character', 'see exa\u200Bmple.com/x'],
    ['an ideographic full stop', 'see example\u3002com'],
    ['a full-width dot', 'see example\uFF0Eshop'],
    ['a button label', 'Open mech.deals'],
    ['an address sign', 'likho help@parts'],
    ['a missed space, refused though WhatsApp may not link it', 'ok.please'],
  ])('refuses %s', (_label, text) => {
    expect(check(text)).toBe('link');
  });

  it.each([
    'Koi madad chahiye to yahin likhiye.',
    'Form abhi baaki hai... jab time mile bhar lijiye.',
    'Form abhi baaki hai\u2026',
    'कोई सवाल हो तो यहीं लिखिए। हम मदद करेंगे।',
    'ज़रूर, फ़ॉर्म भरिए \u{1F468}\u200D\u{1F527}',
    'Parts, e.g. a clutch plate, a.m. or later.',
    'Joining is free, koi paisa nahi lagta.',
    'जुड़ना मुफ़्त है, कोई पैसा नहीं लगता।',
  ])('lets a normal sentence pass: %s', (text) => {
    expect(check(text)).toBeNull();
  });

  it('still refuses a promise of earnings', () => {
    for (const text of ['Judkar kamaaiye.', 'kamai badhegi', 'कमाई होगी'])
      expect(check(text)).toBe('earnings');
  });
});
