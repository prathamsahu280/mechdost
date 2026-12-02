'use client';

import { lazy, Suspense, useEffect, useState } from 'react';
import { hasWelcomeMark } from '@/lib/auth/welcome-flag';
import type { WelcomeReminderProps } from './welcome-reminder';

/**
 * Loader for the home page's welcome + verify-email reminder (founder 2026-12-02). The home page imports only this file
 * (JS budget, spec 16): it reads one storage key after hydration and loads the reminder's chunk (Firebase, the email
 * check, the session) only on a device where an account was just created. Everyone else downloads nothing more.
 */
const Reminder = /* @__PURE__ */ lazy(() => import('./welcome-reminder'));

export function WelcomeReminderLazy(props: WelcomeReminderProps) {
  const [marked, setMarked] = useState(false);
  useEffect(() => {
    let store: Storage | null;
    try {
      store = window.localStorage;
    } catch {
      store = null;
    }
    setMarked(hasWelcomeMark(store));
  }, []);
  if (!marked) return null;
  return (
    <Suspense fallback={null}>
      <Reminder {...props} />
    </Suspense>
  );
}
