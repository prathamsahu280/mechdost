import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { UsefulStateResponse } from '@mechdost/shared/ustaad/dto/responses';

/**
 * Founder 2026-11-30: a Kaam ka on someone else's post earns its author Izzat. The float says "+1 Izzat to <author>"
 * only when the server confirms points were given (`izzat` in the response); otherwise "+1 kaam ka for <author>".
 */
const card = readFileSync(
  join(__dirname, '..', 'src', 'components', 'ustaad', 'feed', 'post-card.tsx'),
  'utf8',
);

describe('Kaam ka float on a post', () => {
  it('the response carries the points; old servers without the field read as 0', () => {
    expect(UsefulStateResponse.parse({ useful: true, usefulCount: 3, izzat: 1 }).izzat).toBe(1);
    expect(UsefulStateResponse.parse({ useful: true, usefulCount: 3 }).izzat).toBe(0);
  });

  it('is shown after the API answers (never before), with Izzat text only when points were given', () => {
    const react = card.slice(card.indexOf('async function react'), card.indexOf('const like = () =>'));
    const setAt = react.indexOf('setFloatUseful(');
    expect(setAt).toBeGreaterThan(react.indexOf('if (!r.ok)'));
    expect(react).toContain('izzat = u.data.izzat');
    expect(card).toMatch(
      /floatUseful\.izzat > 0\s*\?\s*t\('usefulFloatIzzat', \{ name: author, points: floatUseful\.izzat \}\)\s*:\s*t\('usefulFloat', \{ name: author \}\)/,
    );
  });

  it('has both texts in English and Hindi with the same placeholders', () => {
    for (const bundle of [en, hi]) {
      const feed = bundle.ustaad.feed as Record<string, string>;
      expect(feed.usefulFloatIzzat).toMatch(/\{points\}/);
      expect(feed.usefulFloatIzzat).toMatch(/\{name\}/);
      expect(feed.usefulFloat).toMatch(/\{name\}/);
    }
    expect(hi.ustaad.feed.usefulFloatIzzat).toMatch(/इज़्ज़त/);
  });
});
