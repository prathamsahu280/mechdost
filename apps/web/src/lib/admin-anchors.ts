/**
 * The anchor ids that items inside admin pages carry, for the header search (founder 2026-12-06): one source for the
 * pages that render them and the index that links to them (`lib/admin-search-index.ts`).
 */
export const adminAnchor = {
  opsMonitor: (code: string) => `ops-${code}`,
  usageMetric: (code: string) => `usage-${code}`,
  setting: (key: string) => `api-setting-${key}`,
  /** A partner application's card (a row on Home opens it). */
  application: (code: string) => `application-${code}`,
} as const;

const APPLICATION = adminAnchor.application('');
/** The application an address names (`#application-PA-…`), or null. */
export const applicationOf = (hash: string | null): string | null =>
  hash?.startsWith(APPLICATION) === true && hash.length > APPLICATION.length
    ? hash.slice(APPLICATION.length)
    : null;

/**
 * The tab an address from before 2026-12-25 means (`/admin/delivery#admin-delivery-tab-payouts`, bookmarks): tabs are in the
 * query now (`?tab=payouts`), under the same codes.
 */
export const oldTabOf = (hash: string): string | null =>
  /^admin-(?:delivery|roadside)-tab-([a-z_]+)$/.exec(hash)?.[1] ?? null;
