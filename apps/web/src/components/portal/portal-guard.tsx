'use client';

import { SHOW_DEMO_CONTROLS } from '@/lib/data-mode';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { createContext, useContext, type ReactNode } from 'react';
import { useSession, type DemoAccount, type DemoRole } from '@/demo/session';
import { signOutEverywhere } from '@/lib/auth/sign-out';
import { useHydrated } from '@/demo/store';
import { StaffResignInCard } from '../auth/staff-resign-in-card';
import { useStaffSessionState } from '@/lib/auth/staff-session';
import { SessionEndedNotice } from '../auth/session-ended-notice';

const PortalAccountContext = createContext<DemoAccount | null>(null);

/**
 * The signed-in account of the portal whose guard is above. Section pages are rendered by a layout's guard (so the
 * guard stays mounted between sections) and read the account here instead of through the guard's render function.
 */
export function usePortalAccount(): DemoAccount | null {
  return useContext(PortalAccountContext);
}

/**
 * Role gate for the demo portals. The real check happens in the API (`requirePermission`, spec 13) — this only
 * decides what to render. Wrong role or signed out → a sign-in card that returns here afterwards.
 */
export function PortalGuard({
  role,
  path,
  demoNote = SHOW_DEMO_CONTROLS,
  compactPhone = false,
  children,
}: {
  role: DemoRole;
  path: string;
  /** "Stored on this device" note; off for screens that run on the API (real sign-in). */
  demoNote?: boolean;
  /**
   * The page heading row carries Sign out on phones (`PortalSignOut`), so the signed-in row shows from 760 px only
   * (founder 2026-11-30: two rows of chrome before the admin console on a phone, not four).
   */
  compactPhone?: boolean;
  children: (account: DemoAccount) => ReactNode;
}) {
  const t = useTranslations('portal');
  const auth = useTranslations('auth');
  const prefix = useLocale() === 'hi' ? '/hi' : '';
  const hydrated = useHydrated();
  const session = useSession();
  const staffState = useStaffSessionState();
  const staffExpired = staffState === 'expired';

  if (!hydrated || (role === 'admin' && staffState === 'checking'))
    return <div className="skeleton h-96 rounded-card" aria-hidden="true" />;
  // Founder 2026-12-02: an admin page of a staff member whose staff session ended is one calm card, not error boxes.
  if (role === 'admin' && staffExpired)
    return <StaffResignInCard ns="portal" track="admin_staff_resignin_click" />;
  if (session?.role !== role) {
    return (
      <div className="rounded-card border border-line-card bg-surface p-6 shadow-card tab:p-8">
        <SessionEndedNotice />
        <h2 className="font-heading text-xl font-extrabold text-ink">{t('guardTitle')}</h2>
        <p className="mt-1 text-sm text-muted">{t('guardBody', { role: auth(`role_${role}`) })}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href={`${prefix}/login?next=${encodeURIComponent(`${prefix}${path}`)}`}
            className="press inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
          >
            {t('signIn')}
          </Link>
          {session ? (
            <button
              type="button"
              onClick={() => {
                void signOutEverywhere();
              }}
              className="press inline-flex min-h-11 items-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill"
            >
              {t('signOut')}
            </button>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div
        data-portal-signedin
        className={`${compactPhone ? 'hidden tab:flex' : 'flex'} flex-wrap items-center justify-between gap-3 text-sm text-muted`}
      >
        <p data-user-content>{t('signedInAs', { name: session.name })}</p>
        <button
          type="button"
          onClick={() => {
            void signOutEverywhere();
          }}
          className="press inline-flex min-h-11 items-center rounded-button border border-input-border px-5 font-bold text-ink hover:bg-pill"
        >
          {t('signOut')}
        </button>
      </div>
      <PortalAccountContext.Provider value={session}>{children(session)}</PortalAccountContext.Provider>
      {demoNote ? <p className="text-xs text-muted">{t('demoNote')}</p> : null}
    </div>
  );
}

/**
 * Sign out for a page heading row (the admin title on phones, founder 2026-11-30). Renders only for a signed-in person,
 * so a visitor who is not signed in never sees it.
 */
export function PortalSignOut({ className = '' }: { className?: string }) {
  const t = useTranslations('portal');
  const hydrated = useHydrated();
  const session = useSession();
  if (!hydrated || !session) return null;
  return (
    <button
      type="button"
      onClick={() => {
        void signOutEverywhere();
      }}
      className={`press inline-flex min-h-11 shrink-0 items-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill ${className}`}
    >
      {t('signOut')}
    </button>
  );
}
