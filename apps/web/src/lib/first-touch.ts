import { firstTouchFromSearch, parseFirstTouch, type FirstTouch } from '@mechdost/shared/first-touch';
import { analyticsAllowed } from './consent';

/**
 * First campaign touch (founder 2026-12-14: WhatsApp bot conversion = bot link click → sign-up → order). The UTM codes of
 * the visitor's first campaign landing, kept for 30 days and attached to `auth_signup_completed` and
 * `purchase_submitted`. Consent first: nothing is written to device storage until the visitor allowed analytics (a
 * touch seen before that is held in memory only), and it is deleted when consent is withdrawn
 * (`forgetFirstTouch`, called from `event-transport.ts`). Codes only: never a phone number, id or the URL.
 */
export const FIRST_TOUCH_KEY = 'mechdost-first-touch';
const TTL_MS = 30 * 24 * 3_600_000;

let pending: FirstTouch | null = null;

function stored(): FirstTouch | null {
  try {
    const raw = window.localStorage.getItem(FIRST_TOUCH_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { at?: unknown } & Record<string, unknown>;
    if (typeof v.at !== 'number' || Date.now() - v.at > TTL_MS) return null;
    return parseFirstTouch(v);
  } catch {
    return null;
  }
}

/** Called on every page view: remembers the landing's UTM codes as the first touch (the first one wins for 30 days). */
export function rememberFirstTouch(): void {
  try {
    pending ??= firstTouchFromSearch(window.location.search);
    if (!pending || !analyticsAllowed() || stored()) return;
    window.localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify({ ...pending, at: Date.now() }));
  } catch {
    // Storage blocked: the touch stays in memory for this tab.
  }
}

/** Props for the sign-up and order events: the first touch's codes, or nothing. */
export function firstTouchProps(): FirstTouch | Record<string, never> {
  if (typeof window === 'undefined') return {};
  return (analyticsAllowed() ? stored() : null) ?? pending ?? {};
}

export function forgetFirstTouch(): void {
  pending = null;
  try {
    window.localStorage.removeItem(FIRST_TOUCH_KEY);
  } catch {
    // nothing stored
  }
}
