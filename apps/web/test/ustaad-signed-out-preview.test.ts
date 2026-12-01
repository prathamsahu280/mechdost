import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { ustaadHiddenOnServer } from '@/lib/signed-in-hint';

// Founder 2026-12-01: a signed-out visitor on /ustaad got "page not found" (the staff-preview server 404). Now they get
// a static placeholder of the feed behind a shield, with "Apply as a mechanic". The placeholder must be hard-coded fake
// copy so removing the blur in DevTools reveals nothing real; the API and the 404 for member routes stay as they were.
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const PREVIEW = '../src/components/ustaad/signed-out-preview.tsx';

describe('signed-out Mechanic Network preview', () => {
  const src = read(PREVIEW);

  it('is a server component with no client code, API client, fetch or network components', () => {
    expect(src).not.toMatch(/['"]use client['"]/);
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/from '@\/lib\/ustaad\/(client|join)'/);
    expect(src).not.toMatch(/ustaadClient|useSession|ClientMessages|useEffect|useState/);
    expect(src).not.toMatch(/from '@\/components\/ustaad\/(feed|home|common)/);
    expect(src).not.toMatch(/<img|next\/image|src=/);
  });

  it('hides the sample from assistive tech and the keyboard (inert + aria-hidden) and blurs it', () => {
    expect(src).toMatch(/aria-hidden="true"/);
    expect(src).toMatch(/\binert\b/);
    expect(src).toMatch(/blur-/);
  });

  it('offers the application and sign-in (returning to /ustaad), both tracked', () => {
    expect(src).toMatch(/\/partners\/apply\/mechanic/);
    expect(src).toMatch(/\/login\?next=/);
    expect(src).toMatch(/data-track="ustaad_preview_apply"/);
    expect(src).toMatch(/data-track="ustaad_preview_sign_in"/);
  });

  it('keeps the card clear of the bottom dock', () => {
    expect(src).toMatch(/pb-(2[4-9]|3\d)/);
  });

  it('the placeholder copy is fake and exists in English and Hindi, all marked as samples', () => {
    for (const messages of [en, hi]) {
      const p = messages.ustaad.signedOutPreview as Record<string, string>;
      for (const n of [1, 2, 3, 4]) {
        for (const k of ['Name', 'Role', 'Text'] as const) expect(p[`p${n}${k}`], `p${n}${k}`).toBeTruthy();
        expect(p[`p${n}Name`]).toBe(p[`p${n}Name`]?.trim());
      }
      for (const k of ['title', 'body', 'apply', 'signIn', 'previewLabel', 'sampleTag']) {
        expect(p[k], k).toBeTruthy();
      }
    }
    // No real-looking member data: every sample name is labelled as a sample.
    const names = [1, 2, 3, 4].map(
      (n) => (en.ustaad.signedOutPreview as Record<string, string>)[`p${n}Name`],
    );
    for (const n of names) expect(n).toMatch(/^Sample /);
  });

  it('Hindi has no Latin words in the sample copy', () => {
    const p = hi.ustaad.signedOutPreview as Record<string, string>;
    for (const [k, v] of Object.entries(p)) expect(v, k).not.toMatch(/[A-Za-z]{3,}/);
  });
});

describe('/ustaad answers the preview (not a 404) for a signed-out visitor', () => {
  it('the home page and the layout hand the hidden viewer to the preview; other pages still 404', () => {
    const guard = read('../src/lib/ustaad/page-guard.ts');
    expect(guard).toMatch(/access === 'off'\) notFound\(\)/);
    expect(guard).toMatch(/allowPreview/);
    const home = read('../src/app/[locale]/ustaad/page.tsx');
    expect(home).toMatch(/guardUstaadPage\(\{ allowPreview: true \}\)/);
    expect(home).toMatch(/UstaadSignedOutPreview/);
    // The preview is returned before any network message, feed or member component is rendered.
    expect(home.indexOf("=== 'preview'")).toBeLessThan(home.indexOf('<ClientMessages'));
    const layout = read('../src/app/[locale]/ustaad/layout.tsx');
    expect(layout).toMatch(/ustaadHiddenOnServer\(access, hint, DATA_MODE\)\) return <>\{children\}<\/>/);
  });

  it('open network: the gate asks signed-out visitors with the same preview', () => {
    const layout = read('../src/app/[locale]/ustaad/layout.tsx');
    expect(layout).toMatch(/const signIn = <UstaadSignedOutPreview/);
  });

  it('the server rule is unchanged: only the staff preview without the hint', () => {
    expect(ustaadHiddenOnServer('staff_preview', undefined, 'api')).toBe(true);
    expect(ustaadHiddenOnServer('open', undefined, 'api')).toBe(false);
  });
});

/**
 * Live 2026-12-01: the blurred sample (opacity + blur = its own stacking context) painted OVER the card, so the
 * title and buttons showed through a haze. The shield holding the card must sit on its own layer above the sample.
 */
describe('placeholder layering', () => {
  it('the shield with the card is positioned above the blurred sample', () => {
    const file = readFileSync(
      new URL('../src/components/ustaad/signed-out-preview.tsx', import.meta.url),
      'utf8',
    );
    // The grid cell that holds the card needs its own layer above the blurred sample.
    const shield =
      /<div className="([^"]*)">\s*<div\s+data-pinned-card\s+className="sticky/.exec(file)?.[1] ?? '';
    expect(shield).toMatch(/\bcol-start-1\b/);
    expect(shield).toMatch(/\brelative\b/);
    expect(shield).toMatch(/\bz-10\b/);
  });
});

/** Founder 2026-12-01: the card stays pinned over the blurred part while the posts scroll beneath it. */
describe('pinned card', () => {
  const file = readFileSync(
    new URL('../src/components/ustaad/signed-out-preview.tsx', import.meta.url),
    'utf8',
  );
  const code = file.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

  it('the card wrapper is sticky, below the site header', () => {
    const card = /data-pinned-card\s+className="([^"]*)"/.exec(code)?.[1] ?? '';
    expect(card).toMatch(/sticky/);
    expect(card).toMatch(/top-\[(7[2-9]|8\d|9\d)px\]/);
  });

  it('no element of the frame clips with overflow-hidden/auto/scroll (it would break position: sticky)', () => {
    expect(code).not.toMatch(/overflow-(hidden|auto|scroll|y-)/);
    expect(code).toMatch(/overflow-x-clip/);
  });

  it('there are enough sample posts to scroll under the card', () => {
    expect(code).toMatch(/SAMPLES = \[1, 2, 3, 4, 5, 6, 7, 8\]/);
  });
});
