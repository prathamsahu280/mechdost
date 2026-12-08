import type { UstaadAccessDecision } from '@mechdost/shared/ustaad/access';

export type UstaadGateView = 'children' | 'entry' | 'sign_in' | 'not_found';

/**
 * What the client gate draws for a decision (spec 23 § 4a-bis / § 4a-ter); `path` has no locale (`stripLocale`, so
 * `/hi/ustaad` is `/ustaad`). The Home (`/ustaad`) is
 * never "page not found" for a signed-out visitor: the server already answers the placeholder there in API mode, and
 * the gate does the same when it decides instead (demo builds, a stale signed-in hint cookie; bug 2026-12-08). Every
 * other network page keeps the 404 for the signed-out during the staff preview; a signed-in non-member gets their
 * entry card. Presentation only: the API stays the boundary.
 */
export function ustaadGateView(
  decision: UstaadAccessDecision,
  signedIn: boolean,
  path: string,
): UstaadGateView {
  if (decision === 'allow') return 'children';
  if (decision === 'sign_in') return 'sign_in';
  if (signedIn) return 'entry';
  return path === '/ustaad' || path === '/ustaad/' ? 'sign_in' : 'not_found';
}
