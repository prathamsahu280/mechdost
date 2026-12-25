import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import robots from '../src/app/robots';
import { DEMO_PRODUCTS } from '../src/demo/catalogue';
import { DEMO_WORKSHOPS } from '../src/demo/workshops';
import type { ProductView } from '../src/lib/catalogue/view';
import { absoluteUrl, metaDescription, siteOrigin } from '../src/lib/seo';
import {
  CATEGORY_PATHS,
  PRIVATE_PATHS,
  STATIC_PATHS,
  sitemapEntries,
  subCategoryPaths,
} from '../src/lib/sitemap-entries';
import {
  breadcrumbLd,
  jsonLdText,
  organizationLd,
  productLd,
  rupeesText,
  workshopLd,
} from '../src/lib/structured-data';

const page = (path: string) => {
  const base =
    path === '/'
      ? ''
      : (path.split('?')[0] ?? '').replace(/^\/partners\/apply\/[a-z_]+$/, '/partners/apply/[kind]');
  return new URL(`../src/app/[locale]${base}/page.tsx`, import.meta.url);
};

const product: ProductView = {
  variants: [],
  defaultSku: null,
  sizes: null,
  slug: 'castrol-activ-4t-20w40-900ml',
  sku: 'CAS-ACT4T-0900',
  brand: 'Castrol',
  name: 'Activ 4T 20W40 900 ml',
  category: { key: 'lubricants', slug: 'lubricants', name: 'Lubricants' },
  spec: 'Engine oil for 2W · 20W40 · 900 ml',
  compatibility: null,
  vehicleTypes: ['2W'],
  segments: [],
  price: { pricePaise: 44_005, mrpPaise: 47_500 },
  mrpFrom: null,
  pack: null,
  availability: 'in_stock',
  leadDays: 1,
  highlights: [],
  rating: null,
  popular: false,
  photo: null,
  description: null,
  seller: 'Raipur Lubes',
  countryOfOrigin: null,
  partNumbers: [{ kind: 'mpn', value: 'ACT4T-900' }],
  partReference: 'CAS-ACT4T-0900',
  shippingPaise: null,
  attributeSet: null,
  attributes: {},
  warranty: null,
  boughtBy: null,
};

describe('SEO helpers', () => {
  it('builds absolute URLs from the site origin, home as the bare origin', () => {
    expect(absoluteUrl('/')).toBe(siteOrigin());
    expect(absoluteUrl('/hi/shop')).toBe(`${siteOrigin()}/hi/shop`);
  });

  it('trims long descriptions at a word with an ellipsis', () => {
    const long = 'Engine oil '.repeat(30);
    const out = metaDescription(long);
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out.endsWith('…')).toBe(true);
    expect(metaDescription('  short   text ')).toBe('short text');
  });

  it('prints rupees from integer paise without floating maths', () => {
    expect(rupeesText(44_005)).toBe('440.05');
    expect(rupeesText(100)).toBe('1.00');
    expect(rupeesText(7)).toBe('0.07');
  });

  it('escapes < so text cannot close the script tag', () => {
    expect(jsonLdText({ name: '</script><script>x' })).not.toContain('</script>');
  });
});

const bareWorkshop: Parameters<typeof workshopLd>[0] = {
  id: 'w1',
  slug: 'sharma-motors',
  name: 'Sharma Motors',
  area: 'Tatibandh',
  address: 'GE Road, Raipur',
  pincode: '492099',
  lat: 21.25,
  lng: 81.6,
  distanceKm: 0,
  vehicleTypes: ['2W'],
  evBasic: false,
  pickup: false,
  hours: { open: '09:00', close: '19:00', days: [] },
  ratingAvg: null,
  ratingCount: 0,
  gstRegistered: false,
  home: null,
  services: [],
  verifiedSinceYear: null,
};

