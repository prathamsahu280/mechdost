/**
 * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): a signed-in approved mechanic or Mechanic Network member
 * sees the site without what a mechanic does not use and with the network up front. Presentation only: no page is
 * blocked, the API decides access.
 *
 * Two admin settings (operational registry, `settings.ts`) feed the website through the public
 * `GET /v1/site/mechanic-mode`: the master switch and where a mechanic lands after sign-in. The variant (how much
 * prominence) is a build/demo choice, not an admin or user setting, until the founder picks one.
 */
export const MECHANIC_MODE_KEYS = {
  enabled: 'site.mechanic_mode',
  landingNetwork: 'auth.mechanic_landing_network',
} as const;

export type MechanicModeKey = (typeof MECHANIC_MODE_KEYS)[keyof typeof MECHANIC_MODE_KEYS];

export function isMechanicModeKey(key: string): key is MechanicModeKey {
  return key === MECHANIC_MODE_KEYS.enabled || key === MECHANIC_MODE_KEYS.landingNetwork;
}

/** Where a mechanic lands after sign-in when no return path is given. */
export const MECHANIC_LANDINGS = ['network', 'home'] as const;
export type MechanicLanding = (typeof MECHANIC_LANDINGS)[number];

/**
 * Prominence variants for the founder's demo (2026-12-08): `a` subtle (header chip and nav swap only), `b` balanced
 * (plus the Mechanic counter band under the hero), `c` bold (the counter leads the home page, the hero steps aside).
 */
export const MECHANIC_VARIANTS = ['a', 'b', 'c'] as const;
export type MechanicVariant = (typeof MECHANIC_VARIANTS)[number];

export interface MechanicModeView {
  enabled: boolean;
  landing: MechanicLanding;
}

export const MECHANIC_MODE_OFF: MechanicModeView = { enabled: false, landing: 'network' };

export function readMechanicVariant(value: unknown, fallback: MechanicVariant = 'b'): MechanicVariant {
  return typeof value === 'string' && (MECHANIC_VARIANTS as readonly string[]).includes(value)
    ? (value as MechanicVariant)
    : fallback;
}

/** A public answer (or anything else) as a view; malformed = off, so a broken answer never changes the site. */
export function readMechanicMode(body: unknown): MechanicModeView {
  if (typeof body !== 'object' || body === null) return MECHANIC_MODE_OFF;
  const b = body as Record<string, unknown>;
  return {
    enabled: b.enabled === true,
    landing: b.landing === 'home' ? 'home' : 'network',
  };
}
