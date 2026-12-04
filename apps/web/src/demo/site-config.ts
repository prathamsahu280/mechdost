/**
 * DEMO SITE CONFIG — admin customisation (spec 08 "Content" + "Settings", hard rule 8) stored in this browser.
 * Phase 1 replaces it with `content_blocks`, `site_sections` and per-city `settings` behind `/admin/*` RBAC; the
 * admin screens stay the same. Everything read from storage is validated and clamped; every write checks the
 * version the editor loaded (a stale tab cannot overwrite newer changes) and appends an audit entry.
 */
import { COIN_RULE_LIMITS, DEFAULT_COIN_RULES, type CoinRules } from '@mechdost/shared/coins';
import { CONTENT_KEYS, cleanContentText, contentMax, type ContentKey } from '@mechdost/shared/content';
import { completeOrder } from '@mechdost/shared/site-layout';
import { useSyncExternalStore } from 'react';
import type { MapMode } from '@/lib/map-styles';
import { CATEGORY_KEYS, type CategoryKey } from './categories';
import {
  FEATURED_MAX,
  FEATURED_MIN,
  HOME_SECTIONS,
  SITE_CONFIG_KEY,
  type HomeSection,
} from '@/lib/site-layout';

export type SiteLocale = 'en' | 'hi';

/** Text the admin can override, per locale. Defaults come from the locale files. */
// Keys, limits and cleaning are shared with the content API (packages/shared/src/content.ts): one rule set.
export { CONTENT_KEYS, contentMax, type ContentKey };
/** Plain text only: trims, collapses whitespace, drops control characters and caps the length. */
export const cleanText = cleanContentText;

const LABOUR_PROMISE_MIN_DAYS = 7;

export interface SiteSettings {
  /** Minutes a shop has to accept an offered order (spec 04). Applies to orders offered after the change. */
  acceptMinutes: number;
  /** Minimum total units for a bulk quote (spec 19, Q20). */
  bulkMinUnits: number;
  /** Delivery fee below the free-delivery threshold (spec 03). Applies to new orders; placed orders keep theirs. */
  deliveryFeePaise: number;
  freeDeliveryFromPaise: number;
  /** MechDost Coins (spec 20): value of one coin and the most of a product subtotal coins may pay. */
  coinValuePaise: number;
  coinMaxRedeemBp: number;
  /**
   * Coins earned on delivery (spec 20; same keys and defaults as the API's `coins.earn_order_bp`,
   * `coins.first_order_bonus`, `coins.unlock_days`). No editor on the demo screen while the API refuses rates above 0
   * (pending "Coin order-reward guard"): 0 = nothing earned.
   */
  coinEarnOrderBp: number;
  coinFirstOrderBonus: number;
  coinUnlockDays: number;
  /** Labour promise (user 2026-11-15, Q105): days from the bill; 0 = off, otherwise 7 to 90 (API: enabled + days). */
  labourPromiseDays: number;
}

export const DEFAULT_SETTINGS: SiteSettings = {
  acceptMinutes: 15,
  bulkMinUnits: 10,
  deliveryFeePaise: 4_900,
  freeDeliveryFromPaise: 99_900,
  coinValuePaise: DEFAULT_COIN_RULES.coinValuePaise,
  coinMaxRedeemBp: DEFAULT_COIN_RULES.maxRedeemBp,
  coinEarnOrderBp: 0,
  coinFirstOrderBonus: 0,
  coinUnlockDays: 8,
  labourPromiseDays: 0,
};

/** Inclusive limits; money in paise (whole rupees in the editor). */
export const SETTING_LIMITS: Record<keyof SiteSettings, readonly [number, number]> = {
  acceptMinutes: [5, 120],
  bulkMinUnits: [2, 500],
  deliveryFeePaise: [0, 50_000],
  freeDeliveryFromPaise: [0, 5_000_000],
  coinValuePaise: COIN_RULE_LIMITS.coinValuePaise,
  coinMaxRedeemBp: COIN_RULE_LIMITS.maxRedeemBp,
  coinEarnOrderBp: [0, 2_000],
  coinFirstOrderBonus: [0, 10_000],
  coinUnlockDays: [0, 60],
  labourPromiseDays: [0, 90],
};