describe('structured data', () => {
  it('marks up a priced product with an INR offer and its part number', () => {
    const ld = productLd(product, '/shop/castrol-activ-4t-20w40-900ml', 'Lubricants');
    expect(ld).toMatchObject({
      '@type': 'Product',
      name: 'Castrol Activ 4T 20W40 900 ml',
      brand: { name: 'Castrol' },
      mpn: 'ACT4T-900',
      offers: { price: '440.05', priceCurrency: 'INR', availability: 'https://schema.org/InStock' },
    });
    expect(ld).not.toHaveProperty('aggregateRating');
  });

  it('several sizes become an aggregate offer: lowest and highest price, count of sold sizes', () => {
    const size = (sku: string, price: number | null) => ({
      sku,
      label: sku,
      pricePaise: price,
      mrpPaise: price === null ? null : price + 10_000,
      priceOnRequest: price === null,
      inStock: price !== null,
      leadDays: 2,
      shippingPaise: null,
      pack: null,
    });
    const ld = productLd(
      { ...product, variants: [size('A', 330_000), size('B', 280_000), size('C', null)] },
      '/shop/ceat-milaze-x3',
      null,
    );
    expect(ld).toMatchObject({
      offers: {
        '@type': 'AggregateOffer',
        lowPrice: '2800.00',
        highPrice: '3300.00',
        priceCurrency: 'INR',
        offerCount: 2,
      },
    });
  });

  it('a single size keeps the plain offer', () => {
    expect(productLd({ ...product, variants: [] }, '/shop/x', null)).toMatchObject({
      offers: { '@type': 'Offer' },
    });
  });

  it('marks up an average only from 3 approved reviews, for a product and a workshop alike', () => {
    const at = (count: number) => productLd({ ...product, rating: { avg: 4.5, count } }, '/shop/x', null);
    expect(at(2)).not.toHaveProperty('aggregateRating');
    expect(at(3)).toMatchObject({ aggregateRating: { ratingValue: '4.5', reviewCount: 3 } });
    const place = (ratingCount: number) =>
      workshopLd({ ...bareWorkshop, ratingAvg: 4.5, ratingCount }, '/w/x');
    expect(place(2)).not.toHaveProperty('aggregateRating');
    expect(place(3)).toMatchObject({ aggregateRating: { ratingValue: '4.5', reviewCount: 3 } });
  });

  it('adds the rating only when there are reviews', () => {
    const rated = productLd({ ...product, rating: { avg: 4.25, count: 12 } }, '/shop/x', null);
    expect(rated).toMatchObject({ aggregateRating: { ratingValue: '4.3', reviewCount: 12 } });
    const none = productLd({ ...product, rating: { avg: 0, count: 0 } }, '/shop/x', null);
    expect(none).not.toHaveProperty('aggregateRating');
  });

  it('marks up a product with no price as a Product with no offers (live audit 2026-11-22 item 7)', () => {
    for (const view of [
      { ...product, availability: 'on_request' as const },
      { ...product, price: null },
    ]) {
      const ld = productLd(view, '/shop/x', null);
      expect(ld).toMatchObject({
        '@type': 'Product',
        name: 'Castrol Activ 4T 20W40 900 ml',
        brand: { name: 'Castrol' },
      });
      expect(ld).not.toHaveProperty('offers');
      expect(ld).not.toHaveProperty('aggregateRating');
    }
  });

  it('marks up a workshop as AutoRepair with hours, price range and no phone number', () => {
    const ld = workshopLd(
      {
        id: 'w1',
        slug: 'sharma-motors',
        name: 'Sharma Motors',
        area: 'Shankar Nagar',
        address: 'Shankar Nagar, Raipur',
        pincode: '492007',
        lat: 21.25,
        lng: 81.65,
        distanceKm: 2,
        vehicleTypes: ['4W'],
        evBasic: false,
        pickup: true,
        hours: { open: '09:00', close: '19:00', days: [1, 2, 3, 4, 5, 6] },
        ratingAvg: null,
        ratingCount: 0,
        gstRegistered: true,
        home: null,
        services: [
          {
            key: 'general',
            title: 'General service',
            included: null,
            lowPaise: 99_900,
            highPaise: 249_900,
            minMinutes: 60,
            maxMinutes: 180,
            vehicleType: '4W',
            homeAvailable: false,
          },
        ],
      },
      '/workshops/sharma-motors',
    );
    expect(ld).toMatchObject({
      '@type': 'AutoRepair',
      address: { postalCode: '492007', addressCountry: 'IN' },
      priceRange: '₹999–₹2499',
      openingHoursSpecification: [
        { dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] },
      ],
    });
    expect(ld).not.toHaveProperty('aggregateRating');
    expect(JSON.stringify(ld)).not.toContain('telephone');
  });

  it('numbers breadcrumb items from 1 with absolute URLs', () => {
    const ld = breadcrumbLd([
      { name: 'Home', path: '/' },
      { name: 'Shop', path: '/shop' },
    ]);
    expect(ld).toMatchObject({
      itemListElement: [
        { position: 1, item: siteOrigin() },
        { position: 2, item: `${siteOrigin()}/shop` },
      ],
    });
  });

  it('names the operator with the support line', () => {
    expect(organizationLd()).toMatchObject({
      name: 'MechDost',
      contactPoint: { telephone: '+917978776551' },
    });
  });

  it('names our Instagram page once staff filled it, and no page before that (founder 2026-12-25)', () => {
    expect(organizationLd()).not.toHaveProperty('sameAs');
    const page = 'https://www.instagram.com/some.page/';
    expect(organizationLd('+917978776551', [page])).toMatchObject({ sameAs: [page] });
  });
});

