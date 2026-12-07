'use client';

import { Mic, Square } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { UstaadVoiceScreen } from '@mechdost/shared/ustaad/analytics';
import { track } from '@/lib/analytics';
import { appendDictated, dictationSupported, speechLangFor, wordCount } from '@/lib/ustaad/dictation';
import type { DictationEnd, DictationSession, startDictation } from '@/lib/ustaad/dictation-engine';
import { useVoicePrefs } from '@/lib/ustaad/voice-prefs';

/** One utterance at most this long; the member presses Speak again for more. */
const MAX_SECONDS = 60;
const PRIVACY_SEEN = 'mechdost.ustaad.dictation_note';

interface Engine {
  startDictation: typeof startDictation;
}
let engine: Promise<Engine> | null = null;
/** The engine loads on demand (spec 23 § 17): prefetched on pointer-down or focus, so a tap starts at once. */
function loadEngine(): Promise<Engine> {
  engine ??= import('@/lib/ustaad/dictation-engine');
  return engine;
}

type Msg = 'added' | 'noSpeech' | 'denied' | 'useKeyboard' | 'useVoiceNote' | 'failed';

const BASE =
  'press inline-flex shrink-0 touch-manipulation select-none items-center justify-center gap-2 font-extrabold focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus';
const IDLE = 'bg-accent-button text-white shadow-float hover:bg-accent-button-hover';
// Tinted while listening, as the voice recorder (white on the dark theme's light error colour failed contrast).
const LIVE = 'bg-error-bg text-error ring-2 ring-error/40';

/**
 * Speak to type (founder 2026-12-08, spec 23 § 10c): the big mic beside a network text field. Tap, speak, and the words
 * land in the field, where the member can fix them by typing; tap again (or Escape) to stop early. Hindi on `/hi`,
 * Indian English otherwise. Hidden when the admin switches voice first or Speak to type off. Where the browser has no
 * speech recogniser the tap opens the screen's voice-note recorder (`onVoiceNote`) or puts the cursor in the field and
 * points at the phone keyboard's own mic. One status line, always mounted, announces start, result and problems; the
 * words being heard are shown, not read out word by word.
 */
