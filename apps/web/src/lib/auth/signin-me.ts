/**
 * The profile the sign-in answer carried (the API's own `meView`, same shape as `GET /v1/me`), handed to the page the
 * person lands on (staff confirm speed, 2026-12-03). The admin frame used to show a skeleton until its own `/v1/me`
 * answered (one more API round trip after landing); it now starts from this and still asks `/v1/me` behind it.
 * Memory only (never storage), for {@link SIGN_IN_ME_TTL_MS}; a UI hint, never an authorization check (the API
 * checks every call). Light: no imports.
 */
export const SIGN_IN_ME_TTL_MS = 15_000;

let seed: { me: unknown; at: number } | null = null;

/** Keep the access part of the sign-in answer's profile for the landing page (no name, phone or email kept). */
export function seedSignInMe(me: unknown, now: number = Date.now()): void {
  if (typeof me !== 'object' || me === null) {
    seed = null;
    return;
  }
  seed = {
    me: {
      ...('permissions' in me ? { permissions: me.permissions } : {}),
      ...('allCitiesPermissions' in me ? { allCitiesPermissions: me.allCitiesPermissions } : {}),
    },
    at: now,
  };
}

/** The profile of the sign-in that just happened, or null (none, or older than the TTL). */
export function peekSignInMe(now: number = Date.now()): unknown {
  if (!seed) return null;
  if (now - seed.at > SIGN_IN_ME_TTL_MS) {
    seed = null;
    return null;
  }
  return seed.me;
}

/** Sign-out: forget it. */
export function clearSignInMe(): void {
  seed = null;
}
