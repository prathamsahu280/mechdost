/**
 * The anchor ids that items inside admin pages carry, for the header search (founder 2026-12-06): one source for the
 * pages that render them and the index that links to them (`lib/admin-search-index.ts`).
 */
export const adminAnchor = {
  opsMonitor: (code: string) => `ops-${code}`,
  usageMetric: (code: string) => `usage-${code}`,
  setting: (key: string) => `api-setting-${key}`,
  deliveryTab: (tab: string) => `admin-delivery-tab-${tab}`,
  roadsideTab: (tab: string) => `admin-roadside-tab-${tab}`,
} as const;

/** The tab a `#admin-<section>-tab-<tab>` id asks for, when it is one of `tabs`. */
export function tabFromAnchor<T extends string>(
  id: string | null | undefined,
  anchor: (tab: string) => string,
  tabs: readonly T[],
): T | null {
  if (!id) return null;
  return tabs.find((t) => anchor(t) === id) ?? null;
}
