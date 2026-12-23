/**
 * The demo site config as it is stored in this browser (`site-config.ts` has the whole story): the stored text, parsed
 * once per change and not yet validated, plus the listeners. Its own module so the header's texts (`site-content.ts`)
 * and the cart's settings (`site-settings.ts`) can each check just the part they show; the reader of the whole config
 * (layout, categories, audit) stays with the pages that use it (JS budget, spec 16, 2026-12-23).
 */
import { SITE_CONFIG_KEY } from '@/lib/site-layout';

export type StoredSiteConfig = Readonly<Record<string, unknown>>;

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Nothing stored (also on the server, when storage is blocked and for a broken value): every default applies. */
export const NOTHING_STORED: StoredSiteConfig = {};

const listeners = new Set<() => void>();
let cache: { raw: string | null; data: StoredSiteConfig } = { raw: null, data: NOTHING_STORED };

function parse(raw: string | null): StoredSiteConfig {
  if (!raw) return NOTHING_STORED;
  try {
    const data: unknown = JSON.parse(raw);
    return isRecord(data) ? data : NOTHING_STORED;
  } catch {
    return NOTHING_STORED;
  }
}

/** The stored config, unvalidated. The same object until the stored text changes, so readers can cache by identity. */
export function storedSiteConfig(): StoredSiteConfig {
  if (typeof window === 'undefined') return NOTHING_STORED;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(SITE_CONFIG_KEY);
  } catch {
    return NOTHING_STORED;
  }
  if (raw !== cache.raw) cache = { raw, data: parse(raw) };
  return cache.data;
}

/** Hears saves in this tab (`notifySiteConfig`) and in other tabs (the `storage` event, which also redraws the layout CSS). */
export function subscribeSiteConfig(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SITE_CONFIG_KEY) {
      window.__mdSiteCss?.(storedSiteConfig());
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Tells every reader in this tab after a save. */
export function notifySiteConfig(): void {
  for (const l of listeners) l();
}
