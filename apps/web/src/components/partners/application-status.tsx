'use client';

import { BadgeCheck } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useSession } from '@/demo/session';
import { APPLICATION_STAGES, useHydrated } from '@/demo/store';
import { StatusResult, type ApplicationStatusView } from './status-result';
import { updateApplication, useApplications } from '@/demo/partner-store';
import { AUTH_MODE } from '@/lib/auth/mode';
import { SHOW_DEMO_CONTROLS } from '@/lib/data-mode';
import { formatDate } from '@/lib/format';
import { StatusTimeline } from '../commerce/status-timeline';

export function ApplicationStatus({ code }: { code: string }) {
  return AUTH_MODE === 'firebase' ? <ReceivedApi code={code} /> : <DemoApplicationStatus code={code} />;
}

/**
 * Real sign-in builds (founder 2026-12-17, decisions 2026-11-15 item 7): the signed-in applicant sees the review timeline
 * of this reference, asked of the same actor-scoped lookup as `/partners/status` with the account's own verified phone
 * (a reference of someone else answers "not found", the same as a wrong one). Signed out: sign in with the phone used
 * to apply, or use the one-time-code lookup. Only the stage comes back, never contact details or the reviewer.
 */
function ReceivedApi({ code }: { code: string }) {
  const t = useTranslations('apply');
  const t2 = useTranslations('shopTier2');
  const locale = useLocale();
  const hydrated = useHydrated();
  const session = useSession();
  const isNew = useSearchParams().get('new') === '1';
  const base = locale === 'hi' ? '/hi' : '';
  const [view, setView] = useState<ApplicationStatusView | 'missing' | null>(null);

  useEffect(() => {
    if (!session || !code) return;
    let live = true;
    void Promise.all([import('@/lib/shop-tools-api'), import('@/lib/auth/firebase-client')]).then(
      async ([{ lookupApplication }, { currentIdToken }]) => {
        const token = await currentIdToken(locale);
        const r = token ? await lookupApplication(locale, code, token) : null;
        if (live) setView(r?.ok ? r.data : 'missing');
      },
    );
    return () => {
      live = false;
    };
  }, [session, code, locale]);

  const next = encodeURIComponent(`${base}/partners/applications/${code}`);
  return (
    <div className="grid max-w-2xl gap-6">
      {isNew && code ? (
        <div role="status" className="animate-page-in flex gap-3 rounded-tile bg-success-bg p-5 text-success">
          <BadgeCheck aria-hidden="true" className="size-6 shrink-0" />
          <p className="font-heading font-bold">{t('received')}</p>
        </div>
      ) : null}
      {view && view !== 'missing' ? <StatusResult view={view} /> : null}
      <section className="rounded-card border border-line-card bg-surface p-6 shadow-card">
        <p className="text-sm text-ink">{code ? t('api_statusBody', { code }) : t('notFound')}</p>
        {!hydrated || (session && view === null) ? (
          <div className="skeleton mt-4 h-24 w-full rounded-card" aria-hidden="true" />
        ) : null}
        {hydrated && !session ? (
          <div className="mt-4 grid gap-3">
            <p className="text-sm text-muted">{t('statusSignIn')}</p>
            <Link
              href={`${base}/login?next=${next}`}
              className="press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white"
            >
              {t('mechSignInCta')}
            </Link>
          </div>
        ) : null}
        {view === 'missing' ? <p className="mt-4 text-sm text-muted">{t('statusNotYours')}</p> : null}
        <Link
          href={`${base}/partners/status`}
          className="mt-4 inline-block text-sm font-bold text-ink underline"
        >
          {t2('statusLink')}
        </Link>
      </section>
    </div>
  );
}

/** Partner application status (spec 07). Demo controls stand in for the admin review. */
function DemoApplicationStatus({ code }: { code: string }) {
  const t = useTranslations('apply');
  const demo = useTranslations('demo');
  const locale = useLocale();
  const isNew = useSearchParams().get('new') === '1';
  const app = useApplications().find((a) => a.code === code);
  const base = locale === 'hi' ? '/hi' : '';

  if (!app) {
    return (
      <div className="rounded-card border border-line-card bg-surface p-8 shadow-card">
        <p className="text-muted">{t('notFound')}</p>
        <Link
          href={`${base}/partners`}
          className="press mt-5 inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white"
        >
          {t('back')}
        </Link>
      </div>
    );
  }

  const steps: { key: string; title: string; detail: string }[] = APPLICATION_STAGES.map((s) => ({
    key: s,
    title: t(`stage_${s}`),
    detail: t(`detail_${s}`),
  }));
  if (app.rejected) {
    steps.splice(app.stage + 1, steps.length, {
      key: 'rejected',
      title: t('stage_rejected'),
      detail: t('detail_rejected'),
    });
  }

  return (
    <div className="grid gap-6 nav:grid-cols-[1fr_380px] nav:items-start">
      <section className="rounded-card border border-line-card bg-surface p-6 shadow-card">
        {isNew ? (
          <div
            role="status"
            className="animate-page-in mb-6 flex gap-3 rounded-tile bg-success-bg p-5 text-success"
          >
            <BadgeCheck aria-hidden="true" className="size-6 shrink-0" />
            <div>
              <p className="font-heading font-bold">{t('received')}</p>
              <p className="mt-1 text-sm">{t('thanks', { name: app.name, phone: app.phone })}</p>
            </div>
          </div>
        ) : null}
        <h2 className="font-heading text-lg font-extrabold text-ink">{t('statusLabel')}</h2>
        <div className="mt-5">
          <StatusTimeline
            label={t('statusLabel')}
            steps={steps}
            // The last step reached reads as done, not "in progress" (lifecycle QA 2026-11-14, 8).
            current={
              app.rejected
                ? app.stage + 1
                : app.stage >= APPLICATION_STAGES.length - 1
                  ? steps.length
                  : app.stage
            }
            currentLabel={t('current')}
          />
        </div>
        {SHOW_DEMO_CONTROLS && !app.rejected && app.stage < APPLICATION_STAGES.length - 1 ? (
          <details className="mt-6 rounded-lg border border-dashed border-line p-3 text-sm">
            <summary className="cursor-pointer font-bold text-muted">{demo('controls')}</summary>
            <button
              type="button"
              onClick={() => {
                updateApplication(app.code, { stage: app.stage + 1 });
              }}
              className="press mt-3 inline-flex min-h-10 items-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill"
            >
              {demo('advance')}
            </button>
          </details>
        ) : null}
      </section>
      <aside className="space-y-2 rounded-card border border-line-card bg-surface p-6 text-sm shadow-card">
        <p className="font-heading text-lg font-extrabold text-ink">{t(`title_${app.kind}`)}</p>
        <p className="text-muted">{formatDate(app.createdAt, locale)}</p>
        <p data-user-content className="text-ink">
          {app.name} · {app.phone}
        </p>
        {app.business ? (
          <p data-user-content className="text-ink">
            {app.business}
          </p>
        ) : null}
        <p className="text-muted">PIN {app.pincode}</p>
        {app.details.trim() ? (
          <p data-user-content className="rounded-lg bg-surface-alt p-3 text-muted">
            {app.details}
          </p>
        ) : null}
        <p className="text-[11px] text-muted">{demo('note')}</p>
      </aside>
    </div>
  );
}
