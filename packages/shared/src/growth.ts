/**
 * Startup growth analytics (Admin → Analytics → Growth; founder 2026-12-01; research `docs/research/startup-analytics.md`).
 * Pure, dependency-light helpers shared by the browser (traffic source of a session, page section), the worker rollup
 * (metric keys) and the API/UI (period bucketing, ratios, drop-offs). Zod lives in `growth-api.ts`, so the browser
 * pieces stay tiny. Every day is an IST calendar day (`YYYY-MM-DD`); weeks start Monday IST; months are IST months.
 */

// ── Traffic source of a session (browser; no personal data: a group, UTM codes and a host) ──────────────────────────

export const TRAFFIC_GROUPS = ['direct', 'search', 'social', 'whatsapp', 'referral', 'campaign'] as const;
export type TrafficGroup = (typeof TRAFFIC_GROUPS)[number];

/** A UTM value as stored: lower case, letters/digits/`_.-`, ≤ 40 characters; anything else is dropped. */
export const UTM_CODE = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
export const HOST = /^[a-z0-9.-]{1,80}$/;

export interface TrafficSource {
  srcGroup: TrafficGroup;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  /** Which link inside a campaign (the WhatsApp bot: signup|product|faq|order|support|page). */
  utmContent?: string;
  refHost?: string;
}

const SEARCH_HOSTS = /(^|\.)(google|bing|duckduckgo|yahoo|yandex|ecosia|baidu)\./u;
const SOCIAL_HOSTS =
  /(^|\.)(facebook|fb|instagram|t|twitter|x|linkedin|youtube|reddit|pinterest|threads|snapchat|sharechat|quora)\.(com|co|in|net)$|(^|\.)(lnkd\.in|youtu\.be|m\.facebook\.com)$/u;
const WHATSAPP_HOSTS = /(^|\.)(whatsapp\.com|wa\.me)$/u;

function utm(value: string | null): string | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase().slice(0, 40);
  if (!UTM_CODE.test(v) || /\d{7,}/u.test(v)) return undefined;
  return v;
}

/**
 * Where a session came from: UTM parameters win (group `campaign`, or `whatsapp`/`social`/`search` when the source says
 * so), else the referrer host; our own host or no referrer is `direct`. Only the host of the referrer is kept.
 */
export function classifyTrafficSource(input: {
  search: string;
  referrer: string;
  selfHost: string;
}): TrafficSource {
  const params = new URLSearchParams(input.search);
  const utmSource = utm(params.get('utm_source'));
  const utmMedium = utm(params.get('utm_medium'));
  const utmCampaign = utm(params.get('utm_campaign'));
  const utmContent = utm(params.get('utm_content'));
  let refHost: string | undefined;
  try {
    const h = input.referrer ? new URL(input.referrer).hostname.toLowerCase().replace(/^www\./u, '') : '';
    refHost = h && HOST.test(h) && h !== input.selfHost.replace(/^www\./u, '') ? h : undefined;
  } catch {
    refHost = undefined;
  }
  const byHost = (host: string): TrafficGroup =>
    WHATSAPP_HOSTS.test(host) || host === 'whatsapp'
      ? 'whatsapp'
      : SEARCH_HOSTS.test(`${host}.`) || ['google', 'bing'].includes(host)
        ? 'search'
        : SOCIAL_HOSTS.test(host) || ['facebook', 'instagram', 'youtube', 'twitter', 'x'].includes(host)
          ? 'social'
          : 'referral';
  if (utmSource) {
    const g = byHost(utmSource);
    return {
      srcGroup: g === 'referral' ? 'campaign' : g,
      utmSource,
      ...(utmMedium ? { utmMedium } : {}),
      ...(utmCampaign ? { utmCampaign } : {}),
      ...(utmContent ? { utmContent } : {}),
      ...(refHost ? { refHost } : {}),
    };
  }
  if (!refHost) return { srcGroup: 'direct' };
  return { srcGroup: byHost(refHost), refHost };
}

// ── Page sections (time on page is grouped by these) ─────────────────────────────────────────────────────────────

export const PAGE_SECTIONS = [
  'home',
  'shop',
  'services',
  'ustaad',
  'garage',
  'cart',
  'checkout',
  'account',
  'auth',
  'partner',
  'admin',
  'help',
  'other',
] as const;
export type PageSection = (typeof PAGE_SECTIONS)[number];

