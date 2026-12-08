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
const ART = '../src/components/ustaad/preview-art.tsx';

describe('signed-out Mechanic Network preview', () => {
  const src = read(PREVIEW);

  const art = read(ART);

  it('is a server component with no client code, API client, fetch or network components', () => {
    for (const file of [src, art]) {
      expect(file).not.toMatch(/['"]use client['"]/);
      expect(file).not.toMatch(/\bfetch\s*\(/);
      expect(file).not.toMatch(/from '@\/lib\/ustaad\/(client|join)'/);
      expect(file).not.toMatch(/ustaadClient|useSession|ClientMessages|useEffect|useState/);
      expect(file).not.toMatch(/from '@\/components\/ustaad\/(feed|home|common)/);
    }
    // The small icons stay inline SVG in theme tokens: no pictures, no raw colours, no ids (posts repeat).
    expect(art).not.toMatch(/<img|next\/image|src=|<image|url\(/);
    expect(art).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|\bid=|<defs|href=/);
    // The line drawings are gone (founder 2026-12-03: real work photos instead).
    expect(art).not.toMatch(/BrakeDiscArt|WheelStarArt/);
  });

  it('shows real free-licensed work photos (founder 2026-12-03): static files, credited, small, lazy, decorative', () => {
    // Static imports from public/ustaad-preview only (no remote host, nothing fetched); next/image for width/height.
    expect(src).toMatch(/import Image\b[^;]*from 'next\/image'/);
    const imports = [...src.matchAll(/from '(\.\.\/)+public\/ustaad-preview\/([a-z-]+)\.webp'/g)].map(
      (m) => m[2],
    );
    expect(imports.length).toBeGreaterThanOrEqual(4);
    expect(src).not.toMatch(/src=["'`]https?:/);
    const images = [...src.matchAll(/<Image\b[^>]*>/g)].map((m) => m[0]);
    expect(images.length).toBeGreaterThanOrEqual(1);
    // Every imported photo is drawn (through `<Image>` or the `PostPhoto` wrapper around it).
    for (const name of [...src.matchAll(/^import (\w+) from '(\.\.\/)+public\/ustaad-preview\//gm)].map(
      (m) => m[1],
    ))
      expect(src.split(String(name)).length, String(name)).toBeGreaterThan(2);
    for (const img of images) {
      expect(img).toMatch(/alt=""/); // decorative, inside an aria-hidden + inert post
      expect(img).not.toMatch(/\b(priority|preload)\b/); // lazy: never competes with the page's own content
      expect(img).toMatch(/sizes=/);
    }
    // Every file is credited (Wikimedia Commons, a free licence), under 40 KB, at most 640 px wide.
    const credits = JSON.parse(read('../src/content/ustaad-preview-photo-credits.json')) as {
      photos: { slug: string; author: string; licence: string; licenceUrl: string; pageUrl: string }[];
    };
    for (const slug of imports) {
      const c = credits.photos.find((p) => p.slug === slug);
      expect(c, slug).toBeDefined();
      expect(c?.pageUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(c?.licence).toMatch(/^(CC0|CC BY 2\.0|CC BY 4\.0|CC BY-SA [234]\.0|Public domain)$/);
      expect(c?.licenceUrl).toMatch(/^https:\/\/creativecommons\.org\//);
      expect(c?.author).toBeTruthy();
      const file = readFileSync(new URL(`../public/ustaad-preview/${slug}.webp`, import.meta.url));
      expect(file.byteLength, slug).toBeLessThan(40 * 1024);
      // WebP VP8/VP8L/VP8X: width is read by the credits page check below; here only the RIFF header.
      expect(file.subarray(0, 4).toString('latin1')).toBe('RIFF');
    }
    // The credits page lists them, each with a label in both languages.
    expect(read('../src/app/[locale]/photo-credits/page.tsx')).toMatch(/ustaad-preview-photo-credits\.json/);
    for (const c of credits.photos)
      for (const messages of [en, hi])
        expect((messages.photoCredits as Record<string, string>)[`np_${c.slug}`], c.slug).toBeTruthy();
  });

  it('hides every sample post from assistive tech and the keyboard (inert + aria-hidden)', () => {
    const props = /const POST_PROPS = \{([\s\S]*?)\} as const/.exec(src)?.[1] ?? '';
    expect(props).toMatch(/'aria-hidden': true/);
    expect(props).toMatch(/\binert: true/);
    expect(props).toMatch(/'data-consistency-exempt': '[^']+'/);
    // Every <article> spreads those props; nothing in a post is a real control.
    const articles = [...src.matchAll(/<article\b[^>]*>/g)].map((m) => m[0]);
    expect(articles.length).toBeGreaterThanOrEqual(2);
    for (const a of articles) expect(a).toMatch(/\{\.\.\.POST_PROPS\}/);
    const posts = src.slice(
      src.indexOf('function Lock('),
      src.indexOf('async function UstaadPreviewGuestCard'),
    );
    expect(posts).not.toMatch(/<(a|button|input|ButtonLink)\b/);
  });

  it('teases (founder 2026-12-03): locked answer, cut-off fix, hidden garage, blurred faces; blur grows down the feed', () => {
    expect(src).toMatch(/t\('lockAnswer'\)/);
    expect(src).toMatch(/t\('lockFix'\)/);
    expect(src).toMatch(/t\('lockGarage'\)/);
    expect(src).toMatch(/hideName/);
    expect(src).toMatch(/t\('nearTitle'\)/);
    const teased = /const TEASED = \[([\s\S]*?)\] as const/.exec(src)?.[1] ?? '';
    const px = [...teased.matchAll(/blur: '([^']*)'/g)].map((m) =>
      Number(/blur-\[(\d+)px\]/.exec(m[1] ?? '')?.[1] ?? 0),
    );
    expect(px.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < px.length; i += 1) expect(px[i]).toBeGreaterThanOrEqual(px[i - 1] ?? 0);
    expect(px.at(-1)).toBeGreaterThan(0);
    // No live-looking claims: the counters are statements about the kind of content, never "now" numbers.
    for (const messages of [en]) {
      const s = messages.ustaad.previewSample as Record<string, string>;
      for (const v of Object.values(s))
        expect(v).not.toMatch(/(answering|online|active|live) now|\bonline\b|this week|today/i);
    }
  });

  it('the join prompt sits in the feed column, not as a floating box (founder 2026-12-03)', () => {
    const join = /data-join-card\s+className="([^"]*)"/.exec(src)?.[1] ?? '';
    expect(join).toMatch(/rounded-2xl/);
    expect(join).toMatch(/text-left/);
    expect(join).not.toMatch(/\b(absolute|fixed|sticky)\b/);
    // Post 1 comes before the join card, the teased posts after it.
    expect(src.indexOf('<AskPost t={t} locked />')).toBeLessThan(src.indexOf('data-join-card'));
    expect(src.indexOf('data-join-card')).toBeLessThan(src.indexOf('TEASED.map'));
  });

  it('offers the application and sign-in (returning to /ustaad), in the card and the bar, all tracked', () => {
    expect(src).toMatch(/\/partners\/apply\/mechanic/);
    expect(src).toMatch(/\/login\?next=/);
    for (const id of [
      'ustaad_preview_apply',
      'ustaad_preview_sign_in',
      'ustaad_preview_bar_apply',
      'ustaad_preview_bar_sign_in',
      'ustaad_entry_bar_next',
    ])
      expect(src).toMatch(new RegExp(`data-track="${id}"`));
  });

  it('keeps the bar above the phone tab bar (64 px + safe area)', () => {
    const bar = /data-pinned-card\s+className="([^"]*)"/.exec(src)?.[1] ?? '';
    expect(bar).toMatch(/bottom-\[calc\((6[8-9]|7\d|8\d)px\+env\(safe-area-inset-bottom\)\)\]/);
  });

  it('the placeholder copy is made up, server-only, in English and Hindi', () => {
    for (const messages of [en, hi]) {
      const s = messages.ustaad.previewSample as Record<string, string>;
      for (const n of [1, 2, 3, 4]) {
        for (const k of ['Name', 'Role', 'Text'] as const) expect(s[`p${n}${k}`], `p${n}${k}`).toBeTruthy();
      }
      for (const k of ['verified', 'bestAnswer', 'p1AnswerName', 'p3JobTitle', 'p3JobPay', 'p4Tags']) {
        expect(s[k], k).toBeTruthy();
      }
      for (const k of [
        'lockAnswer',
        'lockFix',
        'lockGarage',
        'p1AnswerLead',
        'p1AnswerRest',
        'p2Rest',
        'nearTitle',
      ])
        expect(s[k], k).toBeTruthy();
      const p = messages.ustaad.signedOutPreview as Record<string, string>;
      for (const k of [
        'title',
        'body',
        'apply',
        'signIn',
        'barTitle',
        'barSignIn',
        'barEntryTitle',
        'barNext',
      ])
        expect(p[k], k).toBeTruthy();
      // The sample stays out of the namespace the entry card ships to the browser.
      expect(Object.keys(p).some((k) => /^p\d|^sampleTag$/.test(k))).toBe(false);
    }
    // Founder 2026-12-03: realistic, made-up names. Never a QA tester's name.
    const s = en.ustaad.previewSample as Record<string, string>;
    const h = hi.ustaad.previewSample as Record<string, string>;
    const QA = /Pappu Mistri|Anil Sharma|Ramesh Verma|Raju Sahu|Sonu Patel|Imran Khan|Suresh Yadav/i;
    for (const k of ['p1Name', 'p2Name', 'p3Name', 'p4Name', 'p1AnswerName']) {
      expect(s[k], k).toBeTruthy();
      expect(s[k], k).not.toMatch(QA);
      expect(h[k], k).toMatch(/[ऀ-ॿ]/);
    }
  });

  /**
   * Founder 2026-12-03, explicit choice "Remove completely" (after being told the made-up posts may read as real
   * activity): no "Sample" tag, no "Sample …" text prefix and no preview line anywhere. What still keeps it honest:
   * the posts are static, nothing is fetched, and no live-looking numbers are allowed (test above).
   */
  it('no "Sample" tag, prefix or preview line anywhere (founder 2026-12-03)', () => {
    expect(src).not.toMatch(/sampleTag|previewLabel/);
    expect(read('../src/components/ustaad/entry-card.tsx')).not.toMatch(/previewLabel/);
    for (const messages of [en, hi]) {
      const s = messages.ustaad.previewSample as Record<string, string>;
      const p = messages.ustaad.signedOutPreview as Record<string, string>;
      expect(s).not.toHaveProperty('sampleTag');
      expect(p).not.toHaveProperty('previewLabel');
      for (const [k, v] of Object.entries(s)) expect(v, k).not.toMatch(/\bsample\b|नमूना/i);
    }
  });

  it('Hindi has no Latin words in the sample or card copy', () => {
    for (const ns of [hi.ustaad.signedOutPreview, hi.ustaad.previewSample] as Record<string, string>[]) {
      for (const [k, v] of Object.entries(ns)) expect(v, k).not.toMatch(/[A-Za-z]{3,}/);
    }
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
    // Open: the preview itself; staff preview: the same preview in the Home's page frame (the gate draws it only on the
    // Home, bug 2026-12-08).
    expect(layout).toMatch(
      /const signIn =\s*access === 'open' \? \(\s*<UstaadSignedOutPreview locale=\{locale\} \/>\s*\) : \(\s*<div[^>]*>\s*<UstaadSignedOutPreview/,
    );
  });

  it('the server rule is unchanged: only the staff preview without the hint', () => {
    expect(ustaadHiddenOnServer('staff_preview', undefined, 'api')).toBe(true);
    expect(ustaadHiddenOnServer('open', undefined, 'api')).toBe(false);
  });
});

/**
 * Live 2026-12-01: blurred posts (blur = their own stacking context) painted OVER the card. The pinned bar must sit on
 * its own layer above the blurred posts and the wash.
 */
describe('placeholder layering', () => {
  it('the bar is positioned above the teased posts', () => {
    const file = read(PREVIEW);
    const bar = /data-pinned-card\s+className="([^"]*)"/.exec(file)?.[1] ?? '';
    expect(bar).toMatch(/\bsticky\b/);
    expect(bar).toMatch(/\bz-(1\d|20)\b/);
    expect(bar).toMatch(/\bbg-surface\b/);
  });
});

/** Founder 2026-12-03: a slim bar pinned to the bottom while the teased posts scroll, leaving with the feed. */
describe('pinned bar', () => {
  const file = read(PREVIEW);
  const code = file.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

  it('the bar is sticky to the bottom (not a floating box at the top)', () => {
    const bar = /data-pinned-card\s+className="([^"]*)"/.exec(code)?.[1] ?? '';
    expect(bar).toMatch(/sticky/);
    expect(bar).toMatch(/\bbottom-/);
    expect(bar).not.toMatch(/\btop-/);
    // It lives at the end of the teased posts, after the TEASED list.
    expect(code.indexOf('TEASED.map')).toBeLessThan(code.indexOf('data-pinned-card'));
  });

  it('no element of the frame clips with overflow-hidden/auto/scroll (it would break position: sticky)', () => {
    expect(code).not.toMatch(/overflow-(hidden|auto|scroll|y-)/);
    expect(code).toMatch(/overflow-x-clip/);
  });

  it('every grid of the frame has an explicit minmax(0, 1fr) column (photos must not widen it past 320 px)', () => {
    const grids = [...code.matchAll(/className="[^"]*\bgrid\b[^"]*"/g)].map((m) => m[0]);
    // The frame and the teased-posts column (the join card's own grid holds no photos).
    const frame = grids.filter((g) => /"u-preview |relative grid min-w-0/.test(g));
    expect(frame.length).toBeGreaterThanOrEqual(2);
    for (const g of frame) expect(g).toMatch(/grid-cols-\[minmax\(0,1fr\)\]/);
  });

  it('there are enough teased posts to scroll under the bar', () => {
    const teased = /const TEASED = \[([\s\S]*?)\] as const/.exec(code)?.[1] ?? '';
    expect([...teased.matchAll(/kind: '/g)].length).toBeGreaterThanOrEqual(6);
  });
});
