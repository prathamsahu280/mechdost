'use client';

import { lazy, Suspense } from 'react';
import type { ReviewTarget } from '@/demo/store';

/**
 * The browser-only reviews list and write-a-review form (demo data mode), loaded apart so product and workshop pages
 * ship only this stub in their first load (JS budget, spec 16). In API mode the page uses `ReviewsApiSection` and this
 * never renders. The section sits low on the page and is empty until reviews exist, so nothing is reserved while it loads.
 */
const Local = /* @__PURE__ */ lazy(() =>
  import('./local-reviews').then((m) => ({ default: m.LocalReviews })),
);

export function LocalReviewsLazy({ target, slug }: { target: ReviewTarget; slug: string }) {
  return (
    <Suspense fallback={null}>
      <Local target={target} slug={slug} />
    </Suspense>
  );
}
