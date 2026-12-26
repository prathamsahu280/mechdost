'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { track } from '@/lib/analytics';
import { readChoice, writeChoice } from './calm';

/**
 * The side menu folded to a rail of icons (founder 2026-12-26: "the sidebar could be like toggleable so we can get more space").
 * Kept per person on this device, beside "Tighter rows". The console is drawn in the browser only, after the account is known
 * (`AdminGate`, `PortalGuard`), so the first frame of the frame already has the chosen width: nothing jumps.
 */
const KEY = 'md-admin-side';
const EVENT = 'md-admin-side-change';

export function readFolded(): boolean {
  return readChoice(KEY) === 'folded';
}
export function setFolded(on: boolean) {
  writeChoice(KEY, on ? 'folded' : 'open');
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
  };
}
export function useFolded(): boolean {
  return useSyncExternalStore(subscribe, readFolded, () => false);
}

/** Ctrl+B (Cmd+B), not while somebody is typing. */
export function isFoldShortcut(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
  at: { tagName: string; isContentEditable: boolean } | null,
): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'b') return false;
  return !at || (!at.isContentEditable && !/^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName));
}

/** Folds or opens, counted; with the key from 1024 px on (below it there is no side menu to fold). */
export function useFoldToggle(): () => void {
  const toggle = useCallback(() => {
    const folded = !readFolded();
    track('click', { id: folded ? 'admin_side_fold' : 'admin_side_open', path: window.location.pathname });
    setFolded(folded);
  }, []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!window.matchMedia('(min-width: 1024px)').matches) return;
      if (!isFoldShortcut(e, e.target instanceof HTMLElement ? e.target : null)) return;
      e.preventDefault();
      toggle();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [toggle]);
  return toggle;
}
