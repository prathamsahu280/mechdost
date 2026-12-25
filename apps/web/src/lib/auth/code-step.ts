/**
 * The step a phone code is asked on: sign-up, reset, staff, the partner status page. A send belongs to it. Once the person
 * is off it (Back, "Change number", another page), it is given up: the screen is free at once and it is not tried again (review
 * 2026-12-25). A send that is under way in Firebase's SDK by then can still go out; see `underWay` in `firebase-client.ts`. Light on purpose: the screens import it without loading the Firebase client.
 */
let step = new AbortController();

/** The person is off the step; harmless when nothing is being sent. */
export function leaveCodeStep(): void {
  step.abort();
  step = new AbortController();
}

/** Aborted once the person has left the step that is open now. */
export const codeStep = (): AbortSignal => step.signal;
