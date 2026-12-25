import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { oldTabOf } from './admin-anchors';

/**
 * Arriving at an item inside an admin page from the header search (founder 2026-12-06): `/admin/usage#ops-…`. The
 * admin sections load in the browser and fill from the API, so the target is rarely there on arrival and the browser's
 * own anchor jump misses it. These wait for the element, then scroll to it (no smooth scroll under reduced motion),
 * move focus there and mark it for a moment (`data-search-hit`, globals.css).
 *
 * Picking another item on the page already open changes only the hash, which the app router does not announce, so the
 * palette sends `HASH_TARGET_EVENT` with the id. A link to another screen (a row on Home) changes the path, and the hash is
 * read again then: the admin frame stays mounted, and nothing else would tell it.
 */
export const HASH_TARGET_EVENT = 'mechdost:hash-target';
const HIT_ATTR = 'data-search-hit';
const WAIT_MS = 10_000;
const HIT_MS = 2400;

/** The id the palette asked for (event detail) or the address's hash. */
function wantedId(e?: Event): string | null {
  if (e instanceof CustomEvent && typeof e.detail === 'string') return e.detail || null;
  const raw = window.location.hash.slice(1);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/**
 * The wanted id now and on every request (another screen, hash change or the palette's event); a new object each time, so asking for
 * the same item again brings it back into view.
 */
export function useHashId(): { id: string } | null {
  const [wanted, setWanted] = useState<{ id: string } | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    const read = (e?: Event) => {
      const id = wantedId(e);
      setWanted(id === null ? null : { id });
    };
    read();
    window.addEventListener('hashchange', read);
    window.addEventListener(HASH_TARGET_EVENT, read);
    return () => {
      window.removeEventListener('hashchange', read);
      window.removeEventListener(HASH_TARGET_EVENT, read);
    };
  }, [pathname]);
  return wanted;
}

/** Brings a card into view, moves the focus there and marks it for a moment. */
export function land(el: HTMLElement): () => void {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  if (!el.matches('a[href], button, input, select, textarea, [tabindex]')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
  el.setAttribute(HIT_ATTR, '');
  const timer = window.setTimeout(() => {
    el.removeAttribute(HIT_ATTR);
  }, HIT_MS);
  return () => {
    window.clearTimeout(timer);
    el.removeAttribute(HIT_ATTR);
  };
}

/** Used once by the admin frame: wait for the wanted element and bring it into view. */
export function useHashTarget(): void {
  const wanted = useHashId();
  useEffect(() => {
    if (wanted === null) return undefined;
    const { id } = wanted;
    const tab = oldTabOf(id);
    if (tab !== null) {
      // `null`, not Next's own state object: `useSearchParams` then follows, and the screen opens the tab.
      window.history.replaceState(null, '', `${window.location.pathname}?tab=${tab}`);
      return undefined;
    }
    let undo: (() => void) | null = null;
    const find = (): boolean => {
      const el = document.getElementById(id);
      if (!el) return false;
      undo = land(el);
      return true;
    };
    if (find()) return () => undo?.();
    const observer = new MutationObserver(() => {
      if (find()) stop();
    });
    const timer = window.setTimeout(() => {
      stop();
    }, WAIT_MS);
    function stop() {
      observer.disconnect();
      window.clearTimeout(timer);
    }
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      stop();
      undo?.();
    };
  }, [wanted]);
}
