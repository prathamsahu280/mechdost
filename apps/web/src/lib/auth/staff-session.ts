'use client';

import { useEffect, useState } from 'react';
import { useSession } from '@/demo/session';
import { AUTH_MODE } from './mode';

let check: Promise<boolean> | null = null;

/**
 * Whether the signed-in staff member's staff session (password + phone code, a few hours) has ended (founder
 * 2026-12-02: "it's not really acknowledging that I'm a super admin"). The browser session was made at sign-in, so an
 * admin account is asked once per page load whether `GET /v1/me` still lists a staff grant; the API answers
 * `staffSessionExpired` and never the permissions. Other accounts are not asked.
 */
function askApi(): Promise<boolean> {
  check ??= import('./firebase-client')
    .then(async ({ fetchMe }) => {
      const me = await fetchMe();
      return me !== null && me !== 'blocked' && me.staffSessionExpired === true;
    })
    .catch(() => false);
  return check;
}

export function useStaffSessionExpired(): boolean {
  const session = useSession();
  const flagged = session?.staffSessionExpired === true;
  const admin = session?.role === 'admin';
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!admin || AUTH_MODE !== 'firebase') return;
    let live = true;
    void askApi().then((v) => {
      if (live) setExpired(v);
    });
    return () => {
      live = false;
    };
  }, [admin]);
  return flagged || (admin && expired);
}
