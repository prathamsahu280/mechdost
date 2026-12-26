'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { track } from '@/lib/analytics';
import { useSignedInId } from '@/lib/auth/staff-session';
import { localePath, stripLocale } from '@/lib/locale-path';
import { mechanicNudge, mechanicNudgeShown } from '@/lib/mechanic-nudge-api';

export interface MechanicFormPopupLabels {
  title: string;
  titleSecond: string;
  titleAccent: string;
  account: string;
  accountDone: string;
  form: string;
  formLeft: string;
  why: string;
  fill: string;
  later: string;
  close: string;
}

/** Never over the form itself, a join, buying, paying, signing in or a portal (founder 2026-12-26). */
const QUIET =
  /^\/(partners\/apply|ustaad\/join|ustaad-attest|cart|checkout|orders|login|auth|admin|partner|business|quotes)(\/|$)/;
export const mechanicPopupAllowed = (path: string): boolean => !QUIET.test(path);

/** Storage may be refused (private mode): then the question is simply asked again. */
function stored(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function remember(key: string): void {
  try {
    sessionStorage.setItem(key, '1');
  } catch {
    // nothing to do
  }
}

const dot = 'grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold';

/**
 * "One step left" for an invited mechanic who made an account and has not applied (founder's approved picture,
 * `docs/design/wa-mechanic-network-2026-12-26/popup-form.png`). Done and still-to-do are told by words and colour, never
 * a tick. "Later" and close are the same: it comes back after 3 days, 3 times at most (the server counts).
 */
export function MechanicFormPopup({ labels, locale }: { labels: MechanicFormPopupLabels; locale: string }) {
  const path = stripLocale(usePathname());
  const router = useRouter();
  const titleId = useId();
  const allowed = mechanicPopupAllowed(path);
  const [open, setOpen] = useState(false);
  const asked = useRef(false);
  const account = useSignedInId();

  useEffect(() => {
    if (!allowed || !account || asked.current) return;
    // "Nothing for you" is remembered for this tab and account, so most people are asked once, not on every page.
    const none = `md.mechanic-nudge.none:${account}`;
    if (stored(none)) return;
    let live = true;
    let timer: number | undefined;
    asked.current = true;
    void mechanicNudge(locale).then((res) => {
      if (!live || !res.ok) return;
      if (res.data.prompt !== 'mechanic_form') {
        remember(none);
        return;
      }
      // Never two pop-ups together: wait until nothing else is open.
      const show = () => {
        if (document.querySelector('dialog[open], [data-wa-prompt-card], #push-prompt-title')) {
          timer = window.setTimeout(show, 3000);
          return;
        }
        setOpen(true);
        track('mechanic_nudge_shown', { kind: 'mechanic_form' });
        void mechanicNudgeShown(locale, 'mechanic_form');
      };
      show();
    });
    return () => {
      live = false;
      window.clearTimeout(timer);
      // Left the page before the answer: ask again on the next one.
      asked.current = false;
    };
  }, [allowed, account, locale]);

  if (!open || !allowed) return null;
  const done = (choice: 'open' | 'later' | 'close') => {
    track('mechanic_nudge_choice', { kind: 'mechanic_form', choice });
    setOpen(false);
  };

  return (
    <BottomSheet
      labelledBy={titleId}
      onClose={() => {
        done('close');
      }}
    >
      <div data-mechanic-popup="">
        <div className="relative flex items-center justify-between gap-2 bg-navy px-[22px] py-4">
          <h2
            id={titleId}
            tabIndex={-1}
            data-sheet-title=""
            data-dialog-title=""
            className="font-heading text-2xl leading-snug font-extrabold text-white"
          >
            {labels.title}
            <br />
            {labels.titleSecond} <span className="text-campaign">{labels.titleAccent}</span>
          </h2>
          <img
            src="/brand/ustaad-face.svg"
            alt=""
            width={120}
            height={120}
            decoding="async"
            className="mr-12 size-[104px] shrink-0 min-[400px]:size-[120px]"
          />
          <button
            type="button"
            aria-label={labels.close}
            className="press absolute top-3 right-3 grid size-11 place-items-center rounded-full bg-white text-navy focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            onClick={() => {
              done('close');
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="px-[22px] pt-4 pb-[max(14px,env(safe-area-inset-bottom))]">
          <ol className="grid gap-2">
            <li className="flex items-center gap-3 text-base text-ink">
              <span aria-hidden="true" className={`${dot} bg-pill text-muted`}>
                1
              </span>
              {labels.account}
              <span className="ml-auto text-sm text-muted">{labels.accountDone}</span>
            </li>
            <li className="flex items-center gap-3 text-base font-bold text-ink" aria-current="step">
              <span aria-hidden="true" className={`${dot} bg-accent-button text-white`}>
                2
              </span>
              {labels.form}
              <span className="ml-auto text-sm text-accent-soft-text">{labels.formLeft}</span>
            </li>
          </ol>
          <p className="mt-2 mb-4 text-[15px] leading-relaxed text-muted">{labels.why}</p>
          <button
            type="button"
            className="press inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-4 text-[17px] font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
            onClick={() => {
              done('open');
              router.push(localePath('/partners/apply/mechanic', locale));
            }}
          >
            {labels.fill}
          </button>
          <button
            type="button"
            className="press mt-1 inline-flex min-h-11 w-full items-center justify-center rounded-button text-[15px] font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
            onClick={() => {
              done('later');
            }}
          >
            {labels.later}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
