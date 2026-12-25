import {
  AdminFeedDto,
  AdminOverviewDto,
  AnalyticsDashboardDto,
  QuietQueueDto,
  type AdminFeed,
  type AdminOverview,
  type AnalyticsDashboard,
  type QuietQueue,
  type QuietQueueId,
} from '@mechdost/shared/admin-analytics-api';
import { AudienceDto, type Audience } from '@mechdost/shared/admin-audience-api';
import type { AudienceRequest } from '@/lib/admin-analytics-view';
import { adminApi, type AdminResult } from './admin-api';
import { keptReport } from './report-cache';

/**
 * Admin analytics calls of the real sign-in screens (spec 08 "Analytics"): the dashboard for a city and IST date
 * range, and the Overview queue counts. Answers are checked with the shared response schemas (hard rule 4). Loaded
 * only by the lazy admin screens, so the schemas never reach other pages.
 */
export function fetchAnalyticsDashboard(
  locale: string,
  q: { city: string | null; from: string; to: string },
): Promise<AdminResult<AnalyticsDashboard>> {
  const p = new URLSearchParams({ from: q.from, to: q.to });
  if (q.city) p.set('city', q.city);
  const path = `/admin/analytics/dashboard?${p.toString()}`;
  return keptReport(path, () => adminApi(locale, path, AnalyticsDashboardDto));
}

/** The oldest waiting items per queue for the admin Home (same scoping as the overview). */
export function fetchAdminFeed(locale: string): Promise<AdminResult<AdminFeed>> {
  return adminApi(locale, '/admin/overview/feed', AdminFeedDto);
}

export function fetchAdminOverview(locale: string): Promise<AdminResult<AdminOverview>> {
  return adminApi(locale, '/admin/overview', AdminOverviewDto);
}

/** What an empty queue says about itself; asked only by the screen that is empty. */
export function fetchQuietQueue(locale: string, queue: QuietQueueId): Promise<AdminResult<QuietQueue>> {
  const path = `/admin/overview/quiet?queue=${queue}`;
  return keptReport(path, () => adminApi(locale, path, QuietQueueDto));
}

/** Admin → Analytics → Visitors and sign-ins (founder 2026-12-03); 403 `ALL_CITIES_REQUIRED` for city-scoped staff. */
export function fetchAudience(locale: string, request: AudienceRequest): Promise<AdminResult<Audience>> {
  const p = new URLSearchParams(
    'range' in request ? { range: request.range } : { from: request.from, to: request.to },
  );
  const path = `/admin/analytics/audience?${p.toString()}`;
  return keptReport(path, () => adminApi(locale, path, AudienceDto));
}
