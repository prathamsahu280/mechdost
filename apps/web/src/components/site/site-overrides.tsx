'use client';

import { useContentOverride, type ContentKey } from '@/demo/site-content';

/**
 * Tiny client islands that let admin customisation (demo: stored in this browser) show on Server Component
 * pages. Each renders the server's default first (identical HTML, no hydration mismatch), then the admin's value
 * if one exists. They receive translated text as props, so no i18n runtime ships to the browser. Phase 1 serves
 * the same values from the content API with ISR, and these become plain text again.
 *
 * The header imports this module on every page, so it holds the text island only (JS budget, spec 16): a number inside
 * a text is `setting-value.tsx`, a card that can be suspended is `hide-if-suspended.tsx`, trust lines are
 * `trust-overrides.tsx`.
 */
export function SiteText({ k, locale, fallback }: { k: ContentKey; locale: string; fallback: string }) {
  return <>{useContentOverride(k, locale) ?? fallback}</>;
}
