'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RECHECK_MIN_GAP_MS, createRecheckThrottle, watchEmailVerified } from './email-verify-sync';
import { AUTH_MODE } from './mode';

/**
 * Real-mode email verification state for the account area (spec 01: email verified once, needed before the first
 * order). `unknown` until Firebase answers (and always in demo mode, where accounts count as verified); re-checked
 * when the tab becomes visible again (while not verified, at most once a minute), when another tab of this browser
 * announces a verification, and on demand ("check again"), because people open the link on their phone or in another
 * tab and the ID token stays stale until refreshed (SIM-LEAD-1). Firebase is
 * loaded on demand, so the account pages do not carry it in demo mode.
 */
export type EmailState = { kind: 'unknown' } | { kind: 'verified' | 'unverified'; email: string };

export function useEmailStatus(locale: string): {
  state: EmailState;
  /** Asks Firebase again (reload + forced token refresh when verified) and resolves with what it found. */
  recheck: () => Promise<EmailState>;
} {
  const [state, setState] = useState<EmailState>({ kind: 'unknown' });
  const stateRef = useRef(state);

  const recheck = useCallback(async (): Promise<EmailState> => {
    if (AUTH_MODE !== 'firebase') return stateRef.current;
    const next = await import('./firebase-client')
      .then((client) => client.emailStatus(locale))
      .then((status): EmailState =>
        status
          ? { kind: status.verified ? 'verified' : 'unverified', email: status.email }
          : { kind: 'unknown' },
      )
      .catch(() => stateRef.current);
    stateRef.current = next;
    setState(next);
    return next;
  }, [locale]);

  useEffect(() => {
    void recheck();
    // SIM-LEAD-1: the person opens the link on their phone or in another tab; the ID token here is stale until
    // refreshed. Re-check on focus only while not verified, at most once a minute...
    const allow = createRecheckThrottle(RECHECK_MIN_GAP_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && stateRef.current.kind !== 'verified' && allow())
        void recheck();
    };
    document.addEventListener('visibilitychange', onVisible);
    // ...and at once when the tab where the link was opened tells this browser's other tabs.
    const stopWatching = watchEmailVerified(() => {
      void recheck();
    });
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      stopWatching();
    };
  }, [recheck]);

  return { state, recheck };
}
