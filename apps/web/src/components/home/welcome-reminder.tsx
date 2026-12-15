'use client';

import { MailWarning, X } from 'lucide-react';
import NextLink from 'next/link';
import { INTENT } from '@/lib/intent-link';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/demo/session-state';
import { useEmailStatus } from '@/lib/auth/use-email-status';
import { clearWelcome, readWelcome } from '@/lib/auth/welcome-flag';
import { localePath } from '@/lib/locale-path';

/** Texts read on the server (`lib/welcome-labels.ts`): this chunk carries no messages. `{name}`/`{email}` are filled here. */
export interface WelcomeLabels {
  title: string;
  titleNoName: string;
  body: string;
  verify: string;
  dismiss: string;
}

export interface WelcomeReminderProps {
  locale: string;
  labels: WelcomeLabels;
}

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/**
 * Welcome + "verify your email" for an account created on this device (founder 2026-12-02, Q-LAND-1: new accounts land
 * on the home page). Shown only to that account (Firebase uid in the mark), only while Firebase says the email is not
 * verified, until dismissed (per device) or 30 days pass. One action: "Verify email" opens the account page's verify
 * card (send again, check again), so the link sent at sign-up is not spent twice.
 *
 * A fixed card (never pushes the page, CLS budget) above the assistant button; non-modal and not announced on arrival,
 * like the account card. While it shows, the page's scroll padding keeps focused controls from hiding under it
 * (WCAG 2.4.11). Dismissing moves focus to the main region.
 */
export default function WelcomeReminder({ locale, labels }: WelcomeReminderProps) {
  const { state } = useEmailStatus(locale);
  const session = useSession();
  const [mine, setMine] = useState(false);
  const [closed, setClosed] = useState(false);
  const card = useRef<HTMLElement>(null);

  // The mark is this account's? (The uid comes from Firebase, loaded by the email check anyway.)
  useEffect(() => {
    let live = true;
    void import('@/lib/auth/firebase-client')
      .then((c) => c.currentUid(locale))
      .then((uid) => {
        if (live && uid) setMine(readWelcome(storage(), { uid, now: Date.now() }));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [locale]);

  // Verified (here or in another tab): the reminder has done its job.
  useEffect(() => {
    if (state.kind === 'verified') clearWelcome(storage());
  }, [state.kind]);

  const shown = mine && !closed && state.kind === 'unverified';

  useEffect(() => {
    const root = document.documentElement;
    const el = card.current;
    if (!shown || !el) return;
    const pad = () => {
      root.style.scrollPaddingBottom = `${String(el.offsetHeight + 24)}px`;
    };
    pad();
    const ro = new ResizeObserver(pad);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.scrollPaddingBottom = '';
    };
  }, [shown]);

  if (!shown || state.kind !== 'unverified') return null;
  const name = session?.name.trim() ?? '';
  const title = name ? labels.title.replace('{name}', name) : labels.titleNoName;

  return (
    <section
      ref={card}
      aria-labelledby="welcome-reminder-title"
      data-welcome-reminder
      className="fixed inset-x-4 bottom-[calc(148px+env(safe-area-inset-bottom))] z-40 rounded-dialog border border-line-card bg-surface p-5 shadow-dialog sm:left-auto sm:w-[min(380px,calc(100vw-2rem))] nav:right-6 nav:bottom-[84px]"
    >
      <div className="flex items-start gap-3">
        <MailWarning aria-hidden="true" className="mt-1 size-5 shrink-0 text-accent-soft-text" />
        <div className="min-w-0 flex-1">
          <h2
            id="welcome-reminder-title"
            className="font-heading text-base font-extrabold text-pretty text-ink"
          >
            {title}
          </h2>
          <p className="mt-1 text-sm break-words text-muted">{labels.body.replace('{email}', state.email)}</p>
        </div>
        <button
          type="button"
          data-track="home_welcome_dismiss"
          aria-label={labels.dismiss}
          onClick={() => {
            clearWelcome(storage());
            setClosed(true);
            document.getElementById('content')?.focus();
          }}
          className="press -mr-2 -mt-2 inline-flex size-11 shrink-0 items-center justify-center rounded-button text-muted hover:bg-pill hover:text-ink"
        >
          <X aria-hidden="true" className="size-5 shrink-0" />
        </button>
      </div>
      {/* next/link, not ButtonLink: LocalLink needs the i18n provider, which this island does not have (audit 46830336002). */}
      <NextLink
        {...INTENT}
        href={localePath('/account#verify-email-title', locale)}
        data-track="home_welcome_verify"
        className="mt-4 inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white transition-colors duration-200 hover:bg-accent-button-hover"
      >
        {labels.verify}
      </NextLink>
    </section>
  );
}
