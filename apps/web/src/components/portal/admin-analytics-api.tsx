'use client';

import { lazy, Suspense } from 'react';
import { AdminAnalyticsGlance } from './admin-analytics-glance';
import { useQueues } from './admin-ia/queues';

/**
 * Admin → Analytics (real sign-in builds, loaded lazily by `admin-console.tsx`): the page at a glance (founder 2026-12-25), or the one
 * before it when an admin switched `ui.admin_analytics_glance` off. The switch comes with the staff's overview answer, like Home's.
 * The page of today comes with this file, the one before only when it is asked for. Not both on demand: one more file loaded that way
 * changed how the bundler shares the common code, and the first load of the CHECKOUT grew by 1 KB (spec 16, 2026-12-26).
 */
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
  if (glance) return <AdminAnalyticsGlance />;
  return (
    <Suspense fallback={wait}>
      <Before />
    </Suspense>
  );
}
