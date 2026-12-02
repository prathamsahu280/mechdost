import { safeNext } from '@/demo/session';
import { homeFor, type DemoRole } from '@/demo/session-state';

/** The sign-in page itself (any locale, with or without a trailing slash): never a place to return to. */
const LOGIN_PAGE = /^(\/hi)?\/login\/?$/;

/**
 * Where a person goes once signed in (founder 2026-12-02: "the customers after signing in should land at the home
 * page"). A same-site return path (`next`, set by checkout, booking, the network, admin…) wins for every role; it is
 * re-checked here (`safeNext`: no other origin, no `//`, no backslash, no control characters) and never points back
 * at the sign-in page. Otherwise customers land on the home page of their language, partners on their portal and
 * staff on the admin home. A brand-new account (`signUp`) still finishes on its account page, where the greeting and
 * the "verify your email" card are.
 */
export function afterSignInPath(input: {
  next: string | null;
  role: DemoRole;
  locale: string;
  signUp?: boolean;
}): string {
  const next = safeNext(input.next);
  if (next && !LOGIN_PAGE.test(new URL(next, 'https://mechdost.invalid').pathname)) return next;
  const prefix = input.locale === 'hi' ? '/hi' : '';
  if (input.role === 'customer') return input.signUp ? `${prefix}/account` : prefix || '/';
  return `${prefix}${homeFor(input.role)}`;
}
