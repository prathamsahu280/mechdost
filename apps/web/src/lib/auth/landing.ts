import { safeNext } from '@/demo/session';
import { homeFor, type DemoRole } from '@/demo/session-state';
import type { MechanicLanding } from '@mechdost/shared/mechanic-mode';

/** The sign-in page itself (any locale, with or without a trailing slash): never a place to return to. */
const LOGIN_PAGE = /^(\/hi)?\/login\/?$/;

/**
 * Where a person goes once signed in (founder 2026-12-02: "the customers after signing in should land at the home
 * page"). A same-site return path (`next`, set by checkout, booking, the network, admin…) wins for every role; it is
 * re-checked here (`safeNext`: no other origin, no `//`, no backslash, no control characters) and never points back
 * at the sign-in page. Otherwise customers land on the home page of their language, partners on their portal and
 * staff on the admin home. A brand-new account lands on the home page too (founder 2026-12-02, Q-LAND-1); the home
 * page greets it and reminds it to verify its email (`components/home/welcome-reminder*`).
 */
export function afterSignInPath(input: {
  next: string | null;
  role: DemoRole;
  locale: string;
  /**
   * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): set when the switch is on and the account is an
   * approved mechanic or a member; `network` sends them to उस्ताद अड्डा (admin `auth.mechanic_landing_network`).
   * Only for the customer landing: a workshop owner who is also a mechanic keeps the workshop portal.
   */
  mechanic?: MechanicLanding | null;
}): string {
  const next = safeNext(input.next);
  if (next && !LOGIN_PAGE.test(new URL(next, 'https://mechdost.invalid').pathname)) return next;
  const prefix = input.locale === 'hi' ? '/hi' : '';
  if (input.role === 'customer') return input.mechanic === 'network' ? `${prefix}/ustaad` : prefix || '/';
  return `${prefix}${homeFor(input.role)}`;
}

/** What `afterSignInPath` chose, for the `signin_landing` event (codes only). */
export function landingKind(path: string, next: string | null): 'next' | 'network' | 'home' | 'portal' {
  const safe = safeNext(next);
  if (safe && path === safe) return 'next';
  if (/^(\/hi)?\/ustaad$/.test(path)) return 'network';
  if (path === '/' || path === '/hi') return 'home';
  return 'portal';
}

/**
 * After a sign-in that switched the account of this page load: where to go with a hard navigation (a full load, so
 * nothing of the other account survives), or null for the normal in-app navigation. The target is re-checked with
 * `safeNext` (same site only, no open redirect).
 */
export function hardLandingTarget(to: string, switched: boolean): string | null {
  return switched ? safeNext(to) : null;
}
