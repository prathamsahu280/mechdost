/**
 * "Verified since {year}" (decision 2026-12-03, research idea 7): the finder card chip and the workshop page eyebrow
 * show the year MechDost verified the location when the API sends one, else the plain "Location checked" as before.
 * The year goes in as a string: a number argument would be grouped by Intl ("2,026").
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { PublicWorkshopDto } from '@mechdost/shared/service-api';

const root = join(__dirname, '..', '..', '..');
const msgs = (l: 'en' | 'hi') =>
  JSON.parse(readFileSync(join(root, `packages/shared/src/i18n/${l}.json`), 'utf8')) as {
    finder: Record<string, string>;
  };
const say = (l: 'en' | 'hi', key: string, year: string) =>
  createTranslator({ locale: l, messages: { finder: msgs(l).finder }, namespace: 'finder' })(key, { year });
const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('Verified since chip', () => {
  it('reads naturally in English and Hindi, with the year never grouped', () => {
    expect(say('en', 'verifiedSince', '2026')).toBe('Verified since 2026');
    expect(say('hi', 'verifiedSince', '2026')).toBe('2026 से सत्यापित');
    expect(say('en', 'verifiedSinceBy', '2026')).toBe('Verified by MechDost since 2026');
    expect(say('hi', 'verifiedSinceBy', '2026')).toBe('2026 से MechDost द्वारा सत्यापित');
  });

  it('the card and the page show the year only when the API sends one, as a string', () => {
    const card = src('components/workshops/workshop-finder-api.tsx');
    expect(card).toContain(
      "ws.verifiedSinceYear ? t('verifiedSince', { year: String(ws.verifiedSinceYear) }) : t('checked')",
    );
    const page = src('components/workshops/workshop-profile-api.tsx');
    expect(page).toMatch(
      /w\.verifiedSinceYear\s*\?\s*f\('verifiedSinceBy', \{ year: String\(w\.verifiedSinceYear\) \}\)/,
    );
  });

  it('an older API answer without the field still parses (no chip)', () => {
    const base = {
      id: 'w',
      slug: 'w',
      name: 'W',
      area: 'A',
      address: 'B',
      pincode: '492001',
      lat: 21.25,
      lng: 81.63,
      distanceKm: 0,
      vehicleTypes: ['2W'],
      evBasic: false,
      pickup: false,
      hours: { open: '09:00', close: '19:00', days: [1] },
      ratingAvg: null,
      ratingCount: 0,
      gstRegistered: false,
      home: null,
      services: [],
    };
    expect(PublicWorkshopDto.parse(base).verifiedSinceYear).toBeUndefined();
    expect(PublicWorkshopDto.parse({ ...base, verifiedSinceYear: 2026 }).verifiedSinceYear).toBe(2026);
  });
});
