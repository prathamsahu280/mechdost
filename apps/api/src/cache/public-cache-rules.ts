/**
 * What the public response cache keeps, for how long, and which writes clear it (egress pass 3, decision 2026-12-08;
 * spec 16 "Database egress" has the same tables for people).
 *
 * READ_POLICIES: public, anonymous GETs only. Each lists the query parameters its handler reads; any other parameter is
 * left out of the key (the handler ignores it too), so random "cache-busting" parameters cannot fill Redis.
 *
 * WRITE_RULES: every mutating route of the API (POST/PUT/PATCH/DELETE, also the webhooks) must match one rule, either
 * with the tags it can change or explicitly with none. `test/public-cache-rules.test.ts` builds the whole app and fails
 * on any mutating route no rule matches, so a new write path cannot silently leave a stale price behind.
 */
import type { WebTag } from '../revalidate';

export const CACHE_TAGS = ['catalogue', 'content', 'site', 'workshops', 'roadside', 'ustaad-access'] as const;
export type CacheTag = (typeof CACHE_TAGS)[number];

/** Which website cache tags follow each API cache tag (apps/web/src/lib/revalidate-request.ts). */
export const WEB_TAGS: Readonly<Record<CacheTag, readonly WebTag[]>> = {
  catalogue: ['catalogue'],
  content: ['content'],
  site: ['site-layout', 'company'],
  workshops: ['workshops'],
  roadside: ['roadside-city'],
  'ustaad-access': ['ustaad-access'],
};

export interface ReadPolicy {
  name: string;
  /** Full request path, `/v1/...`. */
  path: RegExp;
  ttlSeconds: number;
  tags: readonly CacheTag[];
  /** Query parameters the handler reads (the key is built from these only). */
  params: readonly string[];
  /** Handler defaults, so `?locale=en` and no locale share one entry. */
  defaults?: Readonly<Record<string, string>>;
  /** Numeric parameters the handler rounds to this many decimals (the key rounds the same way). */
  round?: Readonly<Record<string, number>>;
}

/** Coordinates in public workshop searches: 3 decimals (about 110 m), in the key and in the handler alike. */
export const COORD_DECIMALS = 3;
export const roundCoord = (v: number) => Number(v.toFixed(COORD_DECIMALS));

const LOCALE_EN = { locale: 'en' } as const;

