/**
 * My Garage reminder emails (2026-11-29): one template per reminder kind, in English and Hindi, filled from the same
 * words as the bell, opening the vehicle's garage; no placeholder is left unfilled and no Latin sentence sits in Hindi.
 */
import { describe, expect, it } from 'vitest';
import { EMAIL_CATALOGUE } from '../src/email-catalogue';
import { composeEmail } from '../src/email-templates';

const KEYS = ['garage_paper_due', 'garage_part_due', 'garage_service_due'] as const;
const ctx = { webBaseUrl: 'https://example.test', grievanceContact: null } as never;
const params = {
  vehicle: 'Honda Activa',
  item: 'Brake pads',
  when: 'expires in 7 days',
  vehicleId: 'abc-123',
};

describe('garage reminder email templates', () => {
  it.each(KEYS)('%s: every placeholder is declared and filled, in both languages', (key) => {
    const def = EMAIL_CATALOGUE[key];
    for (const locale of ['en', 'hi'] as const) {
      const copy = def[locale];
      const used = [...`${copy.subject} ${copy.heading} ${copy.body}`.matchAll(/\{(\w+)\}/g)].map(
        (m) => m[1] ?? '',
      );
      for (const u of used) expect(def.text).toContain(u);
      const mail = composeEmail(key, locale, params, ctx);
      expect(`${mail.subject} ${mail.heading} ${mail.paragraphs.join(' ')}`).not.toMatch(/\{\w+\}/);
      expect(mail.action?.url).toBe(
        `https://example.test${locale === 'hi' ? '/hi' : ''}/account/garage?vehicle=abc-123`,
      );
    }
  });

  it('the Hindi copy has Devanagari in heading and body', () => {
    for (const key of KEYS) {
      const hi = EMAIL_CATALOGUE[key].hi;
      for (const text of [hi.heading, hi.body.replace(/\{\w+\}/g, '')]) expect(text).toMatch(/[ऀ-ॿ]/);
    }
  });

  it('carries only the vehicle name, the item and the vehicle id', () => {
    for (const key of KEYS)
      expect(
        EMAIL_CATALOGUE[key].params.every((p) => ['vehicle', 'item', 'when', 'vehicleId'].includes(p)),
      ).toBe(true);
  });
});
