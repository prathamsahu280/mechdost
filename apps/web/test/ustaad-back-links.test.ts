import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { BACK_PARENTS } from '../src/lib/ustaad/back-parents';

/**
 * Source guard (founder 2026-12-01: "no back button to directly go back"): every network sub-page reached from Me or a
 * list renders `PageBackLink` (a real link to the parent, not history.back) above its heading.
 * `/ustaad/me/verify` and `/ustaad/notifications` only redirect, and the question and job screens carry their own
 * back link inside the component (exactly one each), so they are not listed.
 */
const PAGES_WITH_BACK_LINK = [
  'me/posts',
  'me/reactions',
  'me/standing',
  'me/location',
  'saved',
  'network',
  'p/[id]',
  'area',
  'learn',
  'join',
  'jobs/new',
  'u/[handle]',
  'tags/[slug]',
  'discover',
  'ask/new',
];

describe('network sub-pages have a back link', () => {
  it.each(PAGES_WITH_BACK_LINK)('/ustaad/%s renders PageBackLink to a known parent', (p) => {
    const src = readFileSync(join(__dirname, '../src/app/[locale]/ustaad', p, 'page.tsx'), 'utf8');
    const m = /<PageBackLink to="(\w+)" page="[a-z_]+"( framed=\{false\})? \/>/.exec(src);
    expect(m, p).not.toBeNull();
    expect(Object.keys(BACK_PARENTS)).toContain(m?.[1]);
  });

  it('every parent has a label in English and Hindi', () => {
    for (const k of Object.keys(BACK_PARENTS)) {
      const label = (d: typeof en, key: string) => (d.ustaad.back as Record<string, string>)[key];
      expect(label(en, k)).toBeTruthy();
      expect(label(hi, k)).toBeTruthy();
    }
  });
});
