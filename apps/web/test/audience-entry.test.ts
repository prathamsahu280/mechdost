import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { HOME_SECTIONS as SHARED_SECTIONS } from '@mechdost/shared/site-layout';
import { HOME_SECTIONS as WEB_SECTIONS } from '@/lib/site-layout';
import { STATIC_PATHS } from '@/lib/sitemap-entries';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');
type Bag = Record<string, unknown>;
const at = (root: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Bag)[k] : undefined), root);
const strings = (o: unknown): string[] =>
  typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o as Bag).flatMap(strings) : [];

describe('home audience band', () => {
  const band = src('components/home/audience-band.tsx');
  it('is a server component with no client code', () => {
    expect(band).not.toContain("'use client'");
    expect(band).not.toMatch(/use(State|Effect)\(/);
  });
  it('is a labelled section with an h2 and a list of single-link cards', () => {
    expect(band).toMatch(/<section[^>]*aria-labelledby="audiences-title"/);
    expect(band).toMatch(/<h2[^>]*id="audiences-title"/);
    expect(band).toContain('<ul');
    // The card IS the link (state audit 2026-11-22: a stretched ::after overlay painted over the title and hid the
    // focus ring from the focused element): named by its title, described by its text, ring on the link itself.
    expect(band).not.toContain('after:absolute after:inset-0');
    // Named by its whole visible text (axe label-content-name-mismatch, WCAG 2.5.3): no aria-label/labelledby override.
    const card = band.slice(band.indexOf('<LocalLink'), band.indexOf('>', band.indexOf('<LocalLink')));
    expect(card).not.toMatch(/aria-label(ledby)?=/);
    expect(band).toMatch(/focus-visible:outline-3/);
    expect(band).not.toMatch(/(^|\s)outline-none|focus-visible:outline-none/);
    expect(band).toContain('aria-hidden="true"');
  });
  it('carries the analytics ids and links', () => {
    for (const id of [
      'home_audience_retail',
      'home_audience_garages',
      'home_audience_fleets',
      'home_audience_mechanics',
    ])
      expect(band).toContain(id);
    for (const href of ['/shop', '/business/garages', '/business/fleets', '/mechanics'])
      expect(band).toContain(href);
  });
  it('is wired into the home page and the demo layout list agrees with the shared one', () => {
    expect(src('app/[locale]/page.tsx')).toMatch(/audiences: <AudienceBand/);
    expect([...WEB_SECTIONS]).toEqual([...SHARED_SECTIONS]);
    // The running offer (2026-12-25) is first below the hero, then roadside help (spec 22, 2026-11-24).
    expect(WEB_SECTIONS.slice(0, 3)).toEqual(['offer', 'roadside', 'audiences']);
  });
  it('is documented in the analytics spec', () => {
    const spec = readFileSync(new URL('../../../docs/specs/12-analytics-events.md', import.meta.url), 'utf8');
    for (const id of [
      'home_audience_retail',
      'home_audience_garages',
      'home_audience_fleets',
      'home_audience_mechanics',
    ])
      expect(spec).toContain(id);
  });
});

const PAGES = [
  { path: '/business/garages', ns: 'pages.businessGarages', seo: 'businessGaragesTitle' },
  { path: '/business/fleets', ns: 'pages.businessFleets', seo: 'businessFleetsTitle' },
  // The public way into the Mechanic Network (founder 2026-11-30).
  { path: '/mechanics', ns: 'pages.mechanics', seo: 'mechanicsTitle' },
] as const;

describe.each(PAGES)('landing page $path', ({ path, ns, seo }) => {
  const file = `app/[locale]${path}/page.tsx`;
  it('exists as a server page with SEO metadata, in the sitemap', () => {
    expect(existsSync(new URL(`../src/${file}`, import.meta.url))).toBe(true);
    const s = src(file);
    expect(s).not.toContain("'use client'");
    expect(s).toContain('alternatesFor(');
    expect(s).toContain('openGraphFor(');
    expect(STATIC_PATHS).toContain(path);
  });
  it('has one h1 and an h2 per benefit', () => {
    const s = src(file);
    expect(s.match(/<h1\b|<PageIntro\b/g)).toHaveLength(1);
    expect(s).toContain('<Benefit');
    expect(src('components/business/business-parts.tsx')).toContain('<h2');
  });
  it('has copy in English and Devanagari, with SEO strings', () => {
    for (const bundle of [en, hi]) {
      expect(strings(at(bundle, ns)).length).toBeGreaterThan(8);
      expect(typeof at(bundle, `seo.${seo}`)).toBe('string');
      expect(typeof at(bundle, `seo.${seo.replace('Title', 'Description')}`)).toBe('string');
    }
    for (const s of strings(at(hi, ns)))
      expect(s.replace(/MechDost|GSTIN|GST/g, '')).not.toMatch(/[A-Za-z]{3,}/);
  });
  it('never says "GST invoice" (Q97)', () => {
    for (const bundle of [en, hi])
      for (const s of strings(at(bundle, ns))) expect(s).not.toMatch(/GST invoice/i);
    expect(src(file)).not.toMatch(/GST invoice/i);
  });
});

describe('landing page links', () => {
  it('mechanics: status is text, one primary action chosen by mechanicsCta, apply and open links', () => {
    const s = src('app/[locale]/mechanics/page.tsx');
    expect(s).toContain('statusPreview');
    expect(s).toContain('statusOpen');
    expect(s).toContain('<MechanicsCta');
    const cta = src('components/business/mechanics-cta.tsx');
    expect(cta).toContain('/partners/apply/mechanic');
    expect(cta).toContain('/ustaad');
    expect(cta).toContain('mechanicsCta(');
  });
  it('garages: ask for a bulk price (the merged trade application, 2026-12-06) and order again; status is text', () => {
    const s = src('app/[locale]/business/garages/page.tsx');
    expect(s).not.toContain('/business/apply');
    expect(s).toContain('/quotes/new');
    expect(s).toContain('/account/orders');
    expect(s).toContain('statusLive');
    expect(s).toContain('statusSoon');
  });
  it('fleets: the action asks for a bulk price (fleet enquiry merged, 2026-12-06) and the brand word is lang=en', () => {
    const s = src('app/[locale]/business/fleets/page.tsx');
    expect(s).not.toContain('/business/apply');
    expect(s).toContain('/quotes/new');
    expect(s).toContain('lang="en"');
  });
});

describe('For business navigation', () => {
  it('footer has a labelled For business nav with the three links', () => {
    const f = src('components/site/footer.tsx');
    for (const href of ['/business/garages', '/business/fleets', '/quotes/new']) expect(f).toContain(href);
    expect(f).toContain("t('colBusiness')");
    expect(f).toContain('aria-labelledby={`footer-col-${col.id}`}');
  });
  it('header nav gets one For business item and one Mechanics item (no new client file); the tab bar has four plus the roadside tab (members see Network in place of Workshops)', () => {
    const nav = src('lib/nav.ts');
    expect(nav).toContain("key: 'business'");
    // Seven destinations plus the dock's Network tab (founder 2026-12-01, NETWORK_TAB reuses the `mechanics` key), plus
    // mechanic mode's three header items and its dock tab (founder 2026-12-08, shown only to mechanics).
    expect(nav.match(/key: '/g)).toHaveLength(12);
    expect(nav).toContain("key: 'mechanics'");
    expect(src('components/site/nav-links.tsx')).toContain("aria-current={active ? 'page' : undefined}");
    const layout = src('app/[locale]/layout.tsx');
    expect(layout).toContain('BUSINESS_NAV');
    expect(layout).toContain('MECHANICS_NAV');
    // The tab bar is built from PRIMARY_NAV, plus the roadside tab where the city has it.
    expect(layout).toMatch(/PRIMARY_NAV\.(flatMap|map)/);
    expect(layout).toContain('ROADSIDE_NAV');
    expect(src('components/site/mobile-tab-bar.tsx')).toContain('grid-cols-5');
  });
  it('the nav label exists in en and hi', () => {
    expect(at(en, 'nav.business')).toBe('For business');
    expect(typeof at(hi, 'nav.business')).toBe('string');
  });
});

describe('admin layout labels', () => {
  it('names the audiences section in en and hi', () => {
    expect(typeof at(en, 'portal.section_audiences')).toBe('string');
    expect(typeof at(hi, 'portal.section_audiences')).toBe('string');
  });
});
