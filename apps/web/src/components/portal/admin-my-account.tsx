'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { MyAccess } from '@mechdost/shared/staff-account';
import { track } from '@/lib/analytics';
import { accessRows, accessViewedProps, fetchMyAccess, signInParts } from '@/lib/my-access';
import { ProfileApi } from '@/components/account/profile-api';
import { StaffEmailState, StaffPhoneNote } from '@/components/account/staff-profile-bits';
import { StaffWaAlertsCard } from './staff-wa-alerts-card';

// The customer profile's cards, reused (founder 2026-12-08); loaded when they are reached.
const SecurityCard = lazy(() =>
  import('@/components/account/security-card').then((m) => ({ default: m.SecurityCard })),
);
const StaffVerifyEmail = lazy(() =>
  import('@/components/account/staff-verify-email').then((m) => ({ default: m.StaffVerifyEmail })),
);

const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6';
const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus';

/**
 * Admin → My account (founder 2026-12-08: "how do i even open the profile section if im admin?"; spec 08 "My account").
 * For every staff role, about the signed-in person only: the profile card (name, language; email with its verified
 * state; phone read-only, it carries the staff sign-in code), "Your access" (own roles, cities, the latest two staff
 * sign-ins), Security (change password, sign out of all devices), "Where you're signed in" and a link to the
 * notification choices. Everything goes through the self-service API (`/me`, `/me/access`, `/me/password`,
 * `/me/devices`, `/me/sessions/revoke-all`); nothing here takes another person's id. Dark mode and language sit in the
 * header account menu for everyone, so they are not repeated here.
 */
export function AdminMyAccount() {
  const t = useTranslations('staffAccount');
  return (
    <div className="space-y-6">
      <ProfileApi
        level={3}
        emailHint={(me) => <StaffEmailState verified={me.emailVerified} />}
        phoneNote={<StaffPhoneNote />}
        between={(me) => (
          <>
            {me.email && !me.emailVerified ? (
              <Suspense fallback={null}>
                <StaffVerifyEmail email={me.email} level={3} />
              </Suspense>
            ) : null}
            <YourAccess />
          </>
        )}
        // No account deletion request for staff; a password change needs a fresh staff sign-in (password + phone code).
        security={(context) => (
          <SecurityCard
            context={context}
            level={3}
            staffResign={{ changed: t('pwChangedStaff'), action: t('pwResign') }}
            // A staff password change ends every other session too (security review 2026-12-08).
            forceSignOutOthers={{ note: t('pwOthersForced') }}
          />
        )}
      />
      <NotificationChoices />
      <StaffWaAlertsCard />
    </div>
  );
}

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: MyAccess };

/** Read-only: roles are given and removed in Admin → Staff, never by the person themselves. */
function YourAccess() {
  const t = useTranslations('staffAccount');
  const people = useTranslations('adminPeople');
  const a = useTranslations('accountApi');
  const locale = useLocale();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const viewed = useRef(false);

  const reload = useCallback(async () => {
    const res = await fetchMyAccess(locale);
    setLoad(res.ok ? { state: 'ready', data: res.data } : { state: 'error' });
  }, [locale]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (load.state !== 'ready' || viewed.current) return;
    viewed.current = true;
    track('admin_my_account_viewed', accessViewedProps(load.data));
  }, [load]);

  /**
   * "Not you?": to the Security card's one "Sign out of all devices" button (it asks to confirm first). When that
   * button is not there (the confirm step replaced it), focus goes to the block's heading (a11y review 2026-12-08).
   */
  function toSignOutAll() {
    const target =
      document.querySelector<HTMLElement>('[data-track="signout_all_open"]') ??
      document.getElementById('security-signout-all-title');
    target?.scrollIntoView({ block: 'start' });
    target?.focus({ preventScroll: true });
  }

  return (
    <section
      aria-labelledby="my-access-title"
      aria-busy={load.state === 'loading'}
      className={`${card} max-w-xl`}
    >
      <h3 id="my-access-title" className="font-heading text-xl font-extrabold text-ink">
        {t('accessTitle')}
      </h3>
      <p className="mt-1 max-w-prose text-sm text-muted">{t('accessHelp')}</p>
      {load.state === 'loading' ? (
        <div className="mt-4 space-y-3" aria-hidden="true">
          <div className="skeleton h-12 rounded-input" />
          <div className="skeleton h-20 rounded-input" />
        </div>
      ) : load.state === 'error' ? (
        <div role="alert" className="mt-4">
          <p className="text-sm font-bold text-ink">{a('loadError')}</p>
          <button type="button" onClick={() => void reload()} className={`${quiet} mt-3`}>
            {a('retry')}
          </button>
        </div>
      ) : (
        <AccessBody
          access={load.data}
          locale={locale}
          roleName={(role) => (role ? people(`role_${role}`) : t('roleOther'))}
          onNotYou={toSignOutAll}
        />
      )}
    </section>
  );
}

function AccessBody({
  access,
  locale,
  roleName,
  onNotYou,
}: {
  access: MyAccess;
  locale: string;
  roleName: (role: ReturnType<typeof accessRows>[number]['role']) => string;
  onNotYou: () => void;
}) {
  const t = useTranslations('staffAccount');
  const rows = accessRows(access, locale);
  const last = signInParts(access.lastSignInAt, locale);
  const previous = signInParts(access.previousSignInAt, locale);
  const when = (p: { date: string; time: string } | null) => (p ? t('signInAt', p) : t('noSignIn'));
  return (
    <>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm font-bold text-ink">{t('noRoles')}</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-input border border-line">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span className="min-w-0 flex-1 basis-40 font-heading text-[15px] font-extrabold text-ink">
                {roleName(r.role)}
              </span>
              <span className="max-w-full rounded-pill bg-pill px-2.5 py-1 text-xs font-bold [overflow-wrap:anywhere] text-ink">
                {r.city ?? t('allCities')}
              </span>
              <span className="w-full text-xs text-muted">{t('since', { date: r.since })}</span>
            </li>
          ))}
        </ul>
      )}
      <h4 className="mt-5 font-heading text-base font-extrabold text-ink">{t('signInsTitle')}</h4>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted">{t('lastSignIn')}</dt>
        <dd className="font-bold text-ink">{when(last)}</dd>
        <dt className="text-muted">{t('previousSignIn')}</dt>
        <dd className="font-bold text-ink">{when(previous)}</dd>
      </dl>
      <button
        type="button"
        onClick={onNotYou}
        data-track="admin_my_account_not_you"
        className="press mt-3 inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline underline-offset-4 hover:no-underline focus-visible:outline-3 focus-visible:outline-focus"
      >
        {t('notYou')}
      </button>
    </>
  );
}

/** The bell's choices live in the notification centre for every role (spec 10): one way there. */
function NotificationChoices() {
  const t = useTranslations('staffAccount');
  const prefix = useLocale() === 'hi' ? '/hi' : '';
  return (
    <section aria-labelledby="my-notices-title" className={`${card} max-w-xl`}>
      <h3 id="my-notices-title" className="font-heading text-xl font-extrabold text-ink">
        {t('notificationsTitle')}
      </h3>
      <p className="mt-1 max-w-prose text-sm text-muted">{t('notificationsHelp')}</p>
      <Link
        href={`${prefix}/notifications`}
        data-track="admin_my_account_notifications"
        className={`${quiet} mt-4`}
      >
        {t('notificationsLink')}
      </Link>
    </section>
  );
}