export interface AuditEntry {
  at: string;
  actor: string;
  area: 'content' | 'layout' | 'categories' | 'settings';
  action: 'save' | 'reset';
  fields: string[];
}

export type SiteArea = AuditEntry['area'];

export interface SiteConfig {
  /** One version per area (like a per-row `version`): editors of different areas never block each other. */
  versions: Record<SiteArea, number>;
  content: Partial<Record<ContentKey, Partial<Record<SiteLocale, string>>>>;
  /** Home section order/visibility and the workshop map's default view (admin, user 2026-11-02). */
  layout: { order: HomeSection[]; hidden: HomeSection[]; mapDefault: MapMode };
  /** Category tiles on the home page; null = default six. */
  featured: CategoryKey[] | null;
  /** Legacy per-category emoji (before 2026-12-02): still read and stored for old browsers' data, never shown. */
  emoji: Partial<Record<CategoryKey, string>>;
  settings: SiteSettings;
  audit: AuditEntry[];
}

const ZERO_VERSIONS: Record<SiteArea, number> = { content: 0, layout: 0, categories: 0, settings: 0 };

export const DEFAULT_CONFIG: SiteConfig = {
  versions: ZERO_VERSIONS,
  content: {},
  layout: { order: [...HOME_SECTIONS], hidden: [], mapDefault: 'satellite' },
  featured: null,
  emoji: {},
  settings: DEFAULT_SETTINGS,
  audit: [],
};

export const MAX_AUDIT = 30;

// ── validation ────────────────────────────────────────────────────────────────────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
export const isSection = (v: unknown): v is HomeSection => HOME_SECTIONS.some((s) => s === v);
export const isCategory = (v: unknown): v is CategoryKey => CATEGORY_KEYS.some((k) => k === v);

/** One emoji (incl. ZWJ sequences and variation selectors); no letters, digits, spaces or markup. */
export function isEmoji(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 16 &&
    /\p{Extended_Pictographic}/u.test(value) &&
    !/[\p{L}\p{N}\s<>]/u.test(value)
  );
}

export function clampSetting(key: keyof SiteSettings, value: number): number {
  const [min, max] = SETTING_LIMITS[key];
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS[key];
  const n = Math.min(max, Math.max(min, Math.round(value)));
  // A promise shorter than a week is not offered (the API's range is 7 to 90): 1 to 6 is raised to 7.
  return key === 'labourPromiseDays' && n > 0 && n < LABOUR_PROMISE_MIN_DAYS ? LABOUR_PROMISE_MIN_DAYS : n;
}

