import type { GrowthGranularity } from '@mechdost/shared/growth';
import { GrowthDto, type Growth } from '@mechdost/shared/growth-api';
import { adminApi, type AdminResult } from './admin-api';
import { keptReport } from './report-cache';

/**
 * Admin → Analytics → Growth (founder 2026-12-01): roll-up figures for an IST range, by day, week or month. The answer
 * is checked with the shared schema (hard rule 4); loaded only by the lazy Growth tab.
 */
export function fetchGrowth(
  locale: string,
  q: { from: string; to: string; granularity: GrowthGranularity },
): Promise<AdminResult<Growth>> {
  const p = new URLSearchParams({ from: q.from, to: q.to, granularity: q.granularity });
  const path = `/admin/analytics/growth?${p.toString()}`;
  return keptReport(path, () => adminApi(locale, path, GrowthDto));
}
