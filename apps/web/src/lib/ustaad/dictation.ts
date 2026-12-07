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
