/**
 * Speak to type on the Mechanic Network (founder 2026-12-08: "Many mechanics prefer speaking to typing"; spec 23
 * § 10c). Pure helpers, safe in any bundle; the browser engine lives in `dictation-engine.ts` and is imported only when
 * the member presses Speak.
 *
 * Browser support (checked 2026-12-08): Chrome and Edge on Android and desktop (`webkitSpeechRecognition`, audio sent to
 * the browser maker's speech service), Safari on iPhone and Mac from 14.5 (`webkitSpeechRecognition`, Apple's service;
 * needs Siri / Dictation allowed in the phone settings), Samsung Internet on recent versions. Firefox has none. Where it
 * is missing the Speak button falls back to the voice-note recorder (screens that take voice notes) or to the phone
 * keyboard's own mic.
 */

/** BCP 47 tag for the recogniser: Hindi on `/hi`, Indian English otherwise. */
export function speechLangFor(locale: string): 'hi-IN' | 'en-IN' {
  return locale === 'hi' ? 'hi-IN' : 'en-IN';
}

/** Put what was said after the text already in the box: one space between, trimmed, never past `max` characters. */
export function appendDictated(current: string, said: string, max = Number.POSITIVE_INFINITY): string {
  const words = said.trim().replace(/\s+/g, ' ');
  if (words === '') return current;
  const base = current.replace(/[ \t]+$/, '');
  const joined = base === '' || base.endsWith('\n') ? `${base}${words}` : `${base} ${words}`;
  return joined.length > max ? joined.slice(0, Math.max(base.length, max)) : joined;
}

/** Words in a string (analytics counts only, never the text). */
export function wordCount(text: string): number {
  const t = text.trim();
  return t === '' ? 0 : t.split(/\s+/).length;
}

export type DictationProblem = 'denied' | 'no_speech' | 'aborted' | 'unsupported' | 'error';

/** The recogniser's `error` code to our short set. */
export function dictationErrorKind(code: string): DictationProblem {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
    case 'audio-capture':
      return 'denied';
    case 'no-speech':
      return 'no_speech';
    case 'aborted':
      return 'aborted';
    case 'language-not-supported':
      return 'unsupported';
    default:
      return 'error';
  }
}

/** Whether this browser has a speech recogniser (pass `window`). */
export function dictationSupported(w: object): boolean {
  return 'SpeechRecognition' in w || 'webkitSpeechRecognition' in w;
}

/**
 * Speak to type through Sarvam AI (founder 2026-12-20). The phone records one short clip, the API turns it into text.
 * Spend is kept small on purpose: a clip is at most 30 s (the recorder stops itself and shows the seconds left), a clip
 * under 0.7 s is never sent, and one clip is one request (never retried: a retry could be billed twice).
 */
export const CLOUD_MAX_SECONDS = 30;
export const CLOUD_MIN_CLIP_MS = 700;
/** Show "N left today" only when it is few. */
export const CLOUD_LOW_LEFT = 3;

/** Whole seconds left of the 30, never below 0 (the visible countdown). */
export function cloudSecondsLeft(elapsedMs: number): number {
  return Math.max(0, CLOUD_MAX_SECONDS - Math.floor(elapsedMs / 1000));
}

/** Whether a finished clip is worth sending: long enough, and it holds sound chunks at all. */
export function cloudClipWorthSending(durationMs: number, chunks: number): boolean {
  return chunks > 0 && durationMs >= CLOUD_MIN_CLIP_MS;
}

export type CloudProblem =
  'denied' | 'unsupported' | 'too_short' | 'no_speech' | 'limit' | 'budget' | 'off' | 'failed';

/** The API's refusal to the short set the button shows (404 = the server path is off: use the browser's speech). */
export function cloudProblemFor(status: number, code: string): CloudProblem {
  if (status === 404) return 'off';
  if (code === 'DICTATION_DAILY_LIMIT') return 'limit';
  if (code === 'DICTATION_BUDGET') return 'budget';
  return 'failed';
}

/** The "N left today" line, only when few are left. */
export function cloudShowLeft(remaining: number): boolean {
  return remaining <= CLOUD_LOW_LEFT;
}
