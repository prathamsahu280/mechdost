import { describe, expect, it } from 'vitest';
import {
  SITE_DESTINATIONS,
  adminSectionOf,
  canSeeDestination,
  isMechanicNetworkPath,
  destinationAudience,
  isSafeInternalHref,
  matchDestinations,
  normalizeNavText,
  type NavCandidate,
  type NavRole,
} from '../src/search/site-nav';
import { applySearchNavOverrides, cleanSearchNavOverrides } from '../src/search/site-nav-overrides';

/** Every built-in destination with an English title (the titles the palette gets from the locale file). */
const TITLES: Record<string, string> = {
  mechanic_network: 'Mechanic Network',
  my_garage: 'My Vehicles',
  roadside: 'Roadside help',
  workshops: 'Workshops',
};
const all = (): NavCandidate[] =>
  SITE_DESTINATIONS.map((d) => ({
    id: d.id,
    href: d.href,
    title: TITLES[d.id] ?? d.id.replace(/_/g, ' '),
    keywords: d.keywords,
  }));
const top = (q: string) => matchDestinations(q, all())[0]?.id ?? null;
const ids = (q: string) => matchDestinations(q, all()).map((m) => m.id);

describe('site navigation matcher', () => {
  it.each([
    ['mechanic network', 'mechanic_network'],
    ['ustaad network', 'mechanic_network'],
    ['ustaad', 'mechanic_network'],
    ['ustad', 'mechanic_network'], // misspelling
    ['mechnic network', 'mechanic_network'], // typo
    ['mechanic community', 'mechanic_network'],
    ['mistri', 'mechanic_network'],
    ['मैकेनिक नेटवर्क', 'mechanic_network'],
    ['मिस्त्री', 'mechanic_network'],
    ['garage', 'my_garage'],
    ['my vehicles', 'my_garage'],
    ['service reminder', 'my_garage'],
    ['sos', 'roadside'],
    ['breakdown', 'roadside'],
    ['puncture', 'roadside'],
    ['tow', 'roadside'],
    ['track order', 'track_order'],
    ['bulk order', 'bulk_quote'],
    ['coins', 'coins'],
    ['wishlist', 'wishlist'],
    ['sign in', 'sign_in'],
    ['login', 'sign_in'],
    ['become a seller', 'apply_seller'],
    ['return policy', 'policy_returns'],
    ['privacy', 'policy_privacy'],
    ['whatsapp', 'help'],
    ['fleet', 'fleets'],
  ])('%s → %s', (q, id) => {
    expect(top(q)).toBe(id);
  });

  it('matches while typing (prefix of the last word)', () => {
    expect(top('mecha')).toBe('mechanic_network');
    expect(top('my gar')).toBe('my_garage');
  });

  it('a half-typed product word does not pull in a look-alike page', () => {
    expect(ids('parts')).not.toContain('partners');
  });

  it.each([
    'exide',
    'battery',
    '20w40',
    'tyre',
    'oil',
    'engine oil',
    'helmet',
    'castrol',
    'bulb',
    'brake',
    'filter',
    'clutch',
    'coolant',
    'बैटरी',
    'टायर',
    'मोबिल',
    'bike battery',
    'car battery',
    'scooter battery',
    'bike tyre',
    'car tyre',
    'bike oil',
    'swift battery',
  ])('a product word (%s) offers no page', (q) => {
    expect(ids(q)).toEqual([]);
  });

  it('one letter offers nothing and short words get no typo tolerance', () => {
    expect(ids('g')).toEqual([]);
    expect(ids('sas')).not.toContain('roadside');
  });

  it('caps the rows at 4 and ranks an exact title over a keyword hit', () => {
    expect(matchDestinations('policy', all()).length).toBeLessThanOrEqual(4);
    expect(top('workshops')).toBe('workshops');
  });

  it('normalises case, width and spacing (NFKC)', () => {
    expect(normalizeNavText('  ＭＹ   Garage ')).toBe('my garage');
  });
});

