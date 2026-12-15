'use client';

import { useEffect, useSyncExternalStore, type RefObject } from 'react';

/**
 * Calm mode (founder 2026-12-10: "doesn't look like a mess ... doesn't show me too much content"): long explanatory
 * paragraphs (over 90 characters: setting help, panel intros, notes) are folded away by default and come back with one
 * "Details" switch in the section header. Nothing is removed: the text stays in the page, hidden by CSS
 * (`html[data-ia-calm='on'] [data-ia-long]`). A production build would put the same text behind a "?" on each field.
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

function read(): boolean {
  return window.localStorage.getItem(KEY) !== 'off';
}
function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
  };
}

/** True while long text is folded away. */
export function useCalm(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}

export function setCalm(on: boolean) {
  window.localStorage.setItem(KEY, on ? 'on' : 'off');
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
        if (p.closest('[data-admin-header], dialog, [role=status], [role=alert], label, button')) continue;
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
  return window.localStorage.getItem(DENSITY_KEY) === 'on';
}
function subscribeCompact(onChange: () => void) {
  window.addEventListener(DENSITY_EVENT, onChange);
  return () => {
    window.removeEventListener(DENSITY_EVENT, onChange);
  };
}
/** Compact row density (CSS `html[data-ia-density='compact']`): less padding and gap in the section, same content. */
export function useCompact(): boolean {
  const on = useSyncExternalStore(subscribeCompact, readCompact, () => false);
  useEffect(() => {
    document.documentElement.dataset.iaDensity = on ? 'compact' : 'comfortable';
  }, [on]);
  return on;
}
export function setCompact(on: boolean) {
  window.localStorage.setItem(DENSITY_KEY, on ? 'on' : 'off');
  window.dispatchEvent(new Event(DENSITY_EVENT));
}
