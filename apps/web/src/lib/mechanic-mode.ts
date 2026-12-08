import {
  MECHANIC_VARIANTS,
  type MechanicLanding,
  type MechanicModeView,
  type MechanicVariant,
} from '@mechdost/shared/mechanic-mode';

/**
 * Mechanic mode on the website (founder 2026-12-08, PROPOSED; spec 23 § 4c). Who: a signed-in account whose partner
 * hint holds `mechanic` (a Mechanic Network member, or an approved mechanic who has not joined yet, `mechanic-approval.ts`).
 * How: the locale layout writes `<html data-mx="a|b|c" data-mx-landing>` while the admin switch is on, the pre-paint
 * hint writes `data-partner~="mechanic"`, and CSS in globals.css ("Mechanic mode") hides or shows the `.mx-*` classes
 * below before first paint. Pages stay static, nothing shifts, nothing is blocked: every hidden link still works by URL,
 * footer and search. Presentation only; the API decides access.
 *
 * Classes (globals.css):
 * - `mx-hide`: hidden for a mechanic in every variant (Workshops, For business, Roadside in the header and dock …).
 * - `mx-only`: shown only to a mechanic (उस्ताद अड्डा, Jobs, My orders in the header …).
 * - `mx-hide-bc` / `mx-only-b` / `mx-only-c` / `mx-hide-c`: variant-specific (the Mechanic counter and the hero).
 */

/** The variant the build uses when mechanic mode is on (server env, not a user setting; default balanced). */
export function buildVariant(): MechanicVariant {
  const v = process.env.MECHANIC_MODE_VARIANT;
  return (MECHANIC_VARIANTS as readonly string[]).includes(v ?? '') ? (v as MechanicVariant) : 'b';
}

/**
 * The `<html>` attributes for the layout. `demo` builds (browser demo, no API) also carry `data-mx-demo`, which lets the
 * founder's demo pick a variant through the server route `/api/demo/mechanic-mode` (a cookie the pre-paint script
 * honours only in demo builds); production never reads that cookie.
 */
export function mechanicModeAttrs(
  view: MechanicModeView,
  variant: MechanicVariant,
  demo: boolean,
): { 'data-mx'?: string; 'data-mx-landing'?: string; 'data-mx-demo'?: string } {
  return {
    ...(view.enabled ? { 'data-mx': variant } : {}),
    'data-mx-landing': view.landing,
    ...(demo ? { 'data-mx-demo': '' } : {}),
  };
}

/** Demo-build cookies set by `/api/demo/mechanic-mode` (identity-free presentation choices). */
export const MX_VARIANT_COOKIE = 'md-mxv';
export const MX_LANDING_COOKIE = 'md-mxl';

/** Browser: the active variant, or null when mechanic mode is off. */
export function activeVariant(): MechanicVariant | null {
  if (typeof document === 'undefined') return null;
  const v = document.documentElement.getAttribute('data-mx');
  return (MECHANIC_VARIANTS as readonly string[]).includes(v ?? '') ? (v as MechanicVariant) : null;
}

/** Browser: where a mechanic lands after sign-in (admin `auth.mechanic_landing_network`). */
export function landingSetting(): MechanicLanding {
  if (typeof document === 'undefined') return 'network';
  return document.documentElement.getAttribute('data-mx-landing') === 'home' ? 'home' : 'network';
}

/**
 * The cookies `/api/demo/mechanic-mode?variant=a|b|c|off&landing=network|home` sets (demo builds only; anything else is
 * ignored). Returns null when nothing valid was asked for.
 */
export function demoMechanicCookies(variant: string | null, landing: string | null): string[] | null {
  const out: string[] = [];
  const attrs = 'path=/; max-age=2592000; samesite=lax';
  if (variant !== null && ['a', 'b', 'c', 'off'].includes(variant))
    out.push(`${MX_VARIANT_COOKIE}=${variant}; ${attrs}`);
  if (landing === 'network' || landing === 'home') out.push(`${MX_LANDING_COOKIE}=${landing}; ${attrs}`);
  return out.length > 0 ? out : null;
}

/** Mechanic mode applies to this viewer: the switch is on and their kinds hold `mechanic`. */
export function mechanicModeFor(kinds: readonly string[], variant: MechanicVariant | null): boolean {
  return variant !== null && kinds.includes('mechanic');
}
