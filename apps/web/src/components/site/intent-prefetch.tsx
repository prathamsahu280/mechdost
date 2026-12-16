'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * One listener for the whole site (not one per link, so no per-card JS): when a pointer arrives on, a finger touches or
 * the keyboard focuses a link marked `data-prefetch="intent"` (`lib/intent-link.ts`), that page is prefetched once.
 * Same-origin paths only; a link already prefetched is never asked for again in this visit.
 */
export function IntentPrefetch() {
  const router = useRouter();
  useEffect(() => {
    const done = new Set<string>();
    const saveData =
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const arrive = (e: Event) => {
      if (saveData) return;
      const target = e.target instanceof Element ? e.target : null;
      const a = target?.closest<HTMLAnchorElement>('a[data-prefetch="intent"][href]');
      const href = a?.getAttribute('href');
      if (!href?.startsWith('/') || href.startsWith('//') || done.has(href)) return;
      done.add(href);
      router.prefetch(href);
    };
    const events = ['pointerover', 'focusin', 'touchstart'] as const;
    for (const name of events) document.addEventListener(name, arrive, { passive: true });
    return () => {
      for (const name of events) document.removeEventListener(name, arrive);
    };
  }, [router]);
  return null;
}
