/**
 * Demo-only look switch for "Recently viewed" (founder review 2026-12-10): `current` is today's grid of rows, `a` is
 * a swipeable rail of tiles, `b` is an image-first tiled panel. The switch is `?rv=a|b|current` (kept in this
 * browser's storage) and exists only in the browser demo build; production always renders `current`.
 */
export const RECENT_VARIANTS = ['current', 'a', 'b'] as const;
export type RecentVariant = (typeof RECENT_VARIANTS)[number];
export const RECENT_VARIANT_KEY = 'mechdost-rv-demo';

export function parseRecentVariant(value: string | null | undefined): RecentVariant | null {
  const v = (value ?? '').trim().toLowerCase();
  return RECENT_VARIANTS.find((x) => x === v) ?? null;
}

/** The query wins (and is then remembered), else the remembered choice, else today's look; off in production. */
export function resolveRecentVariant(
  enabled: boolean,
  query: string | null | undefined,
  stored: string | null | undefined,
): RecentVariant {
  if (!enabled) return 'current';
  return parseRecentVariant(query) ?? parseRecentVariant(stored) ?? 'current';
}
