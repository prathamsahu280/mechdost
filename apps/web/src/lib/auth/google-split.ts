/**
 * Where the Firebase SDK spent a sign-in stage, from the browser's Resource Timing entries (staff confirm speed,
 * 2026-12-03). `confirm` makes two Google calls (`accounts:signInWithPhoneNumber`, then `accounts:lookup`) and the
 * custom-token exchange two more (`accounts:signInWithCustomToken`, then `accounts:lookup`); `auth_timing` had only
 * their sums. Durations are readable cross-origin without Timing-Allow-Origin. Pure; numbers only.
 */
export interface GoogleSplit {
  /** `accounts:signInWithPhoneNumber`: Google checks the SMS code. */
  fbVerifyMs?: number;
  /** `accounts:lookup`: the SDK reloads the user after each sign-in (confirm and exchange together). */
  fbLookupMs?: number;
  /** `accounts:signInWithCustomToken`: the token exchange itself. */
  fbTokenMs?: number;
}

interface Entry {
  name: string;
  startTime: number;
  duration: number;
}

const PARTS: readonly [RegExp, keyof GoogleSplit][] = [
  [/identitytoolkit\.googleapis\.com\/v1\/accounts:signInWithPhoneNumber\b/, 'fbVerifyMs'],
  [/identitytoolkit\.googleapis\.com\/v1\/accounts:lookup\b/, 'fbLookupMs'],
  [/identitytoolkit\.googleapis\.com\/v1\/accounts:signInWithCustomToken\b/, 'fbTokenMs'],
];

/** Sums each Firebase sign-in call that started at or after `since` (a `performance.now()` time). */
export function googleSplit(entries: readonly Entry[], since: number): GoogleSplit {
  const out: GoogleSplit = {};
  for (const entry of entries) {
    if (entry.startTime < since) continue;
    const part = PARTS.find(([pattern]) => pattern.test(entry.name))?.[1];
    if (part) out[part] = (out[part] ?? 0) + entry.duration;
  }
  for (const key of Object.keys(out) as (keyof GoogleSplit)[]) out[key] = Math.round(out[key] ?? 0);
  return out;
}

const FIREBASE_CALL = 'identitytoolkit.googleapis.com/v1/accounts:';
/** Firebase calls seen by the observer (the Resource Timing buffer stops at 250 entries and client navigations never
 *  clear it, so on a long visit the sign-in's own calls could be missing from `getEntriesByType`). */
const seen: Entry[] = [];
let observer: PerformanceObserver | null = null;

function keep(list: readonly PerformanceEntry[]): void {
  for (const e of list)
    if (e.name.includes(FIREBASE_CALL)) {
      seen.push({ name: e.name, startTime: e.startTime, duration: e.duration });
      if (seen.length > 50) seen.shift();
    }
}

/** Start keeping this page's Firebase sign-in calls (called when the sign-in client loads). Idempotent; never throws. */
export function watchGoogleCalls(): void {
  if (observer || typeof PerformanceObserver === 'undefined') return;
  try {
    observer = new PerformanceObserver((list) => {
      keep(list.getEntries());
    });
    observer.observe({ type: 'resource', buffered: true });
  } catch {
    // No Resource Timing here: the split is simply absent.
  }
}

/** The split for this page since `since`; empty where Resource Timing is missing. */
export function googleSplitSince(since: number): GoogleSplit {
  // Entries recorded but not yet delivered to the callback (it runs later, as a task).
  if (observer) keep(observer.takeRecords());
  if (seen.length > 0) return googleSplit(seen, since);
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return {};
  return googleSplit(performance.getEntriesByType('resource'), since);
}
