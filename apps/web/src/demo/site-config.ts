/**
 * DEMO SITE CONFIG — admin customisation (spec 08 "Content" + "Settings", hard rule 8) stored in this browser.
 * Phase 1 replaces it with `content_blocks`, `site_sections` and per-city `settings` behind `/admin/*` RBAC; the
 * admin screens stay the same. Everything read from storage is validated and clamped; every write checks the
 * version the editor loaded (a stale tab cannot overwrite newer changes) and appends an audit entry.
 *
 * This is the reader of the WHOLE config, for the admin editor and the workshop map. The header's texts come from
 * `site-content.ts` and the cart's and orders' settings from `site-settings.ts`: pages that need only those must import
 * them from there, or they carry this module too (JS budget, spec 16; `first-load-demo-split.test.ts`).
 */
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
import {
  isRecord,
  NOTHING_STORED,
  notifySiteConfig,
  storedSiteConfig,
  subscribeSiteConfig,
  type StoredSiteConfig,
} from './site-config-store';
import { storedText, type SiteLocale } from './site-content';
import { DEFAULT_SETTINGS, settingsFrom, type SiteSettings } from './site-settings';

export { useContentOverride, type SiteLocale } from './site-content';
export {
  clampSetting,
  coinRulesFrom,
  DEFAULT_SETTINGS,
  SETTING_LIMITS,
  siteSettings,
  useSiteSettings,
  type SiteSettings,
} from './site-settings';

/** Text the admin can override, per locale. Defaults come from the locale files. */
// Keys, limits and cleaning are shared with the content API (packages/shared/src/content.ts): one rule set.
export { CONTENT_KEYS, contentMax, type ContentKey };
/** Plain text only: trims, collapses whitespace, drops control characters and caps the length. */
export const cleanText = cleanContentText;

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

function parse(data: StoredSiteConfig): SiteConfig {
  const content: SiteConfig['content'] = {};
  for (const key of CONTENT_KEYS) {
    const en = storedText(data, key, 'en');
    const hi = storedText(data, key, 'hi');
    if (en ?? hi) content[key] = { ...(en ? { en } : {}), ...(hi ? { hi } : {}) };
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
    settings: settingsFrom(data),
    audit,
  };
}

// ── store ─────────────────────────────────────────────────────────────────────────────────────────────────────

let cache: { data: StoredSiteConfig; value: SiteConfig } = { data: NOTHING_STORED, value: DEFAULT_CONFIG };

/** Current config (defaults on the server or when storage is blocked). Safe to call outside React. */
export function siteConfig(): SiteConfig {
  const data = storedSiteConfig();
  if (data === NOTHING_STORED) return DEFAULT_CONFIG;
  if (data !== cache.data) cache = { data, value: parse(data) };
  return cache.value;
}

export function useSiteConfig(): SiteConfig {
  return useSyncExternalStore(subscribeSiteConfig, siteConfig, () => DEFAULT_CONFIG);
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
  notifySiteConfig();
  return true;
}
