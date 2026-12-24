import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { describe, expect, it } from 'vitest';
import { buildCases } from '../e2e/state-audit/cases.ts';
import { compareProblems, trayHiddenByBanner, type CompareFacts } from '../e2e/state-audit/geometry.ts';
import { seedFor } from '../e2e/state-audit/harness.ts';
import { dismissVerdict } from '../e2e/state-audit/dismiss.ts';
import { echoedWords, typedWords, withoutEcho } from '../e2e/state-audit/hindi-echo.ts';
import { latinOffenders } from './hindi-allowlist';

const facts = (over: Partial<CompareFacts> = {}): CompareFacts => ({
  onShop: true,
  size: 0,
  slugs: [],
  trayShown: false,
  trayHref: '',
  hintShown: false,
  bannerHidesTray: false,
  ...over,
});

describe('compare tray under the privacy banner (decision 2026-11-14: hidden below 1024 px until answered)', () => {
  const two = { size: 2, slugs: ['a', 'b'], trayHref: '/compare?p=a,b' };
  it('does not demand the tray while the open privacy banner hides it, but still demands it otherwise', () => {
    expect(compareProblems(facts({ ...two, bannerHidesTray: true }))).toEqual([]);
    expect(compareProblems(facts({ ...two, bannerHidesTray: false }))).toEqual([
      'compare list holds 2 but no tray is shown',
    ]);
  });
  it('the harness skips the scope-present rule for exactly that state', () => {
    expect(trayHiddenByBanner({ consentOpen: true, width: 768, compare: 2 })).toBe(true);
    expect(trayHiddenByBanner({ consentOpen: true, width: 1024, compare: 2 })).toBe(false);
    expect(trayHiddenByBanner({ consentOpen: false, width: 320, compare: 4 })).toBe(false);
    expect(trayHiddenByBanner({ consentOpen: true, width: 320, compare: 1 })).toBe(false);
  });
});

describe('compare rule (decision 2026-11-15: 1 gives a confirmation, 2+ gives the tray)', () => {
  it('passes an empty list without tray or hint, and ignores pages outside the shop', () => {
    expect(compareProblems(facts())).toEqual([]);
    expect(compareProblems(facts({ onShop: false, size: 3 }))).toEqual([]);
  });
  it('one product: no tray and a visible [data-compare-hint]', () => {
    expect(compareProblems(facts({ size: 1, slugs: ['a'], hintShown: true }))).toEqual([]);
    expect(compareProblems(facts({ size: 1, slugs: ['a'] }))).toEqual([
      expect.stringContaining('[data-compare-hint]'),
    ]);
    expect(compareProblems(facts({ size: 1, slugs: ['a'], hintShown: true, trayShown: true }))).toEqual([
      expect.stringContaining('appears from 2'),
    ]);
  });
  it('two or more: the tray is shown and links every product', () => {
    const href = '/shop/compare?p=a,b';
    expect(compareProblems(facts({ size: 2, slugs: ['a', 'b'], trayShown: true, trayHref: href }))).toEqual(
      [],
    );
    expect(compareProblems(facts({ size: 2, slugs: ['a', 'b'] }))).toEqual([
      expect.stringContaining('no tray is shown'),
    ]);
    expect(compareProblems(facts({ size: 2, slugs: ['a', 'zzz'], trayShown: true, trayHref: href }))).toEqual(
      ['tray link misses zzz'],
    );
  });
  it('a tray over an empty list is a finding', () => {
    expect(compareProblems(facts({ trayShown: true }))).toHaveLength(1);
  });
});