export const READ_POLICIES: readonly ReadPolicy[] = [
  {
    name: 'catalogue-list',
    path: /^\/v1\/catalogue\/products$/,
    ttlSeconds: 120,
    tags: ['catalogue'],
    params: [
      'available',
      'brand',
      'category',
      'city',
      'cursor',
      'limit',
      'locale',
      'pincode',
      'q',
      'segment',
      'sort',
      'vehicle',
    ],
    defaults: LOCALE_EN,
  },
  {
    // Area-name search (decision 2026-12-13): answers carry delivery and roadside status per PIN, so PIN, workshop and
    // roadside writes clear it (admin/pincodes -> catalogue, workshops; admin/roadside -> roadside).
    name: 'geo-localities',
    path: /^\/v1\/geo\/localities$/,
    ttlSeconds: 300,
    tags: ['catalogue', 'workshops', 'roadside'],
    params: ['limit', 'locale', 'q'],
    defaults: { locale: 'en', limit: '8' },
  },
  {
    name: 'catalogue-product',
    path: /^\/v1\/catalogue\/products\/[^/]+$/,
    ttlSeconds: 120,
    tags: ['catalogue'],
    params: ['city', 'locale', 'pincode'],
    defaults: LOCALE_EN,
  },
  {
    // Price history (founder 2026-12-15): day and price of one pack; today's point is the live price, so the answer
    // follows stock and price writes within the same tag as the product page.
    name: 'catalogue-price-history',
    path: /^\/v1\/catalogue\/products\/[^/]+\/price-history$/,
    ttlSeconds: 120,
    tags: ['catalogue'],
    params: ['city', 'sku'],
  },
  {
    name: 'catalogue-categories',
    path: /^\/v1\/catalogue\/categories$/,
    ttlSeconds: 300,
    tags: ['catalogue'],
    params: ['locale'],
    defaults: LOCALE_EN,
  },
  {
    name: 'catalogue-segments',
    path: /^\/v1\/catalogue\/segments$/,
    ttlSeconds: 300,
    tags: ['catalogue'],
    params: ['locale'],
    defaults: LOCALE_EN,
  },
  {
    name: 'search-suggest',
    path: /^\/v1\/search\/suggest$/,
    ttlSeconds: 120,
    tags: ['catalogue'],
    params: ['city', 'locale', 'q'],
    defaults: LOCALE_EN,
  },
  {
    name: 'recommendations',
    path: /^\/v1\/recommendations$/,
    ttlSeconds: 300,
    tags: ['catalogue'],
    params: ['city', 'locale', 'slot', 'slugs'],
    defaults: LOCALE_EN,
  },
  {
    name: 'content',
    path: /^\/v1\/content$/,
    ttlSeconds: 300,
    tags: ['content'],
    params: ['city', 'locale'],
    defaults: LOCALE_EN,
  },
  {
    name: 'content-policy',
    path: /^\/v1\/content\/policies\/[^/]+$/,
    ttlSeconds: 300,
    tags: ['content'],
    params: ['city', 'locale'],
    defaults: LOCALE_EN,
  },
  {
    name: 'site-home-layout',
    path: /^\/v1\/site\/home-layout$/,
    ttlSeconds: 300,
    tags: ['site'],
    params: ['city'],
  },
  {
    name: 'site-search-destinations',
    path: /^\/v1\/site\/search-destinations$/,
    ttlSeconds: 300,
    tags: ['site'],
    params: [],
  },
  {
    // Honest count on the home page (growth item 10): changes with deliveries, so it follows the writes that clear the catalogue.
    name: 'site-social-proof',
    path: /^\/v1\/site\/social-proof$/,
    ttlSeconds: 300,
    tags: ['catalogue'],
    params: ['city', 'locale'],
    defaults: LOCALE_EN,
  },
  { name: 'site-motion', path: /^\/v1\/site\/motion$/, ttlSeconds: 300, tags: ['site'], params: [] },
  { name: 'company', path: /^\/v1\/company$/, ttlSeconds: 300, tags: ['site'], params: [] },
  {
    name: 'roadside-city',
    path: /^\/v1\/roadside\/city$/,
    ttlSeconds: 300,
    tags: ['roadside'],
    params: ['city'],
  },
  {
    name: 'workshops-nearby',
    path: /^\/v1\/workshops$/,
    ttlSeconds: 120,
    tags: ['workshops'],
    params: ['ev', 'lat', 'lng', 'locale', 'mode', 'pickup', 'pincode', 'radiusKm', 'service', 'vehicleType'],
    defaults: LOCALE_EN,
    round: { lat: COORD_DECIMALS, lng: COORD_DECIMALS },
  },
  {
    name: 'workshop-detail',
    path: /^\/v1\/workshops\/[^/]+$/,
    ttlSeconds: 120,
    tags: ['workshops'],
    params: ['locale'],
    defaults: LOCALE_EN,
  },
  {
    name: 'workshop-example-preview',
    path: /^\/v1\/workshop-example-preview$/,
    ttlSeconds: 60,
    tags: ['workshops'],
    params: [],
  },
  {
    // Workshop service types (founder 2026-12-20): the tiles, the sheet and the service pages; the shine switch rides along.
    name: 'service-types',
    path: /^\/v1\/service-types$/,
    ttlSeconds: 60,
    tags: ['workshops'],
    params: ['locale'],
    defaults: LOCALE_EN,
  },
  {
    name: 'ustaad-access',
    path: /^\/v1\/ustaad-access$/,
    ttlSeconds: 60,
    tags: ['ustaad-access'],
    params: [],
  },
];

export function readPolicyFor(path: string): ReadPolicy | null {
  return READ_POLICIES.find((p) => p.path.test(path)) ?? null;
}

/**
 * The cache key's query part: the policy's parameters in a fixed order, defaults filled in, others dropped. Null (do not
 * cache) when a parameter appears more than once: the handler's reading of that is not ours to guess.
 */