export function DictateButton({
  value,
  onChange,
  fieldRef,
  fieldId,
  fieldLabel,
  screen,
  maxLength,
  variant = 'pill',
  onVoiceNote,
  hideWhenUnsupported = false,
}: {
  value: string;
  onChange: (next: string) => void;
  fieldRef: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  fieldId: string;
  /** The field's visible label, so two Speak buttons on one screen have distinct names. */
  fieldLabel: string;
  screen: UstaadVoiceScreen;
  maxLength?: number;
  /** `pill` = 56 px button with the word (forms); `round` = 56 px circle beside a one-line box (search). */
  variant?: 'pill' | 'round';
  /** Screens that take voice notes: where speech-to-text is missing, record a note instead. */
  onVoiceNote?: () => void;
  /**
   * The screen already shows the big voice-note recorder (ask, answer): where the browser cannot turn speech into
   * text, show no Speak button at all rather than a second way to the same recorder.
   */
  hideWhenUnsupported?: boolean;
}) {
  const t = useTranslations('ustaad.voice');
  const locale = useLocale();
  const prefs = useVoicePrefs();
  const [live, setLive] = useState(false);
  const [interim, setInterim] = useState('');
  const [msg, setMsg] = useState<{ kind: Msg; n?: number } | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const session = useRef<DictationSession | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const words = useRef(0);
  const startedAt = useRef(0);
  const btn = useRef<HTMLButtonElement>(null);
  const statusId = `${fieldId}-dictate-status`;
  // null until known: with `hideWhenUnsupported` the button keeps its space but is invisible (not focusable, not in
  // the accessibility tree) until then, so nothing moves on supporting browsers and no button vanishes under focus.
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => {
    setSupported(dictationSupported(window));
  }, []);
  // a11y review 2026-12-08: Escape stops listening also while the member is correcting the text in the field (the
  // field keeps its own Escape, e.g. closing the search list).
  useEffect(() => {
    const field: HTMLElement | null = fieldRef.current;
    if (!live || !field) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') session.current?.stop();
    };
    field.addEventListener('keydown', onKey);
    return () => {
      field.removeEventListener('keydown', onKey);
    };
  }, [live, fieldRef]);

  useEffect(
    () => () => {
      session.current?.cancel();
      session.current = null;
    },
    [],
  );

  if (!prefs.dictation || (hideWhenUnsupported && supported === false)) return null;
  const pending = hideWhenUnsupported && supported === null;

  function fallback(reason: 'unsupported' | 'denied' | 'error') {
    if (onVoiceNote && reason === 'unsupported') {
      track('ustaad_voice_fallback', { screen, to: 'voice_note', reason });
      setMsg({ kind: 'useVoiceNote' });
      onVoiceNote();
      return;
    }
    track('ustaad_voice_fallback', { screen, to: 'keyboard', reason });
    if (reason !== 'unsupported') {
      // Focus stays on the button, whose description is this message, so it is heard (a11y review 2026-12-08).
      setMsg({ kind: reason === 'denied' ? 'denied' : 'failed' });
      return;
    }
    // No recogniser: the cursor goes to the field (the phone keyboard and its own mic open), then the hint is set,
    // so the field's focus announcement does not swallow it.
    fieldRef.current?.focus();
    window.setTimeout(() => {
      setMsg({ kind: 'useKeyboard' });
    }, 150);
  }

  async function start() {
    setMsg(null);
    if (!dictationSupported(window)) {
      fallback('unsupported');
      return;
    }
    const { startDictation } = await loadEngine();
    words.current = 0;
    let problem: 'denied' | 'no_speech' | 'unsupported' | 'error' | null = null;
    const s = startDictation(speechLangFor(locale), MAX_SECONDS, {
      onInterim: setInterim,
      onFinal: (text) => {
        words.current += wordCount(text);
        const next = appendDictated(latest.current, text, maxLength);
        latest.current = next;
        onChange(next);
      },
      onProblem: (p) => {
        if (p !== 'aborted') problem = p;
      },
      onEnd: (why: DictationEnd) => {
        session.current = null;
        setLive(false);
        track('ustaad_voice_stopped', {
          screen,
          mode: 'dictation',
          reason: why,
          seconds: Math.min(600, Math.round((Date.now() - startedAt.current) / 1000)),
        });
        if (words.current > 0) {
          track('ustaad_voice_used', { screen, mode: 'dictation', words: words.current });
          if (variant === 'round') {
            // Search: back to the box, whose suggestion count is the one announcement (no competing regions).
            setMsg(null);
            fieldRef.current?.focus();
            return;
          }
          setMsg({ kind: 'added', n: words.current });
          return;
        }
        if (problem === 'denied' || problem === 'unsupported' || problem === 'error') {
          fallback(problem);
          return;
        }
        if (problem === 'no_speech' || why === 'silence') {
          track('ustaad_voice_fallback', { screen, to: 'keyboard', reason: 'no_speech' });
          setMsg({ kind: 'noSpeech' });
          return;
        }
        setMsg(null);
      },
    });
    if (!s) {
      fallback('unsupported');
      return;
    }
    session.current = s;
    startedAt.current = Date.now();
    setLive(true);
    // "Listening" is shown, never read aloud: a screen reader through the speaker would be heard by the open mic.
    setMsg(null);
    track('ustaad_voice_started', { screen, mode: 'dictation' });
    try {
      if (localStorage.getItem(PRIVACY_SEEN) === null) {
        setPrivacy(true);
        localStorage.setItem(PRIVACY_SEEN, '1');
      }
    } catch {
      // Private mode: the note is simply shown again next time.
    }
  }

  function press() {
    if (session.current) {
      session.current.stop();
      return;
    }
    void start();
  }

  const word = live ? t('stop') : t('speak');
  const status = msg ? (msg.kind === 'added' ? t('added', { n: msg.n ?? 0 }) : t(msg.kind)) : '';
  const privacyId = `${statusId}-privacy`;
  // Round (search): the lines sit under the whole row, after the Search button, so the row never reflows.
  const below = variant === 'round' ? 'order-last basis-full' : '';

  return (
    <div className={variant === 'round' ? 'contents' : 'grid gap-1.5'}>
      <button
        ref={btn}
        type="button"
        aria-controls={fieldId}
        aria-describedby={privacy ? `${statusId} ${privacyId}` : statusId}
        data-track={live ? 'ustaad_voice_stop' : 'ustaad_voice_dictate'}
        data-slot="dictate-button"
        data-voice-mic={variant}
        onPointerDown={() => void loadEngine()}
        onFocus={() => void loadEngine()}
        onClick={press}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && session.current) {
            e.preventDefault();
            session.current.stop();
          }
        }}
        className={`${BASE} ${live ? LIVE : IDLE} ${pending ? 'invisible' : ''} ${
          variant === 'round'
            ? 'size-14 rounded-full'
            : 'min-h-14 w-full rounded-button px-5 text-base min-[480px]:w-fit'
        }`}
      >
        {live ? (
          <Square aria-hidden="true" className="size-5" />
        ) : (
          <Mic aria-hidden="true" className={variant === 'round' ? 'size-7' : 'size-6'} />
        )}
        {/* Name from content: the visible word first (WCAG 2.5.3), then which field (screen readers only). Not an
            aria-label, so the button never counts as a label of the field itself. */}
        {variant === 'round' ? <span className="sr-only">{word}</span> : <span>{word}</span>}
        <span className="sr-only">, {fieldLabel}</span>
      </button>
      {/* One live region, always mounted; the words being heard are visual only (not read out word by word). */}
      <p
        id={statusId}
        role="status"
        className={`text-sm leading-relaxed empty:sr-only ${
          msg && msg.kind !== 'added' ? 'font-bold text-error' : 'text-muted'
        } ${below}`}
      >
        {status}
      </p>
      {live ? (
        <p aria-hidden="true" data-user-content className={`text-sm break-words text-ink ${below}`}>
          {interim ? t('heard', { text: interim }) : t('listening')}
        </p>
      ) : null}
      {privacy ? (
        <p id={privacyId} className={`text-sm leading-relaxed text-muted ${below}`}>
          {t('privacy')}
        </p>
      ) : null}
    </div>
  );
}
