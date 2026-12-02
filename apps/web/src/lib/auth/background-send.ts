/**
 * Staff two-step speed (founder 2026-12-02, pass 2): the code step opens as soon as the API says "staff_code", and the
 * SMS send (Firebase + reCAPTCHA, measured 8-10 s) runs behind it, instead of the password button spinning until the
 * SMS has gone. Pure (no React, no Firebase) so the ordering rules are unit tested (learning L306: no jsdom here).
 *
 * Rules:
 * - Only the newest send counts: "Back" or a resend makes an older one's late answer a no-op (`null`).
 * - The code check waits for the newest send (Firebase needs that send's confirmation before a code can be checked).
 * - Nothing is sent before `start` is called, and `start` is called only after the API verified the password.
 */
export interface SendSlot<T> {
  /** Runs `send` as the newest send; resolves with its answer, or `null` when a newer start or `cancel` replaced it. */
  start(send: () => Promise<T>): Promise<T | null>;
  /** The newest send's answer (waits while it runs); `null` when none is current. */
  latest(): Promise<T | null>;
  /** True while the newest send has not answered. */
  sending(): boolean;
  /** Forget the current send (the person left the step): its answer will be ignored. */
  cancel(): void;
}

export function createSendSlot<T>(): SendSlot<T> {
  let generation = 0;
  let current: Promise<T> | null = null;
  let running = false;
  return {
    start(send) {
      generation += 1;
      const mine = generation;
      running = true;
      const run = send();
      current = run;
      return run.then(
        (answer) => {
          if (mine !== generation) return null;
          running = false;
          return answer;
        },
        (err: unknown) => {
          if (mine === generation) running = false;
          throw err;
        },
      );
    },
    latest() {
      return current ?? Promise.resolve(null);
    },
    sending() {
      return running;
    },
    cancel() {
      generation += 1;
      current = null;
      running = false;
    },
  };
}