describe('sitemap and robots', () => {
  it('lists every public page and demo record in both languages with hreflang pairs', async () => {
    const entries = await sitemapEntries();
    const urls = new Set(entries.map((e) => e.url));
    for (const path of [...STATIC_PATHS, ...CATEGORY_PATHS]) {
      expect(urls.has(absoluteUrl(path))).toBe(true);
      expect(urls.has(absoluteUrl(path === '/' ? '/hi' : `/hi${path}`))).toBe(true);
    }
    for (const p of DEMO_PRODUCTS) expect(urls.has(absoluteUrl(`/hi/shop/${p.slug}`))).toBe(true);
    // Demo workshops are not real businesses: never listed.
    for (const w of DEMO_WORKSHOPS) expect(urls.has(absoluteUrl(`/workshops/${w.slug}`))).toBe(false);
    expect(urls.size).toBe(entries.length);
    const shop = entries.find((e) => e.url === absoluteUrl('/shop'));
    expect(shop?.alternates?.languages).toEqual({
      en: absoluteUrl('/shop'),
      hi: absoluteUrl('/hi/shop'),
      'x-default': absoluteUrl('/shop'),
    });
  });

  it('lists only pages that exist and are indexable', () => {
    for (const path of STATIC_PATHS) {
      const file = page(path);
      expect(existsSync(file), path).toBe(true);
      const source = readFileSync(file, 'utf8');
      expect(source, path).not.toMatch(/robots: \{ index: false(, follow: false)? \}/);
      expect(source, path).toContain('alternatesFor(');
    }
  });

  it('blocks private screens in both languages, never the public pages', () => {
    const rules = robots().rules;
    const rule = Array.isArray(rules) ? rules[0] : rules;
    const disallow = [rule?.disallow ?? []].flat();
    for (const p of PRIVATE_PATHS) {
      expect(disallow).toContain(p);
      expect(disallow).toContain(`/hi${p}`);
    }
    const allow = [rule?.allow ?? []].flat();
    // Google's rule: the longest matching rule wins (an Allow beats a shorter Disallow).
    const longest = (list: string[], path: string) =>
      Math.max(-1, ...list.filter((r) => path.startsWith(r)).map((r) => r.length));
    const blocked = (path: string) => longest(disallow, path) > longest(allow, path);
    expect(blocked('/quotes/QT-RPR-2026-ABC123'), 'quote records stay blocked').toBe(true);
    expect(blocked('/hi/quotes/new'), 'Hindi bulk orders page').toBe(false);
    for (const path of [...STATIC_PATHS, ...CATEGORY_PATHS, '/shop/x', '/workshops/x'])
      expect(blocked(path), path).toBe(false);
    expect(robots().sitemap).toBe(absoluteUrl('/sitemap.xml'));
  });

  it('asks AI-training and SEO-tool crawlers to stay out, and no search engine or link-preview fetcher', () => {
    const rules = [robots().rules].flat();
    const star = rules.find((r) => r.userAgent === '*');
    expect(star, 'the * group stays first').toBe(rules[0]);
    const named = rules.filter((r) => r.userAgent !== '*');
    const agents = named.flatMap((r) => [r.userAgent ?? []].flat());
    for (const bot of [
      'GPTBot',
      'ChatGPT-User',
      'CCBot',
      'ClaudeBot',
      'anthropic-ai',
      'Google-Extended',
      'Bytespider',
      'PerplexityBot',
      'Amazonbot',
      'meta-externalagent',
      'cohere-ai',
      'Diffbot',
      'AhrefsBot',
      'SemrushBot',
      'MJ12bot',
      'DotBot',
      'BLEXBot',
      'PetalBot',
      'DataForSeoBot',
    ])
      expect(agents, bot).toContain(bot);
    for (const r of named) expect(r.disallow).toBe('/');
    // Real search engines and share-card fetchers must keep following the `*` group.
    for (const ok of [
      'Googlebot',
      'Bingbot',
      'DuckDuckBot',
      'Applebot',
      'YandexBot',
      'Baiduspider',
      'facebookexternalhit',
      'WhatsApp',
      'Twitterbot',
      'TelegramBot',
      'LinkedInBot',
      'Slackbot',
    ])
      expect(
        agents.map((a) => a.toLowerCase()),
        ok,
      ).not.toContain(ok.toLowerCase());
    expect(star?.disallow).not.toContain('/');
    expect(robots().sitemap).toBe(absoluteUrl('/sitemap.xml'));
  });

  // Not `/admin`: robots.txt is public and that address answers 404 (founder 2026-12-22, `admin-hidden.test.ts`).
  it('every noindex page sits under a blocked path', () => {
    const noindex = [
      '/account',
      '/cart',
      '/checkout',
      '/compare',
      '/login',
      '/notifications',
      '/orders/x',
      '/service/x',
      '/quotes/x',
      '/partner/shop',
      '/partner/workshop',
      '/partners/status',
      '/partners/invite/x',
      '/partners/applications/x',
    ];
    for (const path of noindex)
      expect(
        PRIVATE_PATHS.some((d) => path.startsWith(d)),
        path,
      ).toBe(true);
  });
});

