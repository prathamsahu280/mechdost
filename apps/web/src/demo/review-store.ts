/**
 * Demo customer reviews in the browser store. Split from `partner-store.ts` (applications, invites) because the product
 * page loads the review form first: it must not carry the partner code or the workshop list that comes with it (JS
 * budget, spec 16, incident 2026-12-03). Same storage and listeners as every demo module (`cart-store.ts`).
 */
import { useSyncExternalStore } from 'react';
import { KEYS, isRecord, read, serverSnapshot, subscribe, write } from './cart-store';
import type { DemoReview, ReviewStatus } from './store';

const isReview = (v: unknown): v is DemoReview =>
  isRecord(v) && typeof v.id === 'string' && typeof v.rating === 'number';
const reviewsSnapshot = () => read(KEYS.reviews, isReview);

export function useReviews(): readonly DemoReview[] {
  return useSyncExternalStore(subscribe, reviewsSnapshot, serverSnapshot);
}

/** Customer review: starts `pending`; only admin-approved reviews are published (decision 2026-10-31). */
export function submitReview(input: Omit<DemoReview, 'id' | 'createdAt' | 'status'>): DemoReview {
  const review: DemoReview = {
    ...input,
    rating: Math.min(5, Math.max(1, Math.round(input.rating))),
    id: globalThis.crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
  write(KEYS.reviews, [review, ...reviewsSnapshot()].slice(0, 200));
  return review;
}

export function moderateReview(id: string, status: ReviewStatus) {
  write(
    KEYS.reviews,
    reviewsSnapshot().map((r) => (r.id === id ? { ...r, status } : r)),
  );
}
