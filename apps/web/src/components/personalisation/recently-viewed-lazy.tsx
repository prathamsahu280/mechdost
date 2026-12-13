'use client';

import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { RecentlyViewedProps } from './recently-viewed';

/**
 * "Recently viewed" (shopping personalisation phase 2), loaded on demand: the pages import only this wrapper (JS
 * budget, spec 16; learning L177). The list, its browser store, the signed-in sync and the suggestion tracker arrive in
 * their own chunk after the page is interactive. Nothing is reserved while it loads: the list sits at the end of the
 * page (below the fold), and an empty list renders nothing at all.
 */
const List = /* @__PURE__ */ lazy(() => import('./recently-viewed'));

/** A failed chunk (offline, a deploy in between) drops this optional section instead of the whole page (a11y review 2026-12-13). */
class ChunkGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function RecentlyViewedLazy(props: RecentlyViewedProps) {
  return (
    <ChunkGuard>
      <Suspense fallback={null}>
        <List {...props} />
      </Suspense>
    </ChunkGuard>
  );
}
