'use client';

import { useEffect, useState } from 'react';
import { dropStaffRole, useSession } from '@/demo/session';
import { AUTH_MODE } from './mode';
import { demoRoleFor, type RealMe } from './real-account';

/** What the API said about a staff session. `unknown`: it did not answer (offline, no browser session), or not in time. */
type StaffAnswer = 'live' | 'expired' | 'unknown';

/**
 * The longest a console page waits for that answer. `fetch` has no time limit and the sign-in service gives up only
 * after 30 to 60 seconds, so a request that hung kept staff on an empty skeleton (review 2026-12-22). After it the
 * console opens as it does when the request fails (the API checks every call and each panel shows its own error), and a
 * later answer still counts.
 */
export const STAFF_ANSWER_LIMIT_MS = 8000;

/** `answer` when it comes; `inTime` the same, or `unknown` at the limit. One per page load, shared by every reader. */
interface Check {
  answer: Promise<StaffAnswer>;
  inTime: Promise<StaffAnswer>;
}
let check: Check | null = null;

/**
 * Whether the signed-in staff member's staff session (password + phone code, a few hours) has ended (founder
 * 2026-12-02: "it's not really acknowledging that I'm a super admin"). The browser session was made at sign-in, so an
 * admin account is asked once per page load whether `GET /v1/me` still lists a staff grant; the API answers
 * `staffSessionExpired` and never the permissions. Other accounts are not asked. Exported for tests.
 */
export function askStaffSession(): Check {
  if (check) return check;
  const answer = import('./firebase-client')
    .then(async ({ currentIdToken, fetchMe }): Promise<StaffAnswer> => {
      // Starts Firebase and waits for the saved session (`fetchMe` alone reads the user before it is restored).
      await currentIdToken(document.documentElement.lang);
      const me = await fetchMe();
      // A sign-in finished meanwhile: this answer is about the session before it.
      if (check?.answer !== answer) return askStaffSession().answer;
      if (me === null || me === 'blocked') return 'unknown';
      if (me.staffSessionExpired === true) return 'expired';
      // Role revoked since the sign-in (founder 2026-12-22): this browser stops counting as staff.
      if (demoRoleFor(me) !== 'admin') dropStaffRole(me);
      return 'live';
    })
    .catch((): StaffAnswer => 'unknown');
  const limit = new Promise<StaffAnswer>((resolve) => {
    setTimeout(resolve, STAFF_ANSWER_LIMIT_MS, 'unknown');
  });
  check = { answer, inTime: Promise.race([answer, limit]) };
  return check;
}

/**
 * A sign-in just finished with this profile, so the API has already said it: the console opens without asking again.
 * It also replaces the answer about the session before, or staff whose session had ended would sign in and meet the
 * "Staff sign-in needed" card a second time (review 2026-12-22). Called before the new session is stored, so everything
 * on screen that shows the state reads the new one.
 */
export function noteStaffSignIn(me: RealMe): void {
  const answer = Promise.resolve<StaffAnswer>(me.staffSessionExpired === true ? 'expired' : 'live');
  check = { answer, inTime: answer };
}

/**
 * `checking`: an admin account whose staff session has not been confirmed yet (admin pages wait, so no call is made
 * early; never longer than {@link STAFF_ANSWER_LIMIT_MS}). `unknown`: no answer; the pages open, as nothing says it ended.
 */
export type StaffSessionState = 'checking' | 'expired' | 'unknown' | 'ok';

export function useStaffSessionState(): StaffSessionState {
  const session = useSession();
  const flagged = session?.staffSessionExpired === true;
  const admin = session?.role === 'admin';
  const [answer, setAnswer] = useState<StaffAnswer | null>(null);
  useEffect(() => {
    if (!admin || AUTH_MODE !== 'firebase') return;
    let live = true;
    const tell = (a: StaffAnswer) => {
      if (live) setAnswer(a);
    };
    const { inTime, answer: late } = askStaffSession();
    void inTime.then(tell);
    void late.then(tell);
    return () => {
      live = false;
    };
    // `session`: a new sign-in stores a new account object, and components of the page around it stay mounted.
  }, [admin, session]);
  if (flagged || answer === 'expired') return 'expired';
  if (!admin || AUTH_MODE !== 'firebase') return 'ok';
  if (answer === null) return 'checking';
  return answer === 'live' ? 'ok' : 'unknown';
}

export function useStaffSessionExpired(): boolean {
  return useStaffSessionState() === 'expired';
}