describe('Hindi gate ignores the visitor’s echoed search words', () => {
  it('reads the values of the audited query string', () => {
    expect(echoedWords('/shop?q=zzzz-no-match&vehicle=4W')).toEqual(['zzzz-no-match', '4W']);
    expect(echoedWords('/shop')).toEqual([]);
    // A query typed into the search palette by the row is echoed too (2026-12-13).
    expect(echoedWords('/', ['battery for swift', 'x'])).toEqual(['battery for swift']);
    // A handle or tag typed into the address (an unknown tag shows '#battery' back): user text (audit 2026-11-29).
    expect(echoedWords('/ustaad/tags/battery')).toEqual(['battery']);
    expect(echoedWords('/ustaad/u/somebody?tab=posts')).toEqual(['somebody', 'posts']);
    expect(echoedWords('/ustaad/learn')).toEqual([]);
  });
  /** The crawl of the real build is stricter than the audit (review 2026-12-24): a tab named "Blocked" is no search word. */
  it('the crawl forgives only what a person typed, never a code of ours', () => {
    expect(typedWords('/ustaad/network?tab=blocked')).toEqual([]);
    expect(typedWords('/shop?category=batteries&q=zzzz-no-match')).toEqual(['zzzz-no-match']);
    expect(typedWords('/ustaad/messages?to=somebody&box=sent')).toEqual(['somebody']);
    expect(typedWords('/ustaad/u/somebody?tab=posts')).toEqual(['somebody']);
    expect(typedWords('/ustaad/tags/battery')).toEqual(['battery']);
    const tab = withoutEcho('Blocked (2)', typedWords('/ustaad/network?tab=blocked'));
    expect(latinOffenders(tab)).toEqual(['Blocked']);
  });
  it('removes the echoed words, and real English still fails', () => {
    const page = 'कोई परिणाम नहीं zzzz-no-match Order now';
    const words = latinOffenders(withoutEcho(page, echoedWords('/hi/shop?q=zzzz-no-match')));
    expect(words).not.toContain('zzzz');
    expect(words.join(' ')).toContain('Order');
  });
});

describe('audit tooling and CI (source checks, no build run)', () => {
  const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8');
  it('the runner builds .next-api itself when chunk G is requested and BUILD_ID is missing', () => {
    const run = read('scripts/state-audit-run.mjs');
    expect(run).toContain("'.next-api', 'BUILD_ID'");
    expect(run).toContain("chunks.includes('G')");
    expect(run).toContain('state-audit-api-build.mjs');
  });
  it('the API build resolves copy-map-worker.mjs from its own folder, not from the working directory', () => {
    const build = read('scripts/state-audit-api-build.mjs');
    expect(build).toContain('fileURLToPath(import.meta.url)');
    expect(build).toContain("resolve(webDir, 'scripts', 'copy-map-worker.mjs')");
    expect(build).not.toContain("'scripts/copy-map-worker.mjs'");
  });
  it('CI builds the launch configuration (firebase sign-in, API data) with actions pinned by SHA', () => {
    const ci = readFileSync(resolve(__dirname, '../../../.github/workflows/ci.yml'), 'utf8');
    const job = ci.slice(ci.indexOf('  web-real-mode:'), ci.indexOf('  e2e-demo:'));
    expect(job).toContain('NEXT_PUBLIC_AUTH_MODE: firebase');
    expect(job).toContain('NEXT_PUBLIC_DATA_MODE: api');
    for (const use of job.match(/uses: .+/g) ?? []) expect(use).toMatch(/@[0-9a-f]{40}\b/);
  });
});

describe('consent seed of the audit rows', () => {
  const c = buildCases().find((x) => x.state.consent !== 'open' && !x.realApi);
  it('answers "Essential only" on the notice version the site asks for, so the banner never covers a row', () => {
    if (!c) throw new Error('no case');
    const stored = JSON.parse(seedFor(c, Date.now())['mechdost-consent'] ?? 'null') as {
      analytics: boolean;
      version: string;
    };
    expect(stored.analytics).toBe(false);
    expect(stored.version).toBe(CONSENT_NOTICE_VERSION);
  });
  it('holds for every row of every chunk, API rows included: the banner is open only on consent=open rows', () => {
    const all = buildCases();
    expect(all.length).toBeGreaterThan(3000);
    const openComponents = new Set<string>();
    for (const x of all) {
      const stored = seedFor(x, 0)['mechdost-consent'];
      if (x.state.consent === 'open') {
        expect(stored, x.id).toBeUndefined();
        openComponents.add(x.code);
      } else {
        expect(stored, x.id).toBeDefined();
        expect((JSON.parse(stored ?? '{}') as { version: string }).version, x.id).toBe(
          CONSENT_NOTICE_VERSION,
        );
      }
    }
    expect([...openComponents].toSorted()).toEqual(['CHR-CONSENT', 'CHR-FLOAT', 'SHOP-TRAY']);
  });
  it('leaves the banner open only for rows that say so', () => {
    const open = buildCases().find((x) => x.state.consent === 'open');
    if (!open) throw new Error('no open row');
    expect(seedFor(open, Date.now())['mechdost-consent']).toBeUndefined();
  });
});

