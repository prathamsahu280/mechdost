/**
 * A plain "someone is signed in on this browser" flag the server can read (SIM-B1). Sign-in lives in the browser
 * (Firebase + local session), so the server cannot tell a signed-out visitor from a member; this cookie lets the
 * Ustaad layout answer the real 404 to signed-out visitors during the staff preview instead of rendering the network
 * for the client gate to hide. It carries no identity and is never an auth boundary: the API checks every
 * `/v1/ustaad/*` call, and a hand-set cookie only shows the client gate's own "page not found".
 */
export const SIGNED_IN_HINT = 'md-signed-in';

/**
 * "This browser's account is staff" (founder 2026-12-22: `/admin` must look like it does not exist). The server answers
 * the ordinary 404 on `/admin` without it (`lib/admin-hidden.ts`, `proxy.ts`). A constant with no identity, written only
 * for an account whose staff role came from the API (`GET /v1/me`), cleared at sign-out and when the role is gone. It is
 * NEVER an auth boundary: anyone can set it by hand and then gets the console's public shell code, which itself shows
 * "Page not found" (`admin-gate.tsx`); the API checks every `/v1/admin/*` call.
 */
export const STAFF_HINT = 'md-staff';

const hintCookie = (name: string, on: boolean): string =>
  `${name}=${on ? '1' : ''}; path=/; max-age=${on ? '31536000' : '0'}; samesite=lax; secure`;

export const signedInHintCookie = (on: boolean): string => hintCookie(SIGNED_IN_HINT, on);

export function writeSignedInHint(on: boolean): void {
  if (typeof document === 'undefined') return;
  document.cookie = signedInHintCookie(on);
}

/**
 * "This browser's account reads the Mechanic Network as staff" (founder 2026-12-15: the menu showed Create and Me for a
 * moment, then shrank to the staff menu). Constant value, no identity; it only lets the server draw the right menu on the
 * first paint, grants nothing (every `/v1/ustaad/*` call is checked by the API) and `GET /ustaad/me` corrects it. Set and
 * cleared by `staff-reader-state.ts`; cleared at every sign-in and sign-out, so another account never inherits it.
 */
export const USTAAD_READER_HINT = 'md-ustaad-reader';

/** Drops the guess (every sign-in and sign-out): one short line, so the code that runs on every page stays small. */
export function clearUstaadReaderHint(): void {
  if (typeof document !== 'undefined')
    document.cookie = `${USTAAD_READER_HINT}=; path=/; max-age=0; samesite=lax; secure`;
}

export function writeUstaadReaderHint(on: boolean): void {
  if (typeof document === 'undefined') return;
  document.cookie = on
    ? `${USTAAD_READER_HINT}=1; path=/; max-age=2592000; samesite=lax; secure`
    : `${USTAAD_READER_HINT}=; path=/; max-age=0; samesite=lax; secure`;
}

export function writeStaffHint(on: boolean): void {
  if (typeof document !== 'undefined') document.cookie = hintCookie(STAFF_HINT, on);
}

let synced = false;
/**
 * Once per page load: a session from before a hint existed gets it; a stale hint without a session is cleared. The
 * staff hint is written again on every load, because Safari keeps a cookie written by a script for 7 days at most. Staff
 * whose hint was missing (signed in before 2026-12-22, or more than 7 days away) and who opened an `/admin` address got
 * the 404: with the hint back, that address is loaded once more. No loop: it needs a missing hint that is present after
 * the write.
 */
export function syncSignedInHint(signedIn: boolean, staff: boolean): void {
  if (synced || typeof document === 'undefined') return;
  synced = true;
  const has = (name: string) => document.cookie.split('; ').includes(`${name}=1`);
  if (has(SIGNED_IN_HINT) !== signedIn) writeSignedInHint(signedIn);
  const had = has(STAFF_HINT);
  if (staff || had) writeStaffHint(staff);
  if (!had && has(STAFF_HINT) && /^(\/hi)?\/admin(\/|$)/.test(location.pathname)) location.reload();
}

/** Server side: during the staff preview, in API mode, a request without the hint gets the real 404. */
export const ustaadHiddenOnServer = (
  access: 'staff_preview' | 'open',
  hint: string | undefined,
  mode: 'api' | 'demo',
): boolean => mode === 'api' && access === 'staff_preview' && hint !== '1';

/**
 * Runs before first paint (root layout `<head>`): marks `<html data-signed-in>` when the hint cookie is set, so home
 * blocks that differ for signed-in and signed-out visitors (the "For mechanics" band, founder 2026-11-30) paint the
 * right version without a flash or a layout shift, while the page stays static. Presentation only, never access.
 * It also marks `<html data-partner="shop mechanic">` from the partner hint (`lib/partner-kinds.ts`, founder
 * 2026-12-01), only while signed in, so partners never see the "Become a partner" pitch flash before their own space.
 * And `<html data-ordered>` for an account that ordered before (`lib/ordered-hint.ts`, 2026-12-25): no first order offer.
 */
export const SIGNED_IN_INIT_SCRIPT = `(function(){try{var c=document.cookie.split('; ');if(c.indexOf('${SIGNED_IN_HINT}=1')!==-1){document.documentElement.setAttribute('data-signed-in','');if(c.indexOf('md-ordered=1')!==-1)document.documentElement.setAttribute('data-ordered','');for(var i=0;i<c.length;i++){if(c[i].indexOf('md-partner=')===0){var v=c[i].slice(11);if(/^[a-z_]+(\\.[a-z_]+)*$/.test(v))document.documentElement.setAttribute('data-partner',v.replace(/\\./g,' '));}}}}catch(e){}})();`;
