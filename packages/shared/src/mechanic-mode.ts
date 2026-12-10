/**
 * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): a signed-in approved mechanic or Mechanic Network member
 * sees the site without what a mechanic does not use and with the network up front. Presentation only: no page is
 * blocked, the API decides access.
 *
 * Two admin settings (operational registry, `settings.ts`) feed the website through the public
 * `GET /v1/site/mechanic-mode`: the master switch and where a mechanic lands after sign-in. The founder chose the
 * balanced look (header chip, nav swap, Mechanic counter under the hero) on 2026-12-09; there is no variant setting.
 */
export const MECHANIC_MODE_KEYS = {
  enabled: 'site.mechanic_mode',
  landingNetwork: 'auth.mechanic_landing_network',
  /** Roadside jobs for mechanics (spec 22 "Responder kinds"): shows the Roadside jobs entries in mechanic mode. */
  roadside: 'roadside.mechanics_enabled',
} as const;

export type MechanicModeKey = (typeof MECHANIC_MODE_KEYS)[keyof typeof MECHANIC_MODE_KEYS];

export function isMechanicModeKey(key: string): key is MechanicModeKey {
  return (
    key === MECHANIC_MODE_KEYS.enabled ||
    key === MECHANIC_MODE_KEYS.landingNetwork ||
    key === MECHANIC_MODE_KEYS.roadside
  );
}

/** Where a mechanic lands after sign-in when no return path is given. */
export const MECHANIC_LANDINGS = ['network', 'home'] as const;
export type MechanicLanding = (typeof MECHANIC_LANDINGS)[number];

export interface MechanicModeView {
  enabled: boolean;
  landing: MechanicLanding;
  /** `roadside.mechanics_enabled` is on globally or in at least one city: the Roadside jobs entries show (the page itself checks the mechanic's own city). */
  roadside: boolean;
}

export const MECHANIC_MODE_OFF: MechanicModeView = { enabled: false, landing: 'home', roadside: false };

/** A public answer (or anything else) as a view; malformed = off, so a broken answer never changes the site. */
export function readMechanicMode(body: unknown): MechanicModeView {
  if (typeof body !== 'object' || body === null) return MECHANIC_MODE_OFF;
  const b = body as Record<string, unknown>;
  return {
    enabled: b.enabled === true,
    landing: b.landing === 'network' ? 'network' : 'home',
    roadside: b.roadside === true,
  };
}
