'use client';

import { MyAgentApplications } from '@mechdost/shared/delivery/api';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { LocalLink } from '@/components/ui/local-link';
import { useSession } from '@/demo/session-state';
import { useHydrated } from '@/demo/store';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { AUTH_MODE } from '@/lib/auth/mode';
import { formatDate } from '@/lib/format';

const REAL = AUTH_MODE === 'firebase';
const primary =
  'press inline-flex min-h-12 items-center justify-center rounded-button bg-accent-button px-5 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

type Applications = (typeof MyAgentApplications)['_output']['applications'];

/**
 * "Track my application" (Q-DC-2, spec 24): the signed-in person's own delivery agent applications by account, no code
 * needed. The API scopes by the signed-in user id, so nobody can list another person's. Signed out: a sign-in prompt
 * (nothing about any phone is shown to a signed-out visitor).
 */
export function AgentApplicationStatus() {
  const t = useTranslations('deliveryApplication');
  const v = useTranslations('delivery.vehicle');
  const ta = useTranslations('deliveryApply');
  const locale = useLocale();
  const hydrated = useHydrated();
  const session = useSession();
  const [rows, setRows] = useState<Applications | null | 'error'>(null);
  const [attempt, setAttempt] = useState(0);
  const tracked = useRef(false);
  const signedIn = session !== null;

  useEffect(() => {
    if (!hydrated || !signedIn) return;
    if (!REAL) {
      setRows([]);
      return;
    }
    let live = true;
    void adminApi(locale, '/me/delivery-agent-applications', MyAgentApplications).then((r) => {
      if (live) setRows(r.ok ? r.data.applications : 'error');
    });
    return () => {
      live = false;
    };
  }, [hydrated, signedIn, locale, attempt]);

  useEffect(() => {
    if (!Array.isArray(rows) || tracked.current) return;
    tracked.current = true;
    track('delivery_application_status_opened', { count: rows.length });
  }, [rows]);

  if (!hydrated) return <div className="skeleton h-40 rounded-card" aria-hidden="true" />;
  if (!session) {
    const prefix = locale === 'hi' ? '/hi' : '';
    const here = `${prefix}/partners/delivery-application`;
    return (
      <div className="space-y-4">
        <p className="text-[15px] text-ink">{t('signIn')}</p>
        <Link href={`${prefix}/login?next=${encodeURIComponent(here)}`} className={primary}>
          {t('signInCta')}
        </Link>
      </div>
    );
  }
  if (rows === null) return <div className="skeleton h-40 rounded-card" aria-hidden="true" />;
  if (rows === 'error')
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm font-bold text-error">
          {t('loadError')}
        </p>
        <button
          type="button"
          className={primary}
          onClick={() => {
            setRows(null);
            setAttempt((n) => n + 1);
          }}
        >
          {t('retry')}
        </button>
      </div>
    );
  if (rows.length === 0)
    return (
      <div className="space-y-4">
        <p className="text-[15px] text-ink">{t('empty')}</p>
        <LocalLink href="/partners/apply/delivery_agent" className={primary}>
          {t('emptyCta')}
        </LocalLink>
      </div>
    );
  return (
    <ul className="space-y-4">
      {rows.map((a) => (
        <li key={a.code} className="rounded-card border border-line-card bg-surface p-5">
          <p className="text-sm text-muted">{t('reference')}</p>
          <p className="font-heading text-lg font-extrabold text-ink">{a.code}</p>
          <p className="mt-2 text-[15px] font-bold text-ink">{t(`status_${a.status}`)}</p>
          <dl className="mt-3 grid gap-1 text-sm text-muted min-[480px]:grid-cols-2">
            <div>
              <dt className="inline">{t('vehicle')}: </dt>
              <dd className="inline text-ink">{v(a.vehicleType)}</dd>
            </div>
            <div>
              <dt className="inline">{t('city')}: </dt>
              <dd className="inline text-ink">{a.cityCode === 'RPR' ? ta('city_RPR') : a.cityCode}</dd>
            </div>
          </dl>
          <p className="mt-2 text-sm text-muted">
            {t('appliedOn', { date: formatDate(a.createdAt, locale) })}
          </p>
          {a.decidedAt ? (
            <p className="text-sm text-muted">{t('decidedOn', { date: formatDate(a.decidedAt, locale) })}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
