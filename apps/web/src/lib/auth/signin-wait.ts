/**
 * Sign-in growing waits (Q-SEC-3, decision 2026-12-03): which `auth.*` message fits a wait, and how much of it is
 * left. Under a minute in seconds; under the 5-minute cap in minutes; from the cap the reset hint too (soft ceiling);
 * from an hour (the day-long stop after 100 misses) only "reset your password to sign in".
 */
export type WaitMessage =
  | { key: 'waitSeconds'; values: { seconds: number } }
  | { key: 'waitMinutes' | 'locked'; values: { minutes: number } }
  | { key: 'waitReset'; values: Record<string, never> };

/** The 5-minute cap (`SIGNIN_WAIT_STEPS`): from here the reset is suggested. */
const CAP_SECONDS = 300;

export function waitMessage(seconds: number): WaitMessage {
  const s = Math.max(1, Math.ceil(seconds));
  if (s >= 3600) return { key: 'waitReset', values: {} };
  if (s >= CAP_SECONDS) return { key: 'locked', values: { minutes: Math.ceil(s / 60) } };
  if (s >= 60) return { key: 'waitMinutes', values: { minutes: Math.ceil(s / 60) } };
  return { key: 'waitSeconds', values: { seconds: s } };
}

/** Whole seconds left until `until` (epoch ms), never below zero; no wait → 0. */
export function waitRemaining(until: number | null, now: number): number {
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}
