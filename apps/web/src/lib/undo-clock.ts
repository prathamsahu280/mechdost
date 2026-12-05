/**
 * The Undo toast's clock with the time-left bar on (7C, founder pick 2026-12-04): a pause keeps the time left, the
 * next run takes only what is left, and a new message starts the full time again. Pure, so the bar and the timer can
 * be checked without a browser (`test/undo-clock.test.ts`).
 */
export interface UndoClock {
  /** The message the time belongs to. */
  message: string;
  /** Milliseconds left. */
  ms: number;
}

/** The clock for `message`: the same one while the message stays, a full one for a new message. */
export function clockFor(clock: UndoClock, message: string, fullMs: number): UndoClock {
  return clock.message === message ? clock : { message, ms: fullMs };
}

/** What is left after running from `startedAt` to `now` (never below zero). */
export function timeLeft(ms: number, startedAt: number, now: number): number {
  return Math.max(0, ms - Math.max(0, now - startedAt));
}
