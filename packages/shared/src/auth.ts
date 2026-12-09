import { CUSTOMER_ROLE, isRoleKey, ROLES, type Grant } from './rbac';

/**
 * Sign-in rules shared by the web and the API (spec 01 "Password sign-in", decision 2026-11-01).
 */

/** An Indian mobile number (E.164) or an email address (lower case). */
export type SignInIdentifier = { kind: 'phone'; value: string } | { kind: 'email'; value: string };

/**
 * Printable ASCII only (no spaces or a second @): look-alike letters from other scripts, fullwidth forms and
 * invisible characters are refused, so two emails that look the same can never be two accounts (security review
 * 2026-11-14, Unicode collisions).
 */
const EMAIL = /^[!-?A-~]+@[!-?A-~]+\.[!-?A-~]+$/;
const INDIAN_MOBILE = /^(?:\+?91|0?91|0)?([6-9]\d{9})$/;

/** Read what someone typed in "Phone number or email". Phones accept spaces, dashes, brackets, +91 and 0. */
export function parseSignInIdentifier(input: string): SignInIdentifier | null {
  const raw = input.trim();
  if (raw.length === 0 || raw.length > 254) return null;
  if (raw.includes('@')) {
    const value = raw.toLowerCase();
    return EMAIL.test(value) ? { kind: 'email', value } : null;
  }
  const m = INDIAN_MOBILE.exec(raw.replace(/[\s\-()]/g, ''));
  return m?.[1] ? { kind: 'phone', value: `+91${m[1]}` } : null;
}

/**
 * Staff grants are the ones not tied to a shop or workshop (platform or city scope), including roles an admin
 * created (no code list, learning L17). Holding one means signing in with password **and** a phone code. A system
 * role says itself whether it is staff: the `mechanic` grant (Ustaad Network member, scope self) is not, although it
 * names no shop or workshop (spec 23; it would otherwise be withheld from normal sessions).
 */
export function isStaffGrant(
  g: Pick<Grant, 'role' | 'shopId' | 'workshopId'> & Partial<Pick<Grant, 'cityId' | 'permissions'>>,
): boolean {
  if (isRoleKey(g.role)) return ROLES[g.role].staff;
  return g.role !== CUSTOMER_ROLE && g.shopId === null && g.workshopId === null;
}

/** The phone code of a staff sign-in must be this fresh when the second step reaches the API (seconds). */
export const STAFF_CODE_MAX_AGE_SECONDS = 300;
/**
 * Staff session (founder, 2026-12-09: "keep it like atleast 7 days if the session goes stale and if the website gets
 * loaded again and again then we can let it stay"): staff access stays while the person keeps using the site and ends
 * after this many days without activity, with an absolute cap as a safety net (Q-STAFF-SESS-1, default 30 days). Both
 * are admin settings (`staff.session_idle_days`, `staff.session_max_days`); these are the defaults.
 */
export const STAFF_SESSION_IDLE_DAYS_DEFAULT = 7;
export const STAFF_SESSION_MAX_DAYS_DEFAULT = 30;
/** A staff token with no activity record (no device-list row) keeps the old one-working-day limit (seconds). */
export const STAFF_SESSION_NO_RECORD_MAX_AGE_SECONDS = 12 * 3600;

export type StaffSessionStatus = 'active' | 'idle_expired' | 'max_age_expired';

/**
 * Whether a two-step staff session still opens staff access. `authTimeSec` is Firebase `auth_time` (the staff sign-in,
 * fixed for the whole sign-in); `lastActiveAtMs` is the device-list row's last activity (null: no row, old 12 h rule).
 * The cap never ends a session earlier than the idle time (a misconfigured pair cannot shorten it). A clock behind the
 * sign-in counts as no time passed.
 */
export function staffSessionStatus(input: {
  nowMs: number;
  authTimeSec: number;
  lastActiveAtMs: number | null;
  idleSeconds: number;
  maxSeconds: number;
}): StaffSessionStatus {
  const sinceSignIn = Math.max(0, input.nowMs / 1000 - input.authTimeSec);
  if (input.lastActiveAtMs === null)
    return sinceSignIn <= STAFF_SESSION_NO_RECORD_MAX_AGE_SECONDS ? 'active' : 'max_age_expired';
  if (sinceSignIn > Math.max(input.maxSeconds, input.idleSeconds)) return 'max_age_expired';
  const idle = Math.max(0, (input.nowMs - input.lastActiveAtMs) / 1000);
  return idle > input.idleSeconds ? 'idle_expired' : 'active';
}
/** Custom-token claim that marks a session made by both staff steps. */
export const STAFF_2FA_CLAIM = 'staff_2fa';

/**
 * Failed password sign-ins: growing waits instead of a lock (Q-SEC-3, decision 2026-12-03; NIST SP 800-63B-4 § 3.2.2,
 * OWASP Authentication Cheat Sheet "Login Throttling"). Counted per typed identifier (visible wait) and per account
 * (hidden: a try inside it is answered like a wrong password), every checked attempt counts before the password is
 * checked, a successful sign-in clears the counts, and a count is forgotten after a quiet day. The wait stops growing
 * at 5 minutes; only 100 misses in a row stop the password for a day (NIST ceiling), and even then a phone-code reset
 * or a fresh session of the account gets the owner in at once, so no stranger can hold them out.
 * `[fromMisses, waitSeconds]`: after the n-th counted miss the next attempt must wait the seconds of the last step whose
 * `fromMisses` ≤ n (3rd miss → 2 s, 4th → 5 s, 5th → 15 s, 6th → 30 s, 7th → 60 s, 8th → 120 s, 9th–99th → 300 s,
 * 100th → a day). Ascending in both columns.
 */
export const SIGNIN_WAIT_STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [3, 2],
  [4, 5],
  [5, 15],
  [6, 30],
  [7, 60],
  [8, 120],
  [9, 300],
  [100, 86_400],
];
/**
 * Tries that go straight through (typos): the first wait (2 s) comes after the 3rd miss in a row, before the 4th try
 * (review 2026-12-03, L3: the schedule now matches "3 free misses").
 */
export const SIGNIN_FREE_MISSES = 3;
/** From here the wait is at its 5-minute cap and the sign-in form points at "Forgot password?" (soft ceiling). */
export const SIGNIN_SUGGEST_RESET_MISSES = 9;
/**
 * NIST SP 800-63B-4 § 3.2.2: no more than 100 consecutive failures, then the password stops (here for a day, the
 * count's memory). The escapes stay open: a phone-code reset, or any fresh Firebase session of the account.
 */
export const SIGNIN_DISABLE_AFTER_MISSES = 100;
/** The count is forgotten this long after the last counted attempt (seconds). */
export const SIGNIN_MISS_MEMORY_SECONDS = 86_400;

/** Seconds the next attempt must wait after `misses` counted misses in a row. */
export function signInWaitSeconds(misses: number): number {
  let wait = 0;
  for (const [from, seconds] of SIGNIN_WAIT_STEPS) if (misses >= from) wait = seconds;
  return wait;
}
