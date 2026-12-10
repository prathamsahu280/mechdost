/**
 * Roadside copy when the responder is an individual mechanic (founder 2026-12-10): no customer, staff or mechanic text
 * that can name the responder may say "workshop" (or "वर्कशॉप"). The responder's own name is a placeholder
 * (`{workshopName}` is only the parameter's name, never shown). Texts that are about workshops by nature (the workshop
 * opt-in form, the workshop-only error, the admin city settings, the kind label "Workshop" in the dispatch list, the
 * public intro that offers "a mechanic or workshop") are listed and kept.
 */
import { describe, expect, it } from 'vitest';
import { EMAIL_CATALOGUE } from '../src/email-catalogue';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';

const WORD = /workshop|वर्कशॉप/i;
const placeholders = (s: string) => s.replace(/\{[A-Za-z]+\}/g, '');

/** Roadside keys that are about workshops on purpose (the screens that show them never name a mechanic responder). */
const WORKSHOP_BY_NATURE = new Set([
  'lead',
  'err_WORKSHOP_NOT_ELIGIBLE',
  'set_maxBill',
  'admin_kindWorkshop',
  // Shown while staff look for anyone (2026-12-10, open all of Chhattisgarh): names both, "a mechanic or workshop".
  'statusHint_requested',
]);

describe('roadside copy for a mechanic responder', () => {
  for (const [lang, bundle] of [
    ['en', en],
    ['hi', hi],
  ] as const) {
    it(`${lang}: roadside strings never say workshop, except the workshop-only ones`, () => {
      const hits = Object.entries(bundle.roadside)
        .filter(([k, v]) => typeof v === 'string' && !WORKSHOP_BY_NATURE.has(k) && WORD.test(placeholders(v)))
        .map(([k]) => k);
      expect(hits).toEqual([]);
    });

    it(`${lang}: bell and push texts for roadside never say workshop`, () => {
      const notify = bundle.notify as Record<string, { title: string; body: string }>;
      const hits = Object.entries(notify)
        .filter(([k]) => /^(rsa_|staff_rsa_cash)/.test(k))
        .filter(([, v]) => WORD.test(placeholders(`${v.title} ${v.body}`)))
        .map(([k]) => k);
      expect(hits).toEqual([]);
    });

    it(`${lang}: roadside emails never say workshop`, () => {
      const hits = Object.entries(EMAIL_CATALOGUE)
        .filter(([k]) => k.startsWith('rsa_'))
        .filter(([, def]) => {
          const copy = def[lang];
          return WORD.test(placeholders(`${copy.subject} ${copy.heading} ${copy.body} ${copy.button ?? ''}`));
        })
        .map(([k]) => k);
      expect(hits).toEqual([]);
    });
  }
});