const SECTION_OF: Readonly<Record<string, PageSection>> = {
  shop: 'shop',
  products: 'shop',
  category: 'shop',
  categories: 'shop',
  search: 'shop',
  brands: 'shop',
  services: 'services',
  service: 'services',
  workshops: 'services',
  book: 'services',
  roadside: 'services',
  ustaad: 'ustaad',
  garage: 'garage',
  cart: 'cart',
  checkout: 'checkout',
  account: 'account',
  orders: 'account',
  login: 'auth',
  signup: 'auth',
  auth: 'auth',
  seller: 'partner',
  shop_portal: 'partner',
  workshop: 'partner',
  partner: 'partner',
  partners: 'partner',
  delivery: 'partner',
  admin: 'admin',
  help: 'help',
  support: 'help',
  about: 'help',
  policies: 'help',
  contact: 'help',
};

/** The section of a locale-free path (`/shop/x` → `shop`, `/` → `home`). */
export function pageSection(path: string): PageSection {
  const first = path
    .split(/[?#]/u, 1)[0]
    ?.split('/')
    .find((s) => s.length > 0);
  if (!first) return 'home';
  return SECTION_OF[first.toLowerCase()] ?? 'other';
}

/** `page_engaged` seconds are capped: a tab left open in the background is not engagement. */
export const PAGE_ENGAGED_MAX_SECONDS = 1800;
/** Session rule (GA4): a gap longer than this between two events of one tab starts a new session. */
export const SESSION_GAP_SECONDS = 1800;
/** A bounce: a session with a single page view and fewer engaged seconds than this. */
export const BOUNCE_ENGAGED_SECONDS = 10;
/** Visitor "new" lookback: no page view in this many days before. */
export const NEW_VISITOR_LOOKBACK_DAYS = 30;
/** Retention points (days after the cohort day). */
export const RETENTION_DAYS = [1, 7, 14, 30] as const;
/** Raw `page_engaged` rows are kept this long (the rollup needs only yesterday). */
export const PAGE_ENGAGED_RETENTION_DAYS = 35;
/** Percentages on fewer people than this are shown as "too few to judge". */
export const SMALL_SAMPLE = 20;

// ── Rollup metric keys (`analytics_daily.metric`) ────────────────────────────────────────────────────────────────

/**
 * Every metric the nightly rollup writes. `period` is `day` unless noted. Counts are integers; durations are whole
 * seconds; `cohort_*` rows are keyed by the cohort day.
 */
export const GROWTH_METRICS = [
  // Acquisition (visitor metrics: consented, non-bot, non-staff)
  'visitors',
  'new_visitors',
  'visitors_r7',
  'visitors_r30',
  'visitors_week', // period week (row on the Monday)
  'visitors_month', // period month (row on the 1st)
  'sessions',
  'page_views',
  'bounces',
  'session_seconds_p50',
  'session_seconds_p75',
  'engaged_seconds_p50', // per section dimension
  'engaged_views', // page_engaged rows per section
  'signups',
  'signups_web', // web sign-ups (visitor ids; for the funnel and time to sign-up)
  'signup_seconds_p50', // first visit → sign-up
  // Activation and users
  'activated',
  'first_orders',
  'first_bookings',
  'first_posts',
  'activation_hours_p50', // sign-up → first order or booking
  'active_users',
  'active_users_r7',
  'active_users_r30',
  'churned_users_30',
  'churn_base_30',
  'second_orders',
  'repeat_customers', // customers with two or more orders up to the day
  'first_order_base', // customers with a first order up to the day
  'second_order_days_p50',
  // Funnels (distinct visitors; `orders` counts orders)
  'f_visit',
  'f_product_view',
  'f_cart',
  'f_checkout',
  'f_orders',
  's_auth_view',
  's_code_sent',
  's_code_verified',
  's_signup',
  'checkout_seconds_p50',
  // Retention (row on the cohort day)
  'cohort_visitors',
  'ret_visitors_d1',
  'ret_visitors_d7',
  'ret_visitors_d14',
  'ret_visitors_d30',
  'cohort_users',
  'ret_users_d1',
  'ret_users_d7',
  'ret_users_d14',
  'ret_users_d30',
  'cohort_members',
  'ret_members_d7',
  'ret_members_d30',
  // Mechanic Network
  'members',
  'new_members',
  'member_dau',
  'posts',
  // Book-keeping: the day was rolled up (value 1).
  'rollup_done',
] as const;
export type GrowthMetric = (typeof GROWTH_METRICS)[number];

export const GROWTH_DIMS = ['all', 'device', 'source', 'section'] as const;
export type GrowthDim = (typeof GROWTH_DIMS)[number];

// ── Periods ──────────────────────────────────────────────────────────────────────────────────────────────────────

export const GROWTH_GRANULARITIES = ['day', 'week', 'month'] as const;
export type GrowthGranularity = (typeof GROWTH_GRANULARITIES)[number];

const DAY_MS = 86_400_000;
const toUtc = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The first day of the period that contains `day` (Monday for weeks, the 1st for months). */
export function periodStart(day: string, granularity: GrowthGranularity): string {
  if (granularity === 'day') return day;
  if (granularity === 'month') return `${day.slice(0, 7)}-01`;
  const t = toUtc(day);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Monday = 0
  return fromUtc(t - dow * DAY_MS);
}

/** Days `from`..`to` inclusive. */
export function daysOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = toUtc(from); t <= toUtc(to); t += DAY_MS) out.push(fromUtc(t));
  return out;
}

