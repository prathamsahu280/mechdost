import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

// Founder 2026-12-18 ("fix them all"): the sign-in walls on /quotes/new, /roadside and /garage showed only "Sign in".
// A guest now sees a short factual "what you will need" list above the (still single, primary) sign-in button, and the
// Mechanic Network preview says it is an example with neutral names.
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const WALLS = [
  {
    ns: 'roadside',
    keys: ['needsTitle', 'needs1', 'needs2', 'needs3', 'needs4'],
    file: '../src/components/roadside/roadside-request.tsx',
  },
  {
    ns: 'quote',
    keys: ['needsTitle', 'needs1', 'needs2', 'needs3', 'needs4'],
    file: '../src/components/quotes/quote-request-form-api.tsx',
  },
  {
    ns: 'garage',
    keys: ['needsTitle', 'needs1', 'needs2'],
    file: '../src/components/garage/garage-page.tsx',
  },
] as const;

describe('guest sign-in walls list what the visitor will need', () => {
  for (const wall of WALLS) {
    it(`${wall.ns}: English and Hindi keys exist, Hindi is not a copy`, () => {
      for (const k of wall.keys) {
        const e = (en as unknown as Record<string, Record<string, string>>)[wall.ns]?.[k];
        const h = (hi as unknown as Record<string, Record<string, string>>)[wall.ns]?.[k];
        expect(e, `en ${k}`).toBeTruthy();
        expect(h, `hi ${k}`).toBeTruthy();
        expect(h, `hi ${k}`).toMatch(/[ऀ-ॿ]/);
        expect(h).not.toBe(e);
      }
    });
  }

  it('is rendered only in the signed-out branch, above the sign-in link, with no new button', () => {
    const roadside = read(WALLS[0].file);
    const guest = roadside.slice(roadside.indexOf('if (!signedIn)'));
    expect(guest.indexOf('<GuestNeeds')).toBeGreaterThan(-1);
    expect(guest.indexOf('<GuestNeeds')).toBeLessThan(guest.indexOf("t('signIn')"));
    // Not in the staff/partner notice branch or the signed-in form.
    expect(roadside.slice(0, roadside.indexOf('if (!signedIn)'))).not.toMatch(/<GuestNeeds/);

    const quote = read(WALLS[1].file);
    const wall = quote.slice(quote.indexOf("rules.code === 'AUTH_REQUIRED'"));
    expect(wall.indexOf('<GuestNeeds')).toBeLessThan(wall.indexOf("t('api_signInLink')"));
    expect(quote.match(/<GuestNeeds/g)).toHaveLength(1);

    const garage = read(WALLS[2].file);
    const signedOut = garage.slice(garage.indexOf('else if (!session)'), garage.indexOf('GARAGE_ROLES.has'));
    expect(signedOut).toMatch(/needs=\{\{/);
    expect(garage.match(/needs=\{\{/g)).toHaveLength(1);
  });

  it('the quote wall returns to the same page with ?product= / ?from=cart kept', () => {
    const quote = read(WALLS[1].file);
    expect(quote).toMatch(
      /loginHref\(prefix, `\$\{prefix\}\/quotes\/new\$\{params\.size \? `\?\$\{params\.toString\(\)\}` : ''\}`\)/,
    );
  });
});

describe('Mechanic Network preview is marked as an example', () => {
  const src = read('../src/components/ustaad/signed-out-preview.tsx');
  it('shows a visible Example label and note before the posts, not hidden from readers', () => {
    expect(src).toMatch(/data-example-note/);
    expect(src).toMatch(/t\('exampleTag'\)/);
    expect(src).toMatch(/t\('exampleNote'\)/);
    expect(src.indexOf('data-example-note')).toBeLessThan(src.indexOf('<article {...POST_PROPS}'));
    const note = /<p\s+data-example-note[\s\S]*?<\/p>/.exec(src)?.[0] ?? '';
    expect(note).not.toMatch(/aria-hidden|inert|blur/);
  });
  it('uses neutral names and no real-looking points total, in English and Hindi', () => {
    for (const [loc, m] of [
      ['en', en],
      ['hi', hi],
    ] as const) {
      const s = m.ustaad.previewSample as Record<string, string>;
      expect(s.exampleTag, loc).toBeTruthy();
      expect(s.exampleNote, loc).toBeTruthy();
      for (const k of ['p1Name', 'p1AnswerName', 'p2Name', 'p3Name', 'p4Name'])
        expect(s[k], `${loc} ${k}`).not.toMatch(/Dinesh|Santosh|Arif|Krishna|Manoj|दिनेश|संतोष|आरिफ़|कृष्णा|मनोज/);
      expect(s.p1AnswerPoints, loc).not.toMatch(/\d/);
    }
    expect((en.ustaad.previewSample as Record<string, string>).p1Name).toBe('Mechanic A');
  });
});

describe('guest wall wording (review 2026-12-18)', () => {
  it('roadside never promises an instant or unconditional refund and does not call the advance small', () => {
    for (const m of [en, hi]) {
      const s = m.roadside as Record<string, string>;
      for (const k of ['needs1', 'needs2', 'needs3', 'needs4']) expect(s[k], k).not.toMatch(/small|छोटा/i);
    }
    expect(en.roadside.needs3).toMatch(/cancelled/);
    expect(en.roadside.needs3).toMatch(/approves/);
    expect(en.roadside.needs3).not.toMatch(/in full|instant/i);
    expect(hi.roadside.needs3).toMatch(/मंज़ूरी/);
  });
  it('the quote wall says a minimum quantity applies without hard-coding a number', () => {
    expect(en.quote.needs1).toMatch(/minimum quantity/i);
    for (const k of ['needs1', 'needs2', 'needs3', 'needs4'] as const)
      expect(en.quote[k]).not.toMatch(/\b10\b/);
  });
});
