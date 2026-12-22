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

/** An address of the staff console, in either language. */
export const isConsolePath = (path: string): boolean => /^(\/hi)?\/admin([/?#]|$)/.test(path);

/**
 * Staff alert links are `/login?next=/admin/…` (decision 2026-12-22): someone who arrives with a live staff session goes
 * straight on. Only for a confirmed session (an ended one needs the form, and would bounce between the two pages) and
 * only into the console. Everyone else sees the ordinary sign-in page, whatever `next` says.
 */
export function staffForward(next: string | null, arrivedAsStaff: boolean, live: boolean): string | null {
  const to = safeNext(next);
  return arrivedAsStaff && live && to !== null && isConsolePath(to) ? to : null;
}

/**
 * The address of the not-found page someone pressed "Sign in" on (founder 2026-12-22): the referrer, same site only.
 * Every unknown address has that link, so it says nothing about which addresses exist; the sign-in then opens the
 * address again and the server decides. Callers still pass the answer through `safeNext`.
 */
export function missingPage(): string | null {
  if (typeof document === 'undefined' || !document.referrer) return null;
  const url = new URL(document.referrer);
  return url.origin === location.origin ? `${url.pathname}${url.search}` : null;
}
