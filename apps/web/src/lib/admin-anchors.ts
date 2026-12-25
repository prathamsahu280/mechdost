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
