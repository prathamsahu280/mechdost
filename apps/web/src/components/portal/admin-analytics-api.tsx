'use client';

import { lazy, Suspense } from 'react';
import { useQueues } from './admin-ia/queues';

/**
 * Admin → Analytics (real sign-in builds, loaded lazily by `admin-console.tsx`): the page at a glance (founder 2026-12-25), or the one
 * before it when an admin switched `ui.admin_analytics_glance` off. The switch comes with the staff's overview answer, like Home's.
 * Only the chosen page's code is loaded.
 */
const Glance = lazy(() =>
  import('./admin-analytics-glance').then((m) => ({ default: m.AdminAnalyticsGlance })),
);
const Before = lazy(() =>
  import('./admin-analytics-before').then((m) => ({ default: m.AdminAnalyticsBefore })),
);

const wait = (
  <div className="space-y-3" aria-hidden="true">
    <div className="skeleton h-28 rounded-card" />
    <div className="skeleton h-64 rounded-card" />
  </div>
);

export function AdminAnalyticsApi() {
  const { analyticsGlance, status } = useQueues();
  // The counts could not be read: the reports themselves may still answer, so the page of today stands.
  const glance = analyticsGlance ?? (status === 'failed' ? true : null);
  if (glance === null) return wait;
  return <Suspense fallback={wait}>{glance ? <Glance /> : <Before />}</Suspense>;
}