describe('dismiss rule (opened panel can be closed, 2026-11-16)', () => {
  const ok = {
    key: 'review-x',
    cancelVisible: true,
    cancelHeight: 44,
    closedByEscape: true,
    focusOnOpener: true,
  };
  it('passes a panel with a 44 px Cancel, Escape and focus return', () => {
    expect(dismissVerdict([ok])).toEqual([]);
  });
  it('fails a panel that opens with no visible close control (the review form)', () => {
    const [f] = dismissVerdict([{ ...ok, cancelVisible: false, cancelHeight: 0, closedByEscape: false }]);
    expect(f).toMatchObject({ rule: 'dismiss', severity: 'P0', where: 'review-x' });
  });
  it('fails when Escape does not close it, and when focus is lost', () => {
    expect(dismissVerdict([{ ...ok, closedByEscape: false }])[0]?.detail).toContain('Escape');
    expect(dismissVerdict([{ ...ok, focusOnOpener: false }])[0]?.detail).toContain('focus');
  });
  it('flags a close control under 44 px', () => {
    expect(dismissVerdict([{ ...ok, cancelHeight: 32 }])[0]?.detail).toContain('32 px');
  });
  it('the model puts the rule on the review, order and request rows', () => {
    const codes = new Set(
      buildCases()
        .filter((c) => c.checks.includes('dismiss'))
        .map((c) => c.code),
    );
    for (const code of ['PDP-REVIEWS', 'ORD-VIEW', 'SR-VIEW', 'PRT-SHOP', 'PRT-WORKSHOP'])
      expect(codes.has(code), code).toBe(true);
  });
});

// Audit 2026-11-29: the long-name stress matched every `main li a[href*="/shop/"]`, so it wrote a product name into the
// shop portal's KPI tiles and tab dock (`/partner/shop/orders?lane=…`) and the audit reported its own text as overflow.
describe('the long-name stress rewrites storefront links only', () => {
  it('leaves the partner portals’ own links alone', () => {
    const src = readFileSync(resolve(__dirname, '../e2e/state-audit/geometry.ts'), 'utf8');
    const selector = /const names = root\.querySelectorAll\(\s*'([^']+)'/.exec(src)?.[1] ?? '';
    expect(selector).toContain('main li a[href*="/shop/"]:not([href*="/partner/"])');
    expect(selector).toContain('main ul a[href*="/workshops/"]:not([href*="/partner/"])');
    expect(selector).not.toMatch(/a\[href\*="\/shop\/"\](?!:not)/);
  });
});

describe('api audit 46430357611 follow-ups (2026-11-30)', () => {
  const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8');
  it('covered re-measures text with the same own-overflow clip as item collection (no "covered" hidden ellipsis)', () => {
    const geo = read('e2e/state-audit/geometry.ts');
    expect(geo).toContain('const textClip = (owner: Element): R =>');
    const now = geo.slice(geo.indexOf('const now = (it: Item)'), geo.indexOf('const coveredBy'));
    expect(now).toContain('textClip(it.el)');
    expect(now).not.toContain('inter(line, clipOf(it.el, true))');
  });
  it('the join rows answer the eligibility probe and cover the not-eligible card', () => {
    const fx = read('e2e/state-audit/api-mode/ustaad-identity-fixtures.ts');
    expect(fx).toContain("'USTAAD_NOT_ELIGIBLE'");
    expect(fx).toContain("'USTAAD_NOT_MEMBER'");
    expect(read('e2e/state-audit/model-api.ts')).toContain(
      "{ name: 'link', values: ['eligible', 'not-eligible'] }",
    );
  });
  it('join choices are at least 24 px (WCAG 2.5.8 next to another choice)', () => {
    const join = read('src/components/ustaad/join/join-flow.tsx');
    expect(join).not.toMatch(/type="(checkbox|radio)"[\s\S]{0,400}?className="[^"]*\bsize-5\b/);
  });
});
