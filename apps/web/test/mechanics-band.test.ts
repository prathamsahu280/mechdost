import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { HOME_SECTIONS } from '@mechdost/shared/site-layout';
import { INLINE_SCRIPT_HASHES } from '@/lib/csp';
import { SIGNED_IN_HINT, SIGNED_IN_INIT_SCRIPT } from '@/lib/signed-in-hint';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');
const band = src('components/home/mechanics-band.tsx');
const card = src('components/home/mechanics-member-card.tsx');

/** Runs the pre-paint script against a tiny stand-in document and says whether it marked `<html>`. */
function marks(cookie: string): boolean {
  const attrs = new Set<string>();
  const document = { cookie, documentElement: { setAttribute: (n: string) => attrs.add(n) } };
  runInNewContext(SIGNED_IN_INIT_SCRIPT, { document });
  return attrs.has('data-signed-in');
}

// Founder 2026-11-30: promote the Mechanic Network on the home page, to signed-out visitors and to mechanics.
describe('"For mechanics" home band', () => {
  it('is a home section the admin can move or hide, right after the audiences band', () => {
    expect(HOME_SECTIONS.indexOf('mechanics')).toBe(HOME_SECTIONS.indexOf('audiences') + 1);
    expect(src('app/[locale]/page.tsx')).toMatch(/mechanics: <MechanicsBand \/>/);
    expect(en.portal.section_mechanics).toBeTruthy();
    expect(hi.portal.section_mechanics).toMatch(/[ऀ-ॿ]/);
  });

  it('signed out: one primary action to the mechanic application, plus how it works, with click ids', () => {
    expect(band).toContain('href="/partners/apply/mechanic"');
    expect(band).toContain('data-track="home_mechanics_join"');
    expect(band).toContain('href="/mechanics"');
    expect(band).toContain('data-track="home_mechanics_how"');
    expect(band.match(/ bg-accent-button /g)).toHaveLength(1); // one primary action
  });

  it('members get "Open Mechanic Network"; non-members (customers) get nothing; demo shows nothing', () => {
    expect(card).toContain('data-track="home_mechanics_open"');
    expect(card).toMatch(/if \(!signedIn \|\| !member\) return null;/);
    expect(card).toMatch(/DATA_MODE !== 'api'\) return;/);
    expect(card).toMatch(/izzat > 0/); // no "0 Izzat"
  });

  it('the right version paints first: pitch hidden for signed-in, member card hidden for signed-out', () => {
    expect(band).toContain('className="mn-out');
    expect(band).toContain('className="mn-in"');
    const css = src('app/[locale]/globals.css');
    expect(css).toMatch(
      /html\[data-signed-in\] \.mn-out,\s*html:not\(\[data-signed-in\]\) \.mn-in \{\s*display: none;/,
    );
    expect(marks(`a=1; ${SIGNED_IN_HINT}=1`)).toBe(true);
    expect(marks('a=1')).toBe(false);
    expect(marks(`${SIGNED_IN_HINT}=`)).toBe(false);
  });

  it('every pre-paint script in the root layout head is allowed by hash under a nonce policy', () => {
    const layout = src('app/[locale]/layout.tsx');
    const used = [...layout.matchAll(/__html: ([A-Z_]+_SCRIPT) \}/g)].map((m) => m[1]);
    expect(used).toEqual(expect.arrayContaining(['SIGNED_IN_INIT_SCRIPT', 'CONSENT_INIT_SCRIPT']));
    const hash = `'sha256-${createHash('sha256').update(SIGNED_IN_INIT_SCRIPT).digest('base64')}'`;
    expect(INLINE_SCRIPT_HASHES).toContain(hash);
    // One more: the end of the first order offer sits in the strip, not in the head (csp.test.ts).
    expect(INLINE_SCRIPT_HASHES).toHaveLength(used.length + 1);
  });

  it('has copy in English and Devanagari', () => {
    for (const key of ['title', 'lead', 'b1Title', 'b2Title', 'b3Title', 'join', 'how', 'open'] as const) {
      expect(en.home.mechanicsBand[key]).toBeTruthy();
      expect(hi.home.mechanicsBand[key]).toMatch(/[ऀ-ॿ]/);
    }
  });
});