function parse(raw: string | null): SiteConfig {
  if (!raw) return DEFAULT_CONFIG;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return DEFAULT_CONFIG;
  }
  if (!isRecord(data)) return DEFAULT_CONFIG;

  const content: SiteConfig['content'] = {};
  if (isRecord(data.content)) {
    for (const key of CONTENT_KEYS) {
      const entry = data.content[key];
      if (!isRecord(entry)) continue;
      const out: Partial<Record<SiteLocale, string>> = {};
      for (const locale of ['en', 'hi'] as const) {
        const v = entry[locale];
        if (typeof v === 'string' && cleanText(key, v)) out[locale] = cleanText(key, v);
      }
      if (out.en ?? out.hi) content[key] = out;
    }
  }

  const layout = isRecord(data.layout) ? data.layout : {};
  const order = Array.isArray(layout.order) ? layout.order.filter(isSection) : [];
  // Every section exactly once: keep the stored order, put any section the stored list is missing at its default place.
  const fullOrder = completeOrder(order);
  const hidden = Array.isArray(layout.hidden) ? [...new Set(layout.hidden.filter(isSection))] : [];
  const mapDefault: MapMode = layout.mapDefault === 'map' ? 'map' : 'satellite';

  const featuredRaw = Array.isArray(data.featured) ? [...new Set(data.featured.filter(isCategory))] : null;
  const featured =
    featuredRaw && featuredRaw.length >= FEATURED_MIN && featuredRaw.length <= FEATURED_MAX
      ? featuredRaw
      : null;

  const emoji: SiteConfig['emoji'] = {};
  if (isRecord(data.emoji)) {
    for (const key of CATEGORY_KEYS) {
      const v = data.emoji[key];
      if (typeof v === 'string' && isEmoji(v.trim())) emoji[key] = v.trim();
    }
  }

  const s = isRecord(data.settings) ? data.settings : {};
  const settings = Object.fromEntries(
    (Object.keys(DEFAULT_SETTINGS) as (keyof SiteSettings)[]).map((k) => {
      const v = s[k];
      return [k, typeof v === 'number' ? clampSetting(k, v) : DEFAULT_SETTINGS[k]];
    }),
  ) as unknown as SiteSettings;

  const audit = Array.isArray(data.audit)
    ? data.audit
        .filter(
          (a): a is AuditEntry =>
            isRecord(a) &&
            typeof a.at === 'string' &&
            typeof a.actor === 'string' &&
            typeof a.area === 'string' &&
            Array.isArray(a.fields),
        )
        .slice(0, MAX_AUDIT)
    : [];

  return {
    versions: Object.fromEntries(
      (Object.keys(ZERO_VERSIONS) as SiteArea[]).map((a) => {
        const v = isRecord(data.versions) ? data.versions[a] : undefined;
        return [a, typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0];
      }),
    ) as Record<SiteArea, number>,
    content,
    layout: { order: fullOrder, hidden, mapDefault },
    featured,
    emoji,
    settings,
    audit,
  };
}

// ── store ─────────────────────────────────────────────────────────────────────────────────────────────────────

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: SiteConfig } = { raw: null, value: DEFAULT_CONFIG };

/** Current config (defaults on the server or when storage is blocked). Safe to call outside React. */
export function siteConfig(): SiteConfig {
  if (typeof window === 'undefined') return DEFAULT_CONFIG;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(SITE_CONFIG_KEY);
  } catch {
    return DEFAULT_CONFIG;
  }
  if (raw !== cache.raw) cache = { raw, value: parse(raw) };
  return cache.value;
}

export function siteSettings(): SiteSettings {
  return siteConfig().settings;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SITE_CONFIG_KEY) {
      window.__mdSiteCss?.(siteConfig());
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useSiteConfig(): SiteConfig {
  return useSyncExternalStore(subscribe, siteConfig, () => DEFAULT_CONFIG);
}

export function useSiteSettings(): SiteSettings {
  return useSiteConfig().settings;
}

/** Admin text override for this locale, or null to keep the default text. */
export function useContentOverride(key: ContentKey, locale: string): string | null {
  const entry = useSiteConfig().content[key];
  return (locale === 'hi' ? entry?.hi : entry?.en) ?? null;
}

/**
 * Saves a whole config and tells every reader in this tab (other tabs hear the `storage` event). The admin writers
 * live in `site-config-admin.ts` so storefront pages, which only read, do not load them (JS budget, spec 16).
 */
export function writeSiteConfig(next: SiteConfig): boolean {
  try {
    window.localStorage.setItem(SITE_CONFIG_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  window.__mdSiteCss?.(next);
  for (const l of listeners) l();
  return true;
}

/** Coin rules from the admin settings (expiry and minimum order use the defaults until Q24). */
export function coinRulesFrom(settings: SiteSettings): CoinRules {
  return {
    ...DEFAULT_COIN_RULES,
    coinValuePaise: settings.coinValuePaise,
    maxRedeemBp: settings.coinMaxRedeemBp,
  };
}
