import { useSyncExternalStore } from 'react';
import { type MechanicLanding, type MechanicModeView } from '@mechdost/shared/mechanic-mode';

/**
 * Mechanic mode on the website (founder 2026-12-08; balanced look chosen 2026-12-09; spec 23 § 4c). Who: a signed-in
 * account whose partner hint holds `mechanic` (a Mechanic Network member, or an approved mechanic who has not joined
 * yet, `mechanic-approval.ts`). How: the locale layout writes `<html data-mx data-mx-landing>` while the admin switch is
 * on, the pre-paint hint writes `data-partner~="mechanic"`, and CSS in globals.css ("Mechanic mode") hides or shows the
 * `.mx-*` classes below before first paint. Pages stay static, nothing shifts, nothing is blocked: every hidden link
 * still works by URL, footer and search. Presentation only; the API decides access.
 *
 * Classes (globals.css):
 * - `mx-hide`: hidden for a mechanic (Workshops, For business, Roadside, the join pitch … in the header, dock and home).
 * - `mx-only`: shown only to a mechanic (उस्ताद अड्डा, Jobs, My orders, the Mechanic counter).
 */

/** The `<html>` attributes for the layout: `data-mx` only while the admin switch is on. */
export function mechanicModeAttrs(view: MechanicModeView): {
  'data-mx'?: string;
  'data-mx-rsa'?: string;
  'data-mx-landing': string;
} {
  return {
    ...(view.enabled ? { 'data-mx': '' } : {}),
    ...(view.enabled && view.roadside ? { 'data-mx-rsa': '' } : {}),
    'data-mx-landing': view.landing,
  };
}

/** Browser: mechanic mode is on (the admin switch). */
export function mechanicModeOn(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.hasAttribute('data-mx');
}

/** Browser: mechanic mode is on and roadside jobs for mechanics are switched on (the "Roadside jobs" entries show). */
export function mechanicRoadsideOn(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.hasAttribute('data-mx-rsa');
}

const noSubscription = (): (() => void) => () => undefined;

/**
 * Render-safe form of `mechanicRoadsideOn` (React error #418, founder 2026-12-13). Reading `document` while rendering
 * made the server HTML (no document: false) differ from the first client render (attribute present: true), so React threw
 * a hydration error on every page with the Mechanic counter or the account menu. A `useSyncExternalStore` with a
 * server snapshot of `false` renders the server's answer during hydration and then re-renders with the real one.
 * Never call `mechanicRoadsideOn()` (or `mechanicModeOn()`) in a component body: use this hook.
 */
export function useMechanicRoadsideOn(): boolean {
  return useSyncExternalStore(noSubscription, mechanicRoadsideOn, () => false);
}

/** Browser: where a mechanic lands after sign-in (admin `auth.mechanic_landing_network`). */
export function landingSetting(): MechanicLanding {
  if (typeof document === 'undefined') return 'home';
  return document.documentElement.getAttribute('data-mx-landing') === 'network' ? 'network' : 'home';
}

/** Mechanic mode applies to this viewer: the switch is on and their kinds hold `mechanic`. */
export function mechanicModeFor(kinds: readonly string[], on: boolean): boolean {
  return on && kinds.includes('mechanic');
}
