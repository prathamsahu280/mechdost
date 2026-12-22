'use client';

import { useEffect, useState } from 'react';
import { dropStaffRole, useSession } from '@/demo/session';
import { AUTH_MODE } from './mode';
import { demoRoleFor } from './real-account';

let check: Promise<boolean> | null = null;

/**
 * Whether the signed-in staff member's staff session (password + phone code, a few hours) has ended (founder
 * 2026-12-02: "it's not really acknowledging that I'm a super admin"). The browser session was made at sign-in, so an
 * admin account is asked once per page load (and again after a sign-in in it, `resetStaffSessionCheck`) whether
 * `GET /v1/me` still lists a staff grant; the API answers `staffSessionExpired` and never the permissions. Other
 * accounts are not asked. Exported for tests.
 */
export function staffSessionEnded(): Promise<boolean> {
  if (check) return check;
  const run: Promise<boolean> = import('./firebase-client')
    .then(async ({ currentIdToken, fetchMe }) => {
      // Starts Firebase and waits for the saved session (`fetchMe` alone reads the user before it is restored).
      await currentIdToken(document.documentElement.lang);
      const me = await fetchMe();
      // A sign-in finished meanwhile: this answer is about the session before it.
      if (check !== run) return staffSessionEnded();
      if (me === null || me === 'blocked') return false;
      if (me.staffSessionExpired === true) return true;
      // Role revoked since the sign-in (founder 2026-12-22): this browser stops counting as staff.
      if (demoRoleFor(me) !== 'admin') dropStaffRole(me);
      return false;
    })
    .catch(() => false);
  check = run;
  return run;
}

/**
 * A sign-in just finished: the answer kept for this page load is about the session before it. Without this, staff whose
 * session had ended signed in again and met the "Staff sign-in needed" card a second time (review 2026-12-22). Called
 * before the new session is stored, so everything that shows the state asks again.
 */
export function resetStaffSessionCheck(): void {
  check = null;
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
    void staffSessionEnded().then((v) => {
      if (live) setAnswer(v);
    });
    return () => {
      live = false;
    };
    // `session`: a new sign-in stores a new account object, and components of the page around it stay mounted.
  }, [admin, session]);
  if (flagged || answer === true) return 'expired';
  if (admin && AUTH_MODE === 'firebase' && answer === null) return 'checking';
  return 'ok';
}

export function useStaffSessionExpired(): boolean {
  return useStaffSessionState() === 'expired';
}
