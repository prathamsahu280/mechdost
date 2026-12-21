'use client';

import { lazy, Suspense } from 'react';
import type { SoftAskMoment } from '@/lib/push/push-state';

const Sheet = lazy(() => import('./push-softask-sheet'));

/**
 * Where the notification soft-ask sheet may appear (founder 2026-12-21, spec 10): the order page and the service-request
 * page right after placing (`?new=1`), and the account page once. This wrapper is deliberately a few bytes (those pages are at
 * the JS budget, spec 16): the inline build-time check keeps it out of a build without the push keys, and everything else (this
 * device's push state, the `?new=1` check, the admin switch, the signed-in check, the delay) lives in the sheet's own chunk,
 * which renders nothing unless the sheet should really show.
 */
export function PushSoftAskSlot({
  moment,
  labels,
  locale,
}: {
  moment: SoftAskMoment;
  /** The sheet's text as props, where the page has no client message provider (the general moment). */
  labels?: Record<string, string>;
  locale?: string;
}) {
  if (
    process.env.NEXT_PUBLIC_AUTH_MODE !== 'firebase' ||
    !process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ||
    !process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
  )
    return null;
  return (
    <Suspense fallback={null}>
      <Sheet moment={moment} labels={labels} locale={locale} />
    </Suspense>
  );
}
