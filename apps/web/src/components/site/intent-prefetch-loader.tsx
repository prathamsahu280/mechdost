'use client';

import { useEffect, useState, type ComponentType } from 'react';

/**
 * Loads the intent-prefetch listener (`intent-prefetch.tsx`) once the browser is idle, as its own chunk: it is not needed
 * for the first paint or the first tap, and the page's script budget (spec 16, 180 KB gz) is tight. Until then a link is
 * simply not prefetched (it was never prefetched on sight either).
 */
export function IntentPrefetchLoader() {
  const [Listener, setListener] = useState<ComponentType | null>(null);
  useEffect(() => {
    const load = () => {
      import('./intent-prefetch').then(
        (m) => {
          setListener(() => m.IntentPrefetch);
        },
        // The connection went away just now: links are not prefetched on this page, and nobody needs to hear of it.
        () => undefined,
      );
    };
    // A short wait after hydration (the idle callback is missing in Safari); nothing here is needed sooner.
    const id = window.setTimeout(load, 1500);
    return () => {
      window.clearTimeout(id);
    };
  }, []);
  return Listener ? <Listener /> : null;
}
