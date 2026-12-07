import { dictationErrorKind, type DictationProblem } from './dictation';

/**
 * The browser speech engine for Speak to type (spec 23 § 10c). Loaded on demand by `DictateButton` (dynamic import on
 * the first press, prefetched on pointer-down or focus), so no page bundle carries it. Nothing is recorded or uploaded
 * by MechDost: the browser hands the sound to its own speech service and gives back text.
 */

/** The parts of the Web Speech API used here (the DOM lib has no types for the prefixed constructor). */
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative | undefined;
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult | undefined };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => Recognition;

export type DictationEnd = 'user' | 'silence' | 'max' | 'error';

export interface DictationHandlers {
  /** Words not settled yet (shown, not put in the field). */
  onInterim: (text: string) => void;
  /** Settled words, to put in the field. */
  onFinal: (text: string) => void;
  onProblem: (p: DictationProblem) => void;
  /** Always called once, last. */
  onEnd: (why: DictationEnd) => void;
}

export interface DictationSession {
  stop: () => void;
  cancel: () => void;
}

function ctor(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Start listening. Returns null when the browser has no recogniser. `maxSeconds` ends a session that never stops by
 * itself. iPhone Safari ends a continuous session early and unreliably, so the session is one utterance there and
 * everywhere else; the member presses Speak again for more.
 */
export function startDictation(
  lang: string,
  maxSeconds: number,
  h: DictationHandlers,
): DictationSession | null {
  const Rec = ctor();
  if (!Rec) return null;
  const rec = new Rec();
  rec.lang = lang;
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let why: DictationEnd = 'silence';
  let ended = false;
  const timer = window.setTimeout(() => {
    why = 'max';
    rec.stop();
  }, maxSeconds * 1000);
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i += 1) {
      const r = e.results[i];
      const text = r?.[0]?.transcript ?? '';
      if (r?.isFinal) h.onFinal(text);
      else interim += text;
    }
    h.onInterim(interim);
  };
  rec.onerror = (e) => {
    const p = dictationErrorKind(e.error);
    if (p === 'aborted') return;
    if (p !== 'no_speech') why = 'error';
    h.onProblem(p);
  };
  rec.onend = () => {
    window.clearTimeout(timer);
    if (ended) return;
    ended = true;
    h.onInterim('');
    h.onEnd(why);
  };
  try {
    rec.start();
  } catch {
    window.clearTimeout(timer);
    return null;
  }
  return {
    stop: () => {
      why = 'user';
      rec.stop();
    },
    cancel: () => {
      why = 'user';
      rec.abort();
    },
  };
}