export function normaliseQuery(policy: ReadPolicy, search: URLSearchParams): string | null {
  const parts: string[] = [];
  for (const name of [...policy.params].sort()) {
    const values = search.getAll(name);
    if (values.length > 1) return null;
    let value = values[0] ?? policy.defaults?.[name];
    const decimals = policy.round?.[name];
    if (decimals !== undefined && value !== undefined && value !== '') {
      const n = Number(value);
      // Not a number: left as typed (the handler answers 400, which is never stored).
      if (Number.isFinite(n)) value = String(Number(n.toFixed(decimals)));
    }
    if (value !== undefined && value !== '') parts.push(`${name}=${encodeURIComponent(value)}`);
  }
  return parts.join('&');
}

const ALL: readonly CacheTag[] = CACHE_TAGS;
const NONE: readonly CacheTag[] = [];

export interface WriteRule {
  path: RegExp;
  tags: readonly CacheTag[];
  why: string;
  /**
   * Website tags to refresh, when not simply those following `tags` (WEB_TAGS). The content, site and company routes
   * refresh their own website tags already (precisely, at once), so their rules refresh none here (no duplicate calls).
   */
  web?: readonly WebTag[];
}

/** First match wins: narrow rules before broad ones. */
export const WRITE_RULES: readonly WriteRule[] = [
  // ── Settings change many public answers (motion switches, labour promise, mechanic price, roadside fees …).
  {
    path: /^\/v1\/admin\/settings(\/|$)/,
    tags: ALL,
    why: 'admin settings feed several public answers',
    // The settings route refreshes `site-layout` itself on a motion switch; company details are not settings.
    web: ['catalogue', 'workshops', 'roadside-city', 'ustaad-access', 'content'],
  },
  // ── Catalogue: products, variants, prices, stock, photos, categories, brands, groups, offers, shops.
  {
    path: /^\/v1\/admin\/service-types(\/|$)/,
    tags: ['workshops'],
    why: 'the service tiles and service pages',
  },
  { path: /^\/v1\/admin\/catalogue(\/|$)/, tags: ['catalogue'], why: 'products, categories, brands, photos' },
  { path: /^\/v1\/admin\/prices(\/|$)/, tags: ['catalogue'], why: 'admin city and PIN prices' },
  { path: /^\/v1\/admin\/price-requests(\/|$)/, tags: ['catalogue'], why: 'shop price requests approved' },
  { path: /^\/v1\/admin\/shops(\/|$)/, tags: ['catalogue'], why: 'shop pause/suspend hides its offers' },
  { path: /^\/v1\/admin\/recommendation-rules(\/|$)/, tags: ['catalogue'], why: 'goes-well-with rules' },
  {
    path: /^\/v1\/admin\/product-boosts(\/|$)/,
    tags: ['catalogue'],
    why: 'boosts, pins and the Sponsored tag change listings',
  },
  {
    path: /^\/v1\/admin\/coupons(\/|$)/,
    tags: ['catalogue'],
    why: 'the offers page and the first order offer on the home page and /raipur',
  },
  { path: /^\/v1\/admin\/orders(\/|$)/, tags: ['catalogue'], why: 'reject/reroute releases stock' },
  {
    path: /^\/v1\/admin\/reviews(\/|$)/,
    tags: ['catalogue', 'workshops'],
    why: 'moderation changes ratings',
  },
  { path: /^\/v1\/my-reviews(\/|$)/, tags: ['catalogue', 'workshops'], why: 'a review can change a rating' },
  {
    path: /^\/v1\/admin\/(pincodes|pincode-areas)(\/|$)/,
    tags: ['catalogue', 'workshops'],
    why: 'PIN coverage and centroids',
  },
  {
    path: /^\/v1\/admin\/(partner-applications|partner-invites|agreements)(\/|$)/,
    tags: ['catalogue', 'workshops'],
    why: 'an approval opens a shop or workshop',
  },
  { path: /^\/v1\/shop\/(team|staff)(\/|$)/, tags: NONE, why: 'shop staff only' },
  { path: /^\/v1\/shop(\/|$)/, tags: ['catalogue'], why: 'shop stock, prices, hours, busy, orders' },
  { path: /^\/v1\/shops\/[^/]+\/inventory(\/|$)/, tags: ['catalogue'], why: 'shop stock and prices' },
  { path: /^\/v1\/shop-onboarding(\/|$)/, tags: ['catalogue'], why: 'shop products during onboarding' },
  // Found by the stock guard in test/public-cache-rules.test.ts (review 2026-12-08): accepting a quote places an order
  // (stock reserved); a refund decision can put committed stock back.
  {
    path: /^\/v1\/quotes\/[^/]+\/accept$/,
    tags: ['catalogue'],
    why: 'accepting a quote places an order (stock)',
  },
  { path: /^\/v1\/admin\/refunds(\/|$)/, tags: ['catalogue'], why: 'a refund decision can restore stock' },
  { path: /^\/v1\/orders(\/|$)/, tags: ['catalogue'], why: 'placing or cancelling an order moves stock' },
  { path: /^\/v1\/payments(\/|$)/, tags: ['catalogue'], why: 'payment confirms or releases a stock hold' },
  { path: /^\/webhooks\/razorpay$/, tags: ['catalogue'], why: 'payment confirms or releases a stock hold' },
  // ── Content and site configuration.
  { path: /^\/v1\/admin\/content(\/|$)/, tags: ['content'], why: 'site text and policies', web: [] },
  {
    path: /^\/v1\/admin\/(site|company)(\/|$)/,
    tags: ['site'],
    why: 'home layout, search destinations, company',
    web: [],
  },
  // ── Workshops and roadside.
  { path: /^\/v1\/admin\/(workshops|workshop-changes)(\/|$)/, tags: ['workshops'], why: 'workshop profiles' },
  { path: /^\/v1\/admin\/roadside(\/|$)/, tags: ['roadside'], why: 'roadside switch per city' },
  { path: /^\/v1\/workshop\/roadside(\/|$)/, tags: ['roadside'], why: 'workshop roadside availability' },
  {
    path: /^\/v1\/mechanic\/roadside(\/|$)/,
    tags: ['roadside'],
    why: 'mechanic roadside availability (nearby help)',
  },
  { path: /^\/v1\/workshop(\/|$)/, tags: ['workshops'], why: 'workshop profile, hours, home service, slots' },
  // ── Mechanic Network access switch.
  { path: /^\/v1\/admin\/ustaad\/settings(\/|$)/, tags: ['ustaad-access'], why: 'network access mode' },
  // ── Writes that change nothing a public cached answer shows.
  {
    path: /^\/v1\/(auth|me|sessions|events|assistant|support|support-guest|support-threads|notices|privacy|coins|savings|my-refunds|cod|checkout|quotes|quote-photos|service-requests|service-photos|roadside|garage|ustaad|ustaad-attest|business-applications|partner-applications|partner-invites|delivery-invites|delivery-agent-applications|agent|delivery|pincode-waitlist|recently-viewed|wa-links|devices|refunds|payouts|support-photos|product-photos)(\/|$)/,
    tags: NONE,
    why: 'own account, conversations, requests and analytics; product photo writes go through admin or shop routes',
  },
  {
    path: /^\/v1\/admin\/(staff|customers|notifications|campaigns|support|usage|ops-health|ops|exports|assistant|garage|vehicles|quotes|service-requests|business-applications|errors|audit|mechanics|ustaad|coins|delivery|scope|analytics|cod|cod-requests|code-attempts|payouts|me)(\/|$)/,
    tags: NONE,
    why: 'staff tools whose data no cached public answer shows',
  },
  // A staff Approve/Route button that acted sets `cacheWriteTags` itself (catalogue, workshops), so ordinary chat
  // messages never clear the cache (2026-12-10).
  { path: /^\/webhooks\/whatsapp$/, tags: NONE, why: 'messages; staff buttons clear their own tags' },
];

export function writeRuleFor(path: string): WriteRule | null {
  return WRITE_RULES.find((r) => r.path.test(path)) ?? null;
}

export function writeTagsFor(path: string): readonly CacheTag[] | null {
  return writeRuleFor(path)?.tags ?? null;
}

/** Website tags a write refreshes: the rule's own list, else those following its API tags. */
export function webTagsFor(rule: Pick<WriteRule, 'tags' | 'web'>): readonly WebTag[] {
  return rule.web ?? [...new Set(rule.tags.flatMap((t) => WEB_TAGS[t]))];
}
