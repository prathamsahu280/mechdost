/**
 * Admin text overrides of the demo site config, one text at a time (`site-config.ts` reads them all). The header shows
 * two of these on every page, so this module carries only the cleaning rule (JS budget, spec 16, 2026-12-23).
 */
import { cleanContentText, type ContentKey } from '@mechdost/shared/content';
import { useSyncExternalStore } from 'react';
import { isRecord, storedSiteConfig, subscribeSiteConfig, type StoredSiteConfig } from './site-config-store';

export type { ContentKey };
export type SiteLocale = 'en' | 'hi';

/** One stored text, cleaned; null when there is none (the default from the locale files then applies). */
export function storedText(data: StoredSiteConfig, key: ContentKey, locale: SiteLocale): string | null {
  const entry = isRecord(data.content) ? data.content[key] : undefined;
  const text = isRecord(entry) ? entry[locale] : undefined;
  return (typeof text === 'string' && cleanContentText(key, text)) || null;
}

/** Admin text override for this locale, or null to keep the default text. */
export function useContentOverride(key: ContentKey, locale: string): string | null {
  return useSyncExternalStore(
    subscribeSiteConfig,
    () => storedText(storedSiteConfig(), key, locale === 'hi' ? 'hi' : 'en'),
    () => null,
  );
}
