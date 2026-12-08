/**
 * A plain "someone is signed in on this browser" flag the server can read (SIM-B1). Sign-in lives in the browser
 * (Firebase + local session), so the server cannot tell a signed-out visitor from a member; this cookie lets the
 * Ustaad layout answer the real 404 to signed-out visitors during the staff preview instead of rendering the network
 * for the client gate to hide. It carries no identity and is never an auth boundary: the API checks every
 * `/v1/ustaad/*` call, and a hand-set cookie only shows the client gate's own "page not found".
 */
export const SIGNED_IN_HINT = 'md-signed-in';

export const signedInHintCookie = (on: boolean): string =>
  on
    ? `${SIGNED_IN_HINT}=1; path=/; max-age=31536000; samesite=lax; secure`
    : `${SIGNED_IN_HINT}=; path=/; max-age=0; samesite=lax; secure`;

export function writeSignedInHint(on: boolean): void {
  if (typeof document === 'undefined') return;
  document.cookie = signedInHintCookie(on);
}

let synced = false;
/** Once per page load: a session from before the hint existed gets it; a stale hint without a session is cleared. */
export function syncSignedInHint(signedIn: boolean): void {
  if (synced || typeof document === 'undefined') return;
  synced = true;
  const has = document.cookie.split('; ').includes(`${SIGNED_IN_HINT}=1`);
  if (has !== signedIn) writeSignedInHint(signedIn);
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
 * It also marks `<html data-partner="shop mechanic">` from the partner hint (`lib/partner-space.ts`, founder
 * 2026-12-01), only while signed in, so partners never see the "Become a partner" pitch flash before their own space.
 * Demo builds only (`<html data-mx-demo>`, never in production): the mechanic-mode variant and landing cookies of
 * `/api/demo/mechanic-mode` (founder demo 2026-12-08, `lib/mechanic-mode.ts`) override `data-mx` / `data-mx-landing`.
 */
export const SIGNED_IN_INIT_SCRIPT = `(function(){try{var c=document.cookie.split('; ');var h=document.documentElement;if(h.hasAttribute&&h.hasAttribute('data-mx-demo')){for(var j=0;j<c.length;j++){if(c[j].indexOf('md-mxv=')===0){var m=c[j].slice(7);if(m==='off')h.removeAttribute('data-mx');else if(/^[abc]$/.test(m))h.setAttribute('data-mx',m);}if(c[j].indexOf('md-mxl=')===0){var l=c[j].slice(7);if(l==='home'||l==='network')h.setAttribute('data-mx-landing',l);}}}if(c.indexOf('${SIGNED_IN_HINT}=1')!==-1){document.documentElement.setAttribute('data-signed-in','');for(var i=0;i<c.length;i++){if(c[i].indexOf('md-partner=')===0){var v=c[i].slice(11);if(/^[a-z_]+(\\.[a-z_]+)*$/.test(v))document.documentElement.setAttribute('data-partner',v.replace(/\\./g,' '));}}}}catch(e){}})();`;
