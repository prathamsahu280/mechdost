'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { localePath } from '@/lib/locale-path';

/** Same classes as `../common` (kept here so the join page does not load the whole network bundle). */
const card = 'rounded-2xl border border-line-card bg-surface p-4 shadow-card tab:p-5';
const btnPrimary =
  'press inline-flex min-h-12 items-center justify-center gap-2 rounded-button bg-accent-button px-6 text-[15px] font-bold text-white hover:bg-accent-button-hover disabled:opacity-60 aria-disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus';

/**
 * Founder 2026-11-30: the network is for workshops (owner, staff) and approved mechanics. A signed-in account without
 * that link sees why and one next action: apply as a mechanic (or, while that application is with the team, its
 * status). Workshop staff are told to ask their owner; a workshop owner can register the workshop.
 */
export function UstaadNotEligible() {
  const t = useTranslations('ustaad.shell');
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let live = true;
    void import('@/lib/mechanic-application-api').then(async ({ myMechanicApplication }) => {
      const r = await myMechanicApplication(locale);
      const status = r.ok ? r.data.application?.status : undefined;
      if (live) setPending(status === 'new' || status === 'in_review');
    });
    return () => {
      live = false;
    };
  }, [locale]);
  return (
    <div className={`${card} mx-auto grid max-w-2xl justify-items-center gap-3 text-center`}>
      <h1 className="font-heading text-xl font-extrabold text-ink">{t('notEligibleTitle')}</h1>
      <p className="text-[15px] text-muted">{t('notEligibleBody')}</p>
      {pending ? (
        <p role="status" className="text-[15px] font-bold text-ink">
          {t('notEligiblePending')}
        </p>
      ) : (
        <Link
          href={localePath('/partners/apply/mechanic', locale)}
          className={btnPrimary}
          data-track="ustaad_gate_apply_mechanic"
        >
          {t('notEligibleApply')}
        </Link>
      )}
      <Link
        href={localePath('/partners/apply/garage', locale)}
        className="inline-flex min-h-11 items-center text-sm font-bold text-ink underline"
        data-track="ustaad_gate_register_workshop"
      >
        {t('notEligibleWorkshop')}
      </Link>
    </div>
  );
}
