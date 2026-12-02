'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useSession } from '@/demo/session';
import { ButtonLink } from '@/components/ui/button-link';
import { useStaffResignIn } from '@/components/auth/staff-resign-in-card';
import { useStaffSessionExpired } from '@/lib/auth/staff-session';
import { memberGateView } from '@/lib/ustaad/standing-view';
import { useUstaad } from './common';
import { ustaadEntryState, type EntryApplication } from '@/lib/ustaad/entry-state';

/**
 * The card of the Mechanic Network placeholder for a SIGNED-IN person who is not a member (founder 2026-12-01: "Someone
 * who's signed in but not a mechanic should see [the] preview with the apply option, but if they have applied as a
 * mechanic and are yet to be verified they should see the verification progress button"). It sits inside the static
 * `UstaadPreviewFrame`, so no feed data is fetched or drawn for them; the one request here is their own mechanic
 * application (`GET /v1/me/mechanic-application`, scoped to the account). Until it answers, a skeleton holds the card's
 * space (no flash of the wrong card, CLS); a failed lookup still offers "Apply", which shows an existing application
 * instead of a second form. Needs the `ustaad.signedOutPreview` messages (the server frame passes them).
 */
export function UstaadEntryCard() {
  const t = useTranslations('ustaad.signedOutPreview');
  const locale = useLocale();
  const session = useSession();
  const userId = session?.id ?? null;
  const [application, setApplication] = useState<EntryApplication>('loading');

  useEffect(() => {
    if (userId === null) return;
    let live = true;
    void import('@/lib/mechanic-application-api')
      .then(async ({ myMechanicApplication }) => {
        const r = await myMechanicApplication(locale);
        if (!live) return;
        if (!r.ok) setApplication('error');
        else setApplication(r.data.application);
      })
      .catch(() => {
        if (live) setApplication('error');
      });
    return () => {
      live = false;
    };
  }, [userId, locale]);

  const { loaded } = useUstaad((c) => c.me(), 'gate-me');
  const staffExpired = useStaffSessionExpired() || memberGateView(loaded) === 'staff_2fa';
  const resign = useStaffResignIn();
  const isStaff = session?.role === 'admin';
  const state = ustaadEntryState({ signedIn: userId !== null, application });
  // Founder 2026-12-02: staff are never asked to apply as a mechanic; they open the network or sign in again.
  if (staffExpired || isStaff)
    return (
      <>
        <h1
          id="ustaad-preview-title"
          className="font-heading text-xl font-extrabold tracking-[-0.02em] text-ink tab:text-2xl"
        >
          {staffExpired ? t('staffExpiredTitle') : t('title')}
        </h1>
        <p className="text-[15px] leading-relaxed text-muted">
          {staffExpired ? t('staffExpiredBody') : t('body')}
        </p>
        {staffExpired ? (
          <button
            type="button"
            onClick={resign}
            data-track="ustaad_staff_resignin_click"
            className="press mt-1 inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-6 text-[15px] font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
          >
            {t('staffExpiredAction')}
          </button>
        ) : (
          <ButtonLink
            href="/ustaad"
            arrow={false}
            data-track="ustaad_entry_staff_open"
            className="mt-1 min-h-12 w-full"
          >
            {t('staffOpen')}
          </ButtonLink>
        )}
      </>
    );

  return (
    <>
      <h1
        id="ustaad-preview-title"
        className="font-heading text-xl font-extrabold tracking-[-0.02em] text-ink tab:text-2xl"
      >
        {t('title')}
      </h1>
      <p className="text-[15px] leading-relaxed text-muted">{t('body')}</p>
      <p className="sr-only">{t('previewLabel')}</p>
      {state === 'checking' ? (
        <div aria-busy="true" className="grid w-full gap-3">
          <span role="status" className="sr-only">
            {t('checking')}
          </span>
          {/* Same height as the note line and the button below, so nothing moves when the answer arrives. */}
          <div aria-hidden="true" className="skeleton mx-auto h-5 w-3/4 rounded-lg" />
          <div aria-hidden="true" className="skeleton h-12 w-full rounded-button" />
        </div>
      ) : null}
      {state === 'review' ? (
        <>
          <p role="status" className="text-[15px] font-bold text-ink">
            {t('reviewNote')}
          </p>
          <ButtonLink
            href="/partners/apply/mechanic"
            arrow={false}
            data-track="ustaad_entry_progress"
            className="mt-1 min-h-12 w-full"
          >
            {t('progress')}
          </ButtonLink>
        </>
      ) : null}
      {state === 'approved' ? (
        <>
          <p role="status" className="text-[15px] font-bold text-ink">
            {t('approvedNote')}
          </p>
          <ButtonLink
            href="/ustaad/join"
            arrow={false}
            data-track="ustaad_entry_join"
            className="mt-1 min-h-12 w-full"
          >
            {t('join')}
          </ButtonLink>
        </>
      ) : null}
      {state === 'apply' || state === 'reapply' || state === 'guest' ? (
        <>
          {state === 'reapply' ? (
            <p role="status" className="text-[15px] font-bold text-ink">
              {t('reapplyNote')}
            </p>
          ) : null}
          {application === 'error' ? (
            <p role="status" className="text-sm leading-relaxed text-muted">
              {t('lookupFailed')}
            </p>
          ) : null}
          <ButtonLink
            href="/partners/apply/mechanic"
            arrow={false}
            data-track="ustaad_entry_apply"
            className="mt-1 min-h-12 w-full"
          >
            {t('apply')}
          </ButtonLink>
        </>
      ) : null}
    </>
  );
}
