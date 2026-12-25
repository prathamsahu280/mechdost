'use client';

import { useEffect, useSyncExternalStore, type RefObject } from 'react';
import { adminPerson } from '@/lib/admin-person';

/**
 * Calm mode (founder 2026-12-10: "doesn't look like a mess ... doesn't show me too much content"): long explanatory
 * paragraphs (over 90 characters: setting help, panel intros, notes) are folded away by default and come back with
 * "Show all explanations" in the "…" menu of the header (`header-menu.tsx`; two buttons on every screen until 2026-12-25).
 * Nothing is removed: the text stays in the page, hidden by CSS (`html[data-ia-calm='on'] [data-ia-long]`).
 */
const KEY = 'md-admin-calm';
const EVENT = 'md-admin-calm-change';
const LONG = 90;

/**
 * Whether calm mode may fold a paragraph away: long explanatory text only. An error message (error colour, or the text
 * an `aria-invalid` field points to) is never folded: a refused save must say why (found by the notifications e2e).
 */
export function foldsInCalmMode(text: string, className: string, pointedAtByInvalidField: boolean): boolean {
  if (pointedAtByInvalidField || /(^|\s)text-error(\s|$)/.test(className)) return false;
  return text.trim().length > LONG;
}

/**
 * A choice belongs to a person: two staff who share a computer keep their own (the account's id stands in the key). What was
 * chosen before 2026-12-25 stands without an id and counts until that person chooses again.
 */
export function readChoice(key: string): string | null {
  const id = adminPerson();
  return (id ? window.localStorage.getItem(`${key}:${id}`) : null) ?? window.localStorage.getItem(key);
}
export function writeChoice(key: string, value: string) {
  const id = adminPerson();
  try {
    window.localStorage.setItem(id ? `${key}:${id}` : key, value);
  } catch {
    // Private mode or storage full: the choice holds nowhere, the page stays as it is.
  }
}

export function readCalm(): boolean {
  return readChoice(KEY) !== 'off';
}
function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
  };
}

/** True while long text is folded away. */
export function useCalm(): boolean {
  return useSyncExternalStore(subscribe, readCalm, () => true);
}

export function setCalm(on: boolean) {
  writeChoice(KEY, on ? 'on' : 'off');
  window.dispatchEvent(new Event(EVENT));
}

/** Marks the long paragraphs of the section (and keeps marking as the page changes) and mirrors the switch on <html>. */
export function useCalmMarks(scope: RefObject<HTMLElement | null>) {
  const calm = useCalm();
  useEffect(() => {
    document.documentElement.dataset.iaCalm = calm ? 'on' : 'off';
    return () => {
      delete document.documentElement.dataset.iaCalm;
    };
  }, [calm]);
  useEffect(() => {
    const host = scope.current;
    if (!host) return;
    let frame = 0;
    const mark = () => {
      frame = 0;
      for (const p of host.querySelectorAll<HTMLElement>('[data-portal-section] p')) {
        // `data-ia-keep`: the one help sentence of a setting is what the row shows, long or not (2026-12-26).
        if (
          p.closest('[data-admin-header], [data-ia-keep], dialog, [role=status], [role=alert], label, button')
        )
          continue;
        const pointedAt =
          p.id !== '' &&
          host.querySelector(`[aria-invalid="true"][aria-describedby~="${CSS.escape(p.id)}"]`) !== null;
        const long = foldsInCalmMode(p.textContent, p.className, pointedAt);
        if (long && !p.hasAttribute('data-ia-long')) p.setAttribute('data-ia-long', '');
        // A paragraph that turned into an error after it was marked is shown again.
        if (!long && p.hasAttribute('data-ia-long')) p.removeAttribute('data-ia-long');
      }
    };
    const observer = new MutationObserver(() => {
      if (frame === 0) frame = requestAnimationFrame(mark);
    });
    observer.observe(host, { childList: true, subtree: true });
    mark();
    return () => {
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [scope]);
}

const DENSITY_KEY = 'md-admin-compact';
const DENSITY_EVENT = 'md-admin-compact-change';
function readCompact(): boolean {
  return readChoice(DENSITY_KEY) === 'on';
}
function subscribeCompact(onChange: () => void) {
  window.addEventListener(DENSITY_EVENT, onChange);
  return () => {
    window.removeEventListener(DENSITY_EVENT, onChange);
  };
}
/** Compact row density (CSS `html[data-ia-density='compact']`): less padding and gap in the section, same content. */
export function useCompact(): boolean {
  return useSyncExternalStore(subscribeCompact, readCompact, () => false);
}
/** Puts the row density on <html>; called once, by the shell, so the choice holds on every screen. */
export function useDensityMark() {
  const on = useCompact();
  useEffect(() => {
    document.documentElement.dataset.iaDensity = on ? 'compact' : 'comfortable';
    return () => {
      delete document.documentElement.dataset.iaDensity;
    };
  }, [on]);
}
export function setCompact(on: boolean) {
  writeChoice(DENSITY_KEY, on ? 'on' : 'off');
  window.dispatchEvent(new Event(DENSITY_EVENT));
}