describe('who sees which destination', () => {
  it('derives the audience from the href prefix', () => {
    expect(destinationAudience('/admin')).toBe('admin');
    expect(destinationAudience('/admin/orders')).toBe('admin');
    expect(destinationAudience('/partner/shop')).toBe('shop');
    expect(destinationAudience('/partner/workshop/jobs')).toBe('workshop');
    expect(destinationAudience('/partner/delivery')).toBe('delivery_agent');
    expect(destinationAudience('/partners/apply/seller')).toBe('all');
    expect(destinationAudience('/administrator')).toBe('all');
  });

  const PORTALS = ['admin', 'shop', 'workshop', 'delivery_agent'] as const;
  const visible = (role: NavRole | null) =>
    SITE_DESTINATIONS.filter((d) => canSeeDestination(d.href, role)).map((d) => d.href);

  it('guests see public pages and sign in; never account pages or portals', () => {
    const v = visible(null);
    expect(v).toContain('/login');
    expect(v).toContain('/partners/apply/seller');
    expect(v.some((h) => h.startsWith('/account'))).toBe(false);
    expect(v.some((h) => h.startsWith('/admin') || h.startsWith('/partner/'))).toBe(false);
    expect(v).not.toContain('/partners/status');
  });

  it('customers see their account pages, never sign in or a portal', () => {
    const v = visible('customer');
    expect(v).toContain('/account/orders');
    expect(v).toContain('/partners/status');
    expect(v).not.toContain('/login');
    expect(v.some((h) => h.startsWith('/admin') || h.startsWith('/partner/'))).toBe(false);
  });

  it.each(PORTALS)('%s sees only its own portal pages', (role) => {
    const v = visible(role);
    for (const d of SITE_DESTINATIONS) {
      const a = destinationAudience(d.href);
      if ((PORTALS as readonly string[]).includes(a)) expect(v.includes(d.href), d.href).toBe(a === role);
    }
    const own = SITE_DESTINATIONS.filter((d) => destinationAudience(d.href) === role);
    expect(own.length).toBeGreaterThan(0);
  });

  it('a workshop account is never offered the Mechanic Network (founder 2026-12-06); everyone else is', () => {
    expect(visible('workshop')).not.toContain('/mechanics');
    for (const role of [null, 'customer', 'shop', 'admin', 'delivery_agent'] as const)
      expect(visible(role), String(role)).toContain('/mechanics');
    expect(canSeeDestination('/ustaad/jobs', 'workshop')).toBe(false);
    expect(canSeeDestination('/mechanicsville', 'workshop')).toBe(true);
    expect(isMechanicNetworkPath('/mechanics?x=1')).toBe(true);
    expect(isMechanicNetworkPath('/hi/ustaad')).toBe(false);
  });

  it('admin sections are read from the path', () => {
    expect(adminSectionOf('/admin')).toBe('overview');
    expect(adminSectionOf('/admin/refunds')).toBe('refunds');
    expect(adminSectionOf('/administrator')).toBeNull();
    expect(adminSectionOf('/shop')).toBeNull();
  });

  it('every built-in id is a valid analytics id and unique', () => {
    const seen = new Set<string>();
    for (const d of SITE_DESTINATIONS) {
      expect(d.id).toMatch(/^[a-z][a-z0-9_]{1,39}$/);
      expect(seen.has(d.id)).toBe(false);
      seen.add(d.id);
      expect(isSafeInternalHref(d.href)).toBe(true);
    }
  });
});

describe('internal hrefs only', () => {
  it.each(['/', '/shop', '/account/orders', '/shop?category=batteries', '/workshops#map'])(
    '%s is fine',
    (h) => {
      expect(isSafeInternalHref(h)).toBe(true);
    },
  );
  it.each(['//evil.com', 'https://evil.com', 'javascript:alert(1)', '/\\evil.com', 'shop', '/a b', ''])(
    '%s is refused',
    (h) => {
      expect(isSafeInternalHref(h)).toBe(false);
    },
  );
});

describe('admin overrides', () => {
  it('cleans a document: unknown ids dropped, keywords trimmed and capped, unsafe custom hrefs refused', () => {
    const r = cleanSearchNavOverrides({
      entries: {
        my_garage: {
          hidden: false,
          titleEn: ' Garage ',
          titleHi: 'गैराज',
          keywords: [' Vehicle ', '', 'x'.repeat(200)],
        },
        nope: { hidden: true },
      },
      custom: [],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.value.entries)).toEqual(['my_garage']);
    expect(r.value.entries.my_garage?.titleEn).toBe('Garage');
    expect(r.value.entries.my_garage?.keywords).toEqual(['vehicle']);

    const bad = cleanSearchNavOverrides({
      entries: {},
      custom: [{ id: 'x1', href: '//evil.com', titleEn: 'X', titleHi: 'X', keywords: [] }],
    });
    expect(bad.ok).toBe(false);
  });

  it('a custom destination needs both titles (English and Hindi)', () => {
    const r = cleanSearchNavOverrides({
      entries: {},
      custom: [{ id: 'diwali', href: '/offers', titleEn: 'Diwali sale', titleHi: '', keywords: ['diwali'] }],
    });
    expect(r.ok).toBe(false);
  });

  it('applies hide, retitle, extra keywords and custom rows; staff custom rows stay hidden from guests', () => {
    const r = cleanSearchNavOverrides({
      entries: { roadside: { hidden: true }, my_garage: { titleEn: 'Garage', keywords: ['parking'] } },
      custom: [
        { id: 'diwali', href: '/offers', titleEn: 'Diwali sale', titleHi: 'दिवाली सेल', keywords: ['diwali'] },
        { id: 'leak', href: '/admin/orders', titleEn: 'Orders', titleHi: 'ऑर्डर', keywords: ['leak'] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const list = applySearchNavOverrides(all(), r.value, 'en');
    expect(list.find((c) => c.id === 'roadside')).toBeUndefined();
    expect(list.find((c) => c.id === 'my_garage')?.title).toBe('Garage');
    expect(matchDestinations('parking', list)[0]?.id).toBe('my_garage');
    expect(matchDestinations('diwali', list)[0]?.id).toBe('custom_diwali');
    const leak = list.find((c) => c.id === 'custom_leak');
    expect(leak && canSeeDestination(leak.href, null)).toBe(false);
  });
});
