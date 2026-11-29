'use client';

import { useEffect, useState } from 'react';
import { missingToken } from './auth/token-outcome';

/**
 * True once it is known that nobody is signed in. A record page whose code in the URL is malformed never asks the API
 * (so it cannot learn "sign in" from an answer); a signed-out visitor still gets the sign-in prompt rather than "not
 * found" (QA pass 3, 2026-11-16). `enabled` is false while the page has a good code and asks the API itself.
 */
export function useSignedOut(enabled: boolean, locale: string): boolean {
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void import('./auth/firebase-client')
      .then(async ({ currentIdToken }) => {
        const token = await currentIdToken(locale);
        // A token that could not be fetched for a network reason is not "signed out" (bug 2026-11-29).
        return !token && missingToken().code === 'AUTH_REQUIRED';
      })
      .catch(() => false)
      .then((out) => {
        if (live) setSignedOut(out);
      });
    return () => {
      live = false;
    };
  }, [enabled, locale]);
  return signedOut;
}
