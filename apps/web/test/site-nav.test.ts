/**
 * Site navigation through the header search (founder 2026-12-02, spec 02): every destination in the registry is a
 * real page of the app router, a build offers only what it has (the footer's gates), and the registry ships only in
 * the lazy palette chunk.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SITE_DESTINATIONS } from '@mechdost/shared/site-nav';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { ADMIN_SECTION_PHRASES } from '@mechdost/shared/site-nav';
import { SECTION_ACCESS } from '../src/lib/admin-nav-permissions';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';
import { availableNavDestinations, type NavBuild } from '../src/lib/site-nav-available';

const app = join(__dirname, '..', 'src', 'app', '[locale]');
const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

/** The page file a path renders, following route groups and the two dynamic segments the registry uses. */
function routeExists(href: string): boolean {
  const path = href.split(/[?#]/u, 1)[0] ?? '';
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'account' && parts.length === 2) {
    // account/[section]: the section must be one the app knows.
    return (
      existsSync(join(app, 'account', '[section]', 'page.tsx')) &&
      src('lib/sections.ts').includes(`'${parts[1] ?? ''}'`)
    );
  }
  if (parts[0] === 'partners' && parts[1] === 'apply' && parts.length === 3) {
    const page = readFileSync(join(app, 'partners', 'apply', '[kind]', 'page.tsx'), 'utf8');
    return /const KINDS[^=]*=\s*\[([^\]]+)\]/u.exec(page)?.[1]?.includes(`'${parts[2] ?? ''}'`) ?? false;
  }
  return findPage(app, parts);
}

/** Walks the segments, stepping through route groups `(name)` at any level. */
function findPage(dir: string, parts: readonly string[]): boolean {
  const groups = existsSync(dir)
    ? readdirSync(dir).filter((n) => n.startsWith('(') && statSync(join(dir, n)).isDirectory())
    : [];
  if (parts.length === 0)
    return existsSync(join(dir, 'page.tsx')) || groups.some((g) => findPage(join(dir, g), []));
  const [head, ...rest] = parts;
  return findPage(join(dir, head ?? ''), rest) || groups.some((g) => findPage(join(dir, g), parts));
}

const FULL: NavBuild = {
  api: true,
  quotes: true,
  roadside: true,
  realAuth: true,
  accountSections: [
    'orders',
    'services',
    'quotes',
    'refunds',
    'support',
    'coins',
    'payments',
    'addresses',
    'wishlist',
    'notifications',
    'privacy',
    'profile',
  ],
};

describe('site navigation registry', () => {
  it.each(SITE_DESTINATIONS.map((d) => [d.id, d.href] as const))(
    '%s (%s) is a page of the app',
    (_id, href) => {
      expect(routeExists(href)).toBe(true);
    },
  );

  it('every destination has a title in English and Hindi', () => {
    const e = en.siteSearch as Record<string, string>;
    const h = hi.siteSearch as Record<string, string>;
    for (const d of SITE_DESTINATIONS) {
      expect(e[`dest_${d.id}`], d.id).toBeTruthy();
      expect(h[`dest_${d.id}`], d.id).toBeTruthy();
    }
    expect(Object.keys(h)).toEqual(Object.keys(e));
  });

  it('a build offers only what it has (same gates as the footer)', () => {
    const ids = (b: NavBuild) => availableNavDestinations(b).map((d) => d.id);
    expect(ids(FULL)).toContain('offers');
    expect(ids({ ...FULL, api: false })).not.toContain('offers');
    expect(ids({ ...FULL, quotes: false })).not.toContain('bulk_quote');
    expect(ids({ ...FULL, quotes: false })).not.toContain('my_quotes');
    expect(ids({ ...FULL, roadside: false })).not.toContain('roadside');
    expect(ids({ ...FULL, realAuth: false })).not.toContain('notifications');
    expect(ids({ ...FULL, accountSections: ['orders'] })).toContain('track_order');
    expect(ids({ ...FULL, accountSections: ['orders'] })).not.toContain('wishlist');
    expect(ids(FULL)).toContain('account'); // /account itself is not a section
  });
});

describe('the registry and matcher ship only in the lazy palette', () => {
  it('the always-loaded trigger does not import them', () => {
    const trigger = src('components/site/search-trigger.tsx');
    expect(trigger).not.toContain('@mechdost/shared/site-nav');
    expect(trigger).toMatch(/import\('\.\/header-search'\)/);
  });
  it('the palette matches pages and counts a pick without the query text', () => {
    const palette = src('components/site/header-search.tsx');
    expect(palette).toContain("from '@mechdost/shared/site-nav'");
    expect(palette).toContain('matchDestinations(');
    expect(palette).toContain("track('search_nav_selected'");
  });
});

describe('staff see the admin sections their permissions open (founder 2026-12-02)', () => {
  it('every admin section has a route, a phrase list and a permission entry', () => {
    expect(existsSync(join(app, 'admin', '[section]', 'page.tsx'))).toBe(true);
    for (const s of ALL_ADMIN_SECTIONS) {
      expect(s in SECTION_ACCESS, s).toBe(true);
      if (s !== 'overview') expect(ADMIN_SECTION_PHRASES[s]?.length ?? 0, s).toBeGreaterThan(0);
    }
  });
  it('the palette filters admin sections with the permission table, and never while permissions are unknown', () => {
    const palette = src('components/site/header-search.tsx');
    expect(palette).toContain('buildNavCandidates(');
    expect(palette).toContain("permissions: api ? (access?.permissions ?? null) : ('all' as const)");
    // The rule "every city" needs the second list (review 2026-12-25).
    expect(palette).toContain('allCities: access?.allCities');
    expect(palette).toContain("adminApi(locale, '/me'");
  });
  it('a support agent sees support and orders, not staff or settings (the permission table)', () => {
    const support = ['tickets:read', 'orders:read'];
    const can = (s: keyof typeof SECTION_ACCESS) => {
      const rules = SECTION_ACCESS[s];
      return rules === null || rules.some((rule) => rule.any.some((x) => support.includes(x)));
    };
    expect(can('support')).toBe(true);
    expect(can('orders')).toBe(true);
    expect(can('staff')).toBe(false);
    expect(can('settings')).toBe(false);
  });
});

describe('"Ask MechDost" when nothing matches well', () => {
  it('the palette hands the words to the assistant with the event name of the launcher', () => {
    const palette = src('components/site/header-search.tsx');
    const launcher = src('components/assistant/assistant-launcher.tsx');
    const name = /ASSISTANT_ASK_EVENT = '([^']+)'/u.exec(palette)?.[1];
    expect(name).toBeTruthy();
    expect(launcher).toContain(`ASK_EVENT = '${name ?? ''}'`);
    expect(palette).toContain('usePortalRoute(');
  });
});
