import { LinksReportDto, type LinksReport } from '@mechdost/shared/admin-links-api';
import { adminApi, type AdminResult } from './admin-api';
import { keptReport } from './report-cache';

/** Admin → Analytics → Links (founder 2026-12-24), checked with the shared schema; loaded only by the lazy tab. */
export function fetchLinksReport(
  locale: string,
  q: { from: string; to: string },
): Promise<AdminResult<LinksReport>> {
  const p = new URLSearchParams({ from: q.from, to: q.to });
  const path = `/admin/analytics/links?${p.toString()}`;
  return keptReport(path, () => adminApi(locale, path, LinksReportDto));
}
