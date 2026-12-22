'use client';

import { useEffect, useState } from 'react';
import { dropStaffRole, useSession } from '@/demo/session';
import { AUTH_MODE } from './mode';
import { demoRoleFor } from './real-account';

let check: Promise<boolean> | null = null;

/**
 * Whether the signed-in staff member's staff session (password + phone code, a few hours) has ended (founder
 * 2026-12-02: "it's not really acknowledging that I'm a super admin"). The browser session was made at sign-in, so an
 * admin account is asked once per page load whether `GET /v1/me` still lists a staff grant; the API answers
 * `staffSessionExpired` and never the permissions. Other accounts are not asked.
 */
function askApi(): Promise<boolean> {
  check ??= import('./firebase-client')
    .then(async ({ currentIdToken, fetchMe }) => {
      // Starts Firebase and waits for the saved session (`fetchMe` alone reads the user before it is restored).
      await currentIdToken(document.documentElement.lang);
      const me = await fetchMe();
      if (me === null || me === 'blocked') return false;
      if (me.staffSessionExpired === true) return true;
      // Role revoked since the sign-in (founder 2026-12-22): this browser stops counting as staff.
      if (demoRoleFor(me) !== 'admin') dropStaffRole(me);
      return false;
    })
    .catch(() => false);
  return check;
}

/** `checking`: an admin account whose staff session has not been confirmed yet (admin pages wait, so no call is made early). */
export type StaffSessionState = 'checking' | 'expired' | 'ok';

export function useStaffSessionState(): StaffSessionState {
  const session = useSession();
  const flagged = session?.staffSessionExpired === true;
  const admin = session?.role === 'admin';
  const [answer, setAnswer] = useState<boolean | null>(null);
  useEffect(() => {
    if (!admin || AUTH_MODE !== 'firebase') return;
    let live = true;
    void askApi().then((v) => {
      if (live) setAnswer(v);
    });
    return () => {
      live = false;
    };
  }, [admin]);
  if (flagged || answer === true) return 'expired';
  if (admin && AUTH_MODE === 'firebase' && answer === null) return 'checking';
  return 'ok';
}

export function useStaffSessionExpired(): boolean {
  return useStaffSessionState() === 'expired';
}
