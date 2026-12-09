'use client';

import { useEffect } from 'react';
import { track } from '@/lib/analytics';

/**
 * The product page was opened: one `product_viewed` event per page load with where the price comes from (sell on
 * order, decision 2026-12-09; spec 12). Renders nothing.
 */
export function ProductViewedEvent({
  slug,
  offerKind,
}: {
  slug: string;
  offerKind: 'shop' | 'on_order' | 'none';
}) {
  useEffect(() => {
    track('product_viewed', { slug, offerKind });
  }, [slug, offerKind]);
  return null;
}
