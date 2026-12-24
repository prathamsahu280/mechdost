'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { scrubFreeText } from '@mechdost/shared/privacy';
import { track } from '@/lib/analytics';
import type * as EngagementModule from '@/lib/engagement';
import { rememberErrorCopy } from '@/lib/error-copy';
import { startErrorReporting } from '@/lib/error-reporting';
import { rememberFirstTouch } from '@/lib/first-touch';
import { stripLocale, type SiteLocale } from '@/lib/locale-path';
import { noteRoute } from '@/lib/auth/account-switch';
import { SIGNED_IN_HINT } from '@/lib/signed-in-hint';

// One engagement timer per tab (growth analytics, 2026-12-01): visible seconds per page view, no extra request. Loaded
// after the page, not with it: the timer and the source rules are ~1.2 KB that every page would otherwise ship up
// front (JS budget, spec 16 — /shop went to 180.5 KB). The first page view waits for it (a cached chunk, ms).
let engagementModule: Promise<typeof EngagementModule> | null = null;
let engagement: ReturnType<typeof EngagementModule.createEngagement> | null = null;
function loadEngagement() {
  engagementModule ??= import('@/lib/engagement').then((m) => {
    engagement ??= m.createEngagement({
      now: () => performance.now(),
      visible: () => document.visibilityState === 'visible',
    });
    return m;
  });
  return engagementModule;
}

/**
 * A page hidden by an account switch (`account-switch.ts`) asks no "Leave site?" question: cancelling it would leave it
 * blank for good. It must be added before a form adds its own (the browser only stops the listeners after it); forms add
 * theirs once something is typed, long after this island mounts. Here, not in `account-switch.ts`, whose growth re-cut a
 * script of every public page (+0.6 KB gz, 2026-12-22).
 */
export function muteLeaveQuestion(event: Event): void {
  if (document.documentElement.hasAttribute('data-account-switched')) event.stopImmediatePropagation();
}

/**
 * One tiny client island for the whole site (hard rule 9 without turning server components into client ones):
 * page views on navigation, `data-track` clicks and `data-track-search` form submits via event delegation; it also
 * starts the error listeners (Sentry loads only after an error, `lib/error-reporting.ts`).
 */
export function AnalyticsListener({ locale }: { locale: SiteLocale }) {
  const pathname = usePathname();

  useEffect(() => {
    // Path without the locale prefix, so English and Hindi views of a page aggregate together. The first view of a
    // tab session carries its traffic source; every view carries the previous page's engaged seconds.
    const path = stripLocale(pathname);
    // Never dropped: a quick next navigation still records this view (its own effect queues behind it).
    rememberFirstTouch();
    // Signed-in pages only (a visitor's keeps its back/forward cache); adding the same listener again does nothing.
    // The cookie, not `<html data-signed-in>`: that attribute is written by a full page load only.
    if (document.cookie.includes(`${SIGNED_IN_HINT}=1`))
      window.addEventListener('beforeunload', muteLeaveQuestion, true);
    // A pending account switch is honoured when the route leaves sign-in (`account-switch.ts`).
    noteRoute(pathname);
    const { search } = window.location;
    void loadEngagement().then((m) => {
      m.sendPageView({ path, locale }, engagement?.pageView(path) ?? {}, search);
    });
  }, [pathname, locale]);

  useEffect(() => {
    function onVisibility() {
      const tracker = engagement;
      if (!tracker) return;
      if (document.visibilityState === 'hidden') {
        const engaged = tracker.hidden();
        if (engaged) track('page_engaged', engaged);
      } else tracker.visible();
    }
    // Registered before the transport's own hide listener flushes, so the event leaves in that same batch.
    document.addEventListener('visibilitychange', onVisibility, { capture: true });
    return () => {
      document.removeEventListener('visibilitychange', onVisibility, { capture: true });
    };
  }, []);

  useEffect(() => {
    startErrorReporting();
    // The global error page replaces the whole document: keep its words while the data block is here.
    rememberErrorCopy(document);
  }, []);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-track]') : null;
      const id = el?.dataset.track;
      if (id) track('click', { id, path: window.location.pathname });
    }
    function onSubmit(e: SubmitEvent) {
      const form = e.target instanceof HTMLFormElement ? e.target : null;
      const source = form?.dataset.trackSearch;
      if (!form || !source) return;
      const query = new FormData(form).get('q');
      if (typeof query === 'string') track('search', { query: scrubFreeText(query), source });
    }
    document.addEventListener('click', onClick, { capture: true });
    document.addEventListener('submit', onSubmit, { capture: true });
    return () => {
      document.removeEventListener('click', onClick, { capture: true });
      document.removeEventListener('submit', onSubmit, { capture: true });
    };
  }, []);

  return null;
}
