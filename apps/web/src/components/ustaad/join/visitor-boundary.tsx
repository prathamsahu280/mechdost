'use client';

import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useSession } from '@/demo/session';
import { track } from '@/lib/analytics';
import { AUTH_MODE } from '@/lib/auth/mode';
import { stripLocale } from '@/lib/locale-path';
import {
  answerJoin,
  joinSheetHost,
  PROMPT_AFTER_SECONDS,
  requestJoin,
  useJoinAsk,
  useUstaadVisitor,
  visitorCanSee,
} from '@/lib/ustaad/visitor-state';

const VisitorSheet = lazy(() => import('./visitor-sheet'));
const READ_KEY = 'md.ustaad.reading';

/** Seconds of reading this visit; storage may be blocked, then it counts from 0 on every page. */
function readSeconds(add: number): number {
  try {
    const next = Number(sessionStorage.getItem(READ_KEY) ?? 0) + add;
    sessionStorage.setItem(READ_KEY, String(next));
    return next;
  } catch {
    return add;
  }
}

/**
 * Around every network page (spec 23 § 4a-quinquies). For a member, staff or signed-out viewer it draws the page and
 * nothing else. For a visitor: a member-only page shows a card that opens the join sheet, and after two minutes of
 * reading in a visible tab the sheet comes once by itself, if the API says it is due.
 */
export function VisitorBoundary({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const t = useTranslations('ustaad.join');
  const path = stripLocale(usePathname());
  const session = useSession();
  const visitor = useUstaadVisitor();
  const asking = useJoinAsk();
  const signedIn = session !== null && AUTH_MODE !== 'demo';
  const blocked = visitor && !visitorCanSee(path);

  useEffect(() => joinSheetHost(), []);

  // One `GET /ustaad/me` says whether this is a visitor (`api-client.ts` records the answer).
  useEffect(() => {
    if (!signedIn) return;
    void import('@/lib/ustaad/client').then(async ({ ustaadClient }) => (await ustaadClient(locale)).me());
  }, [signedIn, locale]);

  useEffect(() => {
    if (!visitor) return;
    let asked = false;
    const tick = window.setInterval(() => {
      if (asked || document.visibilityState !== 'visible') return;
      if (readSeconds(1) < PROMPT_AFTER_SECONDS) return;
      // Never two pop-ups together: wait while anything else is open.
      if (document.querySelector('dialog[open], [data-wa-prompt-card]')) return;
      asked = true;
      void import('@/lib/mechanic-nudge-api').then(async (api) => {
        const res = await api.mechanicNudge(locale);
        if (!res.ok || res.data.prompt !== 'visitor_join') return;
        if (document.querySelector('dialog[open]')) return;
        track('mechanic_nudge_shown', { kind: 'visitor_join' });
        void api.mechanicNudgeShown(locale, 'visitor_join');
        void requestJoin('sheet_time');
      });
    }, 1000);
    return () => {
      window.clearInterval(tick);
    };
  }, [visitor, locale]);

  return (
    <>
      {blocked ? (
        <div
          data-visitor-only
          className="mx-auto grid max-w-2xl justify-items-center gap-3 rounded-2xl border border-line-card bg-surface p-5 text-center shadow-card"
        >
          <h1 className="font-heading text-xl font-extrabold text-ink">{t('oneTitle')}</h1>
          <p className="text-[15px] text-muted">{t('oneLead')}</p>
          <button
            type="button"
            className="press inline-flex min-h-12 items-center justify-center rounded-button bg-accent-button px-6 text-[15px] font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
            onClick={() => void requestJoin('sheet_action')}
          >
            {t('enter')}
          </button>
        </div>
      ) : (
        children
      )}
      {asking ? (
        <Suspense fallback={null}>
          <VisitorSheet
            source={asking}
            onDone={(joined, how) => {
              if (!joined) track('mechanic_nudge_choice', { kind: 'visitor_join', choice: how });
              answerJoin(joined);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
