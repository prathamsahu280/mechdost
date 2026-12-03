/**
 * Admin writers for the demo site config (spec 08 "Content" + "Settings"): split from `site-config.ts` so storefront
 * pages, which only read the config, do not carry them (JS budget, spec 16, incident 2026-12-03). Every write checks
 * the version the editor loaded and appends an audit entry, as before.
 */
import type { MapMode } from '@/lib/map-styles';
import { DEFAULT_FEATURED, FEATURED_MAX, FEATURED_MIN } from '@/lib/site-layout';
import { completeOrder } from '@mechdost/shared/site-layout';
import type { CategoryKey } from './categories';
import { CATEGORY_KEYS } from './categories';
import {
  CONTENT_KEYS,
  DEFAULT_CONFIG,
  DEFAULT_SETTINGS,
  MAX_AUDIT,
  clampSetting,
  cleanText,
  isCategory,
  isEmoji,
  isSection,
  siteConfig,
  siteSettings,
  writeSiteConfig,
  type AuditEntry,
  type SiteConfig,
  type SiteSettings,
} from './site-config';

type Change = Omit<SiteConfig, 'versions' | 'audit'>;

/**
 * Applies a change if the area's stored version still equals `expectedVersion` (compare-and-set, like the API's
 * conditional UPDATE … WHERE version = $n). Returns false when another tab saved that area in between.
 */
function commit(
  expectedVersion: number,
  entry: Omit<AuditEntry, 'at'>,
  change: (current: SiteConfig) => Change,
): boolean {
  const current = siteConfig();
  if (current.versions[entry.area] !== expectedVersion) return false;
  const next: SiteConfig = {
    ...change(current),
    versions: { ...current.versions, [entry.area]: expectedVersion + 1 },
    audit: [{ ...entry, at: new Date().toISOString() }, ...current.audit].slice(0, MAX_AUDIT),
  };
  return writeSiteConfig(next);
}

const without = (c: SiteConfig): Change => ({
  content: c.content,
  layout: c.layout,
  featured: c.featured,
  emoji: c.emoji,
  settings: c.settings,
});

export function saveContent(expectedVersion: number, actor: string, content: SiteConfig['content']): boolean {
  const clean: SiteConfig['content'] = {};
  for (const key of CONTENT_KEYS) {
    const entry = content[key];
    const en = entry?.en ? cleanText(key, entry.en) : '';
    const hi = entry?.hi ? cleanText(key, entry.hi) : '';
    if (en || hi) clean[key] = { ...(en ? { en } : {}), ...(hi ? { hi } : {}) };
  }
  return commit(
    expectedVersion,
    { actor, area: 'content', action: 'save', fields: Object.keys(clean) },
    (c) => ({
      ...without(c),
      content: clean,
    }),
  );
}

export function saveLayout(
  expectedVersion: number,
  actor: string,
  layout: Pick<SiteConfig['layout'], 'order' | 'hidden'>,
): boolean {
  const order = completeOrder(layout.order.filter(isSection));
  const hidden = [...new Set(layout.hidden.filter(isSection))];
  return commit(expectedVersion, { actor, area: 'layout', action: 'save', fields: hidden }, (c) => ({
    ...without(c),
    layout: { order, hidden, mapDefault: c.layout.mapDefault },
  }));
}

/** Workshop map default view for everyone (a person's own switch on their device still wins). */
export function saveMapDefault(expectedVersion: number, actor: string, mapDefault: MapMode): boolean {
  return commit(expectedVersion, { actor, area: 'layout', action: 'save', fields: ['mapDefault'] }, (c) => ({
    ...without(c),
    layout: { ...c.layout, mapDefault: mapDefault === 'map' ? 'map' : 'satellite' },
  }));
}

export function saveCategories(
  expectedVersion: number,
  actor: string,
  featured: CategoryKey[],
  emoji: SiteConfig['emoji'],
): boolean {
  const list = [...new Set(featured.filter(isCategory))];
  if (list.length < FEATURED_MIN || list.length > FEATURED_MAX) return false;
  const cleanEmoji: SiteConfig['emoji'] = {};
  for (const key of CATEGORY_KEYS) {
    const v = emoji[key]?.trim();
    if (v && isEmoji(v)) cleanEmoji[key] = v;
  }
  const isDefault =
    list.length === DEFAULT_FEATURED.length && list.every((k, i) => k === DEFAULT_FEATURED[i]);
  return commit(
    expectedVersion,
    { actor, area: 'categories', action: 'save', fields: Object.keys(cleanEmoji) },
    (c) => ({ ...without(c), featured: isDefault ? null : list, emoji: cleanEmoji }),
  );
}

export function saveSettings(expectedVersion: number, actor: string, settings: SiteSettings): boolean {
  const clean = Object.fromEntries(
    (Object.keys(DEFAULT_SETTINGS) as (keyof SiteSettings)[]).map((k) => [k, clampSetting(k, settings[k])]),
  ) as unknown as SiteSettings;
  return commit(
    expectedVersion,
    {
      actor,
      area: 'settings',
      action: 'save',
      fields: (Object.keys(clean) as (keyof SiteSettings)[]).filter((k) => clean[k] !== siteSettings()[k]),
    },
    (c) => ({ ...without(c), settings: clean }),
  );
}

/** Restores one area to its defaults (audited like any other change). */
export function resetArea(expectedVersion: number, actor: string, area: AuditEntry['area']): boolean {
  return commit(expectedVersion, { actor, area, action: 'reset', fields: [] }, (c) => {
    const rest = without(c);
    if (area === 'content') return { ...rest, content: {} };
    if (area === 'layout') return { ...rest, layout: DEFAULT_CONFIG.layout };
    if (area === 'categories') return { ...rest, featured: null, emoji: {} };
    return { ...rest, settings: DEFAULT_SETTINGS };
  });
}