export const addDays = (day: string, n: number): string => fromUtc(toUtc(day) + n * DAY_MS);

/** A ratio in basis points (integer, 0–10000+), or null when the base is zero. */
export function ratioBp(part: number, base: number): number | null {
  if (base <= 0) return null;
  return Math.round((part / base) * 10_000);
}

/** Stickiness: average DAU ÷ MAU (basis points); null without a MAU. */
export function stickinessBp(dailyActives: readonly number[], mau: number): number | null {
  if (dailyActives.length === 0) return null;
  const avg = dailyActives.reduce((s, n) => s + n, 0) / dailyActives.length;
  return ratioBp(avg, mau);
}

export interface FunnelStep<K extends string = string> {
  step: K;
  count: number;
}

/**
 * Drop-off of each step from the one before (basis points lost) and the step where most people leave (the largest
 * share lost; ties go to the earlier step). Null worst step when there is nobody at the top.
 */
export function funnelDropOffs<K extends string>(
  steps: readonly FunnelStep<K>[],
): { steps: (FunnelStep<K> & { dropBp: number | null })[]; worst: K | null } {
  let worst: K | null = null;
  let worstBp = -1;
  const out = steps.map((s, i) => {
    const prev = i === 0 ? null : (steps[i - 1]?.count ?? 0);
    const dropBp =
      prev === null || prev <= 0 ? null : Math.max(0, Math.round(((prev - s.count) / prev) * 10_000));
    if (dropBp !== null && dropBp > worstBp) {
      worstBp = dropBp;
      worst = s.step;
    }
    return { ...s, dropBp };
  });
  return { steps: out, worst: (steps[0]?.count ?? 0) > 0 ? worst : null };
}

/** Additive daily values summed per period, oldest first; every period in the range is present (zero-filled). */
export function bucketSum(
  days: readonly string[],
  value: (day: string) => number,
  granularity: GrowthGranularity,
): { period: string; value: number }[] {
  const order: string[] = [];
  const sums = new Map<string, number>();
  for (const d of days) {
    const p = periodStart(d, granularity);
    if (!sums.has(p)) {
      sums.set(p, 0);
      order.push(p);
    }
    sums.set(p, (sums.get(p) ?? 0) + value(d));
  }
  return order.map((period) => ({ period, value: sums.get(period) ?? 0 }));
}

/** Median of whole numbers (null for none); the rollup uses Postgres percentiles, this serves tests and the UI. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? null) : Math.round(((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2);
}

// ── First touch (browser, consented visitors only): the campaign that first brought the visitor ─────────────────────

/** The UTM codes of a visitor's first campaign visit, as sent on sign-up and order events (`ft` prefix). */
export interface FirstTouch {
  ftSource: string;
  ftMedium?: string;
  ftCampaign?: string;
  ftContent?: string;
}

/** A first touch from a landing URL's query string: only when it carries a valid `utm_source`, else null. */
export function firstTouchFromSearch(search: string): FirstTouch | null {
  const params = new URLSearchParams(search);
  const ftSource = utm(params.get('utm_source'));
  if (!ftSource) return null;
  const ftMedium = utm(params.get('utm_medium'));
  const ftCampaign = utm(params.get('utm_campaign'));
  const ftContent = utm(params.get('utm_content'));
  return {
    ftSource,
    ...(ftMedium ? { ftMedium } : {}),
    ...(ftCampaign ? { ftCampaign } : {}),
    ...(ftContent ? { ftContent } : {}),
  };
}

/** Re-validates a stored first touch (storage can be edited by the visitor): a clean object or null. */
export function parseFirstTouch(raw: unknown): FirstTouch | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const code = (v: unknown) =>
    typeof v === 'string' && UTM_CODE.test(v) && !/\d{7,}/u.test(v) ? v : undefined;
  const ftSource = code(r.ftSource);
  if (!ftSource) return null;
  const ftMedium = code(r.ftMedium);
  const ftCampaign = code(r.ftCampaign);
  const ftContent = code(r.ftContent);
  return {
    ftSource,
    ...(ftMedium ? { ftMedium } : {}),
    ...(ftCampaign ? { ftCampaign } : {}),
    ...(ftContent ? { ftContent } : {}),
  };
}
