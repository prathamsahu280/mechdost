import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { PromotionPreview } from '../src/components/portal/admin-ustaad/promotion-targeting';
import { RECAPTCHA_HOST_CLASS, RecaptchaNotice } from '../src/components/auth/recaptcha-notice';
import { bodyFromForm, promotionTargetingForm, splitIds } from '../src/lib/admin-ustaad-tables';
import { TABLES } from '../src/lib/admin-ustaad-tables-config';

/**
 * Mechanic Network batch G5 (2026-11-29): SIM-LEAD-8 (reCAPTCHA notice replaces the badge), SIM-G15 (promotion
 * targeting and card preview), SIM-B9 label and SIM-G14 / SIM-B12 texts exist in both languages.
 */
const render = (locale: 'en' | 'hi', node: () => ReturnType<typeof createElement>) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      children: node(),
    }),
  );

describe('SIM-LEAD-8 reCAPTCHA', () => {
  it("shows Google's required sentence with both links, in English and Hindi", () => {
    const e = render('en', () => createElement(RecaptchaNotice));
    expect(e).toContain('This site is protected by reCAPTCHA and the Google');
    expect(e).toContain('href="https://policies.google.com/privacy"');
    expect(e).toContain('href="https://policies.google.com/terms"');
    expect(e).toContain('Privacy Policy</a>');
    expect(e).toContain('Terms of Service</a>');
    expect(e).toContain('apply.');
    const h = render('hi', () => createElement(RecaptchaNotice));
    expect(h).toContain('reCAPTCHA');
    expect(h).toContain('href="https://policies.google.com/privacy"');
    expect(h).toContain('href="https://policies.google.com/terms"');
    expect(h).toMatch(/[ऀ-ॿ]/);
  });

  it('hides the badge and gives its host no height', () => {
    expect(RECAPTCHA_HOST_CLASS).toContain('[&_.grecaptcha-badge]:invisible');
    expect(RECAPTCHA_HOST_CLASS).toContain('h-0');
  });
});

describe('SIM-G15 promotion targeting', () => {
  it('splits and joins the picks, without blanks or repeats', () => {
    expect(splitIds(' a, b ,,a')).toEqual(['a', 'b']);
    expect(splitIds(undefined)).toEqual([]);
    expect(promotionTargetingForm({ cityIds: ['c1', 'c2'], segmentCodes: ['ev'] })).toEqual({
      cityIds: 'c1,c2',
      segmentCodes: 'ev',
    });
    expect(promotionTargetingForm(null)).toEqual({ cityIds: '', segmentCodes: '' });
  });

  it('saves the form picks, and keeps the row when the form never showed them', () => {
    const form = {
      slot: 'feed',
      titleEn: 'T',
      titleHi: 'ट',
      bodyEn: '',
      bodyHi: '',
      target: 'url_internal',
      targetId: '/shop',
      startsAt: '2026-12-01T10:00',
      endsAt: '2026-12-02T10:00',
      cityIds: 'c1',
      segmentCodes: 'two_wheeler,ev',
    };
    const picked = bodyFromForm('promotions', TABLES.promotions.fields, form, {
      cityIds: ['old'],
      segmentCodes: ['car_suv'],
    });
    expect(picked.cityIds).toEqual(['c1']);
    expect(picked.segmentCodes).toEqual(['two_wheeler', 'ev']);
    const { cityIds: _c, segmentCodes: _s, ...plain } = form;
    const kept = bodyFromForm('promotions', TABLES.promotions.fields, plain, {
      cityIds: ['old'],
      segmentCodes: ['car_suv'],
    });
    expect(kept.cityIds).toEqual(['old']);
    expect(kept.segmentCodes).toEqual(['car_suv']);
    // Ticking nothing means everyone.
    const all = bodyFromForm('promotions', TABLES.promotions.fields, {
      ...form,
      cityIds: '',
      segmentCodes: '',
    });
    expect(all.cityIds).toEqual([]);
    expect(all.segmentCodes).toEqual([]);
  });

  it('previews the card in both languages with the locked Sponsored label, as the member will see it', () => {
    const html = render('en', () =>
      createElement(PromotionPreview, {
        form: {
          titleEn: 'Free battery check',
          titleHi: 'मुफ़्त बैटरी जाँच',
          bodyEn: 'This week',
          bodyHi: 'इस हफ़्ते',
        },
      }),
    );
    expect(html).toContain('Sponsored');
    expect(html).toContain('प्रायोजित');
    expect(html).toContain('Free battery check');
    expect(html).toContain('मुफ़्त बैटरी जाँच');
    expect(html).toContain('lang="en"');
    expect(html).toContain('lang="hi"');
    const empty = render('en', () => createElement(PromotionPreview, { form: {} }));
    expect(empty).toContain('Type the title to see the card.');
    expect(empty).not.toContain('Sponsored');
  });
});

describe('texts of the G5 batch exist in both languages', () => {
  const keys = [
    'td_find',
    'td_find_hint',
    'td_search_btn',
    'td_none',
    'td_pick',
    'td_change',
    'td_found',
    'ms_title',
    'ms_total',
    'ms_today',
    'ms_7d',
    'ms_30d',
    'ms_active',
    'q_reporters',
  ];
  it.each(keys)('ustaad.console.%s', (k) => {
    const e = (en as unknown as { ustaad: { console: Record<string, string> } }).ustaad.console[k];
    const h = (hi as unknown as { ustaad: { console: Record<string, string> } }).ustaad.console[k];
    expect(e).toBeTruthy();
    expect(h).toMatch(/[ऀ-ॿ]/);
  });
});