describe('indexing is open in every data mode (user 2026-11-19)', () => {
  it('the layout never sets a site-wide noindex', () => {
    const layout = readFileSync(join(__dirname, '..', 'src', 'app', '[locale]', 'layout.tsx'), 'utf8');
    expect(layout).not.toMatch(/robots:/);
  });
  it('sitemap.xml lists the public pages', async () => {
    const { default: sitemap } = await import('../src/app/sitemap');
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain(absoluteUrl('/'));
    expect(urls).toContain(absoluteUrl('/hi/shop'));
  });
  it('roadside help and the delivery partner form are listed; the network and My Garage stay out (noindex)', () => {
    // Audit 2026-12-02. /ustaad (spec 23 § 13) and /garage are signed-in, noindex screens: never in the sitemap.
    expect(STATIC_PATHS).toContain('/roadside');
    expect(STATIC_PATHS).toContain('/partners/apply/delivery_agent');
    expect(STATIC_PATHS).not.toContain('/ustaad');
    expect(STATIC_PATHS).not.toContain('/garage');
  });
  it('the network home and the not-found page have their own titles (en + hi), never the home title', () => {
    const ustaad = readFileSync(
      join(__dirname, '..', 'src', 'app', '[locale]', 'ustaad', 'page.tsx'),
      'utf8',
    );
    expect(ustaad).toMatch(/title: shell\('brand'\), description: home\('lead'\), robots/);
    const rest = readFileSync(join(__dirname, '..', 'src', 'app', '[locale]', 'not-found.tsx'), 'utf8');
    expect(rest).toMatch(/namespace: 'pages\.notFound'/);
    expect(rest).toContain("title: t('title')");
    expect(hi.pages.notFound.title).toMatch(/[ऀ-ॿ]/);
  });
  it('the Bulk orders page is indexable and listed', () => {
    expect(STATIC_PATHS).toContain('/quotes/new');
    expect(en.seo.bulkTitle).toContain('{region}');
    expect(hi.seo.bulkDescription).toMatch(/[ऀ-ॿ]/);
  });
});

describe('sub-category landing pages in the sitemap (decisions 2026-11-30 "Shop crawl path")', () => {
  it('lists sub-categories of a known category that have live products, never empty or orphan ones', () => {
    expect(
      subCategoryPaths([
        { slug: 'lubricants', parentSlug: null, liveProducts: 5 },
        { slug: 'car-engine-oil', parentSlug: 'lubricants', liveProducts: 62 },
        { slug: 'inverter-ups', parentSlug: 'batteries', liveProducts: 0 },
        { slug: 'stray', parentSlug: 'unknown-parent', liveProducts: 9 },
      ]),
    ).toEqual(['/shop?category=car-engine-oil']);
  });
});
