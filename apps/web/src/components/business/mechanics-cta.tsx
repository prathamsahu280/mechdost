'use client';

import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSession } from '@/demo/session-state';
import { useHydrated } from '@/demo/cart-store';
import { DATA_MODE } from '@/lib/data-mode';
import { mechanicsCta, type UstaadAccessMode } from '@/lib/mechanics-entry';
import { useStaffResignIn } from '@/components/auth/staff-resign-in-card';
import { useStaffSessionExpired } from '@/lib/auth/staff-session';
import { authed } from '@/lib/orders-api';
import { loginHref } from '@/lib/record-links';

export interface MechanicsCtaCopy {
  title: string;
  applyBody: string;
  apply: string;
  signIn: string;
  openBody: string;
  /** Staff (2026-12-03): the network shows them the staff view, not "you are part of the network". */
  staffOpenBody: string;
  open: string;
  /** A workshop account (founder 2026-12-06: no Mechanic Network for workshop owners): why, and the way back. */
  workshopNotOffered: string;
  workshopPortal: string;
  checking: string;
  staffExpiredBody: string;
  staffExpiredAction: string;
}

/** Any JSON body counts: only "did the network answer for this account" matters here. */
const ANY = { safeParse: (value: unknown) => ({ success: true as const, data: value }) };

const button =
  'press inline-flex min-h-11 items-center justify-center gap-2 rounded-button bg-accent-button px-5 text-sm font-bold text-white transition-colors duration-200 hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

/**
 * The closing panel of `/mechanics` with its one primary action (see `mechanicsCta`). Copy and the locale prefix come
 * from the server, so no i18n runtime ships here. Real sign-in asks `GET /v1/ustaad/me` once; the demo has no network
 * membership, so a signed-in demo account is never told it is a member.
 */
export function MechanicsCta({
  copy,
  prefix,
  locale,
  access,
}: {
  copy: MechanicsCtaCopy;
  prefix: string;
  locale: string;
  access: UstaadAccessMode;
}) {
  const hydrated = useHydrated();
  const session = useSession();
  const [member, setMember] = useState<boolean | null>(null);
  const signedIn = session !== null;

  useEffect(() => {
    if (!signedIn) return;
    if (DATA_MODE !== 'api') {
      setMember(false);
      return;
    }
    let live = true;
    void authed(locale, '/ustaad/me', ANY).then((res) => {
      if (live) setMember(res.ok);
    });
    return () => {
      live = false;
    };
  }, [signedIn, locale]);

  const staffExpired = useStaffSessionExpired();
  const resign = useStaffResignIn();
  const state = mechanicsCta({
    hydrated,
    signedIn,
    role: session?.role ?? null,
    member,
    access,
    staffExpired,
  });

  return (
    <section
      aria-labelledby="mechanics-cta-title"
      aria-busy={state === 'checking'}
      className="mt-10 rounded-hero border border-line-card bg-surface p-8 shadow-card tab:p-10"
    >
      <h2 id="mechanics-cta-title" className="font-heading text-2xl font-extrabold text-ink">
        {copy.title}
      </h2>
      {state === 'checking' ? (
        <>
          <p className="mt-2 max-w-2xl text-sm text-muted">{copy.checking}</p>
          {/* Holds the button's place so nothing jumps when the answer comes (CLS). */}
          <div aria-hidden="true" className="skeleton mt-5 h-11 w-56 rounded-button" />
        </>
      ) : state === 'staff-expired' ? (
        <>
          <p className="mt-2 max-w-2xl text-sm text-muted">{copy.staffExpiredBody}</p>
          <button
            type="button"
            onClick={resign}
            data-track="mechanics_staff_resignin_click"
            className={`${button} mt-5`}
          >
            {copy.staffExpiredAction}
          </button>
        </>
      ) : state === 'open' ? (
        <>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            {session?.role === 'admin' ? copy.staffOpenBody : copy.openBody}
          </p>
          <Link href={`${prefix}/ustaad`} data-track="mechanics_open_network" className={`${button} mt-5`}>
            <span>{copy.open}</span>
            <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
          </Link>
        </>
      ) : state === 'workshop-not-offered' ? (
        <>
          <p className="mt-2 max-w-2xl text-sm text-muted">{copy.workshopNotOffered}</p>
          <Link
            href={`${prefix}/partner/workshop`}
            data-track="mechanics_workshop_portal"
            className={`${button} mt-5`}
          >
            {copy.workshopPortal}
          </Link>
        </>
      ) : (
        <>
          <p className="mt-2 max-w-2xl text-sm text-muted">{copy.applyBody}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href={`${prefix}/partners/apply/mechanic`} data-track="mechanics_apply" className={button}>
              <span>{copy.apply}</span>
              <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
            </Link>
            {signedIn ? null : (
              <Link
                href={loginHref(prefix, `${prefix}/mechanics`)}
                data-track="mechanics_sign_in"
                className="inline-flex min-h-11 items-center text-sm font-bold text-ink underline underline-offset-4"
              >
                {copy.signIn}
              </Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}
