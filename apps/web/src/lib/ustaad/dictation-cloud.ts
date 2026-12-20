import {
  CLOUD_MAX_SECONDS,
  cloudClipWorthSending,
  cloudProblemFor,
  cloudSecondsLeft,
  type CloudProblem,
} from './dictation';
import { pickRecorderMime } from './media-core';
import type { DictationSession } from './dictation-engine';

/**
 * Speak to type through Sarvam AI: the recorder and the upload (founder 2026-12-20, spec 23 § 10c). Loaded on demand by
 * `DictateButton` (dynamic import on the first press), so no page bundle carries it. The clip lives in memory only; it
 * is sent once to `POST /v1/ustaad/dictation` (never stored by MechDost) and dropped. Never retried.
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

export interface CloudHandlers {
  /** Whole seconds left of the 30, about every 250 ms while recording. */
  onTick: (secondsLeft: number) => void;
  /** The recording stopped and the clip is on its way (or was dropped). */
  onSending: () => void;
  onText: (text: string, remainingToday: number) => void;
  onProblem: (p: CloudProblem) => void;
  /** Always called once, last. `max` = the 30 s ran out. */
  onEnd: (why: 'user' | 'max' | 'error') => void;
}

/** Whether this browser can record a clip the API accepts. */
export function cloudRecordingSupported(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    'mediaDevices' in navigator &&
    pickRecorderMime((m) => MediaRecorder.isTypeSupported(m)) !== null
  );
}

async function send(
  locale: string,
  blob: Blob,
  seconds: number,
): Promise<{ ok: true; text: string; remaining: number } | { ok: false; problem: CloudProblem }> {
  const { currentIdToken } = await import('../auth/firebase-client');
  const token = await currentIdToken(locale).catch(() => null);
  if (!token || !API) return { ok: false, problem: 'failed' };
  const form = new FormData();
  form.append('file', blob, 'clip');
  form.append('seconds', String(Math.min(CLOUD_MAX_SECONDS, Math.max(1, seconds))));
  try {
    const res = await fetch(`${API}/v1/ustaad/dictation`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await res.json().catch(() => null)) as {
      text?: unknown;
      remainingToday?: unknown;
      error?: { code?: unknown };
    } | null;
    if (!res.ok)
      return {
        ok: false,
        problem: cloudProblemFor(res.status, typeof body?.error?.code === 'string' ? body.error.code : ''),
      };
    if (typeof body?.text !== 'string') return { ok: false, problem: 'failed' };
    return {
      ok: true,
      text: body.text,
      remaining: typeof body.remainingToday === 'number' ? body.remainingToday : 99,
    };
  } catch {
    return { ok: false, problem: 'failed' };
  }
}

/** Start recording one clip. Resolves to null when the microphone cannot be used (`h.onProblem` says why). */
export async function startCloudDictation(
  locale: string,
  h: CloudHandlers,
): Promise<DictationSession | null> {
  const choice =
    typeof MediaRecorder === 'undefined' ? null : pickRecorderMime((m) => MediaRecorder.isTypeSupported(m));
  if (!choice || !('mediaDevices' in navigator)) {
    h.onProblem('unsupported');
    return null;
  }
  let stream: MediaStream;
  try {
    // Mono with noise suppression: a smaller clip that the engine hears better.
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true },
    });
  } catch {
    h.onProblem('denied');
    return null;
  }
  const recorder = new MediaRecorder(stream, { mimeType: choice.recordAs, audioBitsPerSecond: 24_000 });
  const chunks: Blob[] = [];
  const startedAt = Date.now();
  let cancelled = false;
  let why: 'user' | 'max' | 'error' = 'user';
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const tick = window.setInterval(() => {
    const ms = Date.now() - startedAt;
    h.onTick(cloudSecondsLeft(ms));
    if (ms >= CLOUD_MAX_SECONDS * 1000) {
      why = 'max';
      stop();
    }
  }, 250);
  function stop() {
    if (recorder.state === 'recording') recorder.stop();
  }
  recorder.onstop = () => {
    window.clearInterval(tick);
    stream.getTracks().forEach((tr) => {
      tr.stop();
    });
    const ms = Math.min(CLOUD_MAX_SECONDS * 1000, Date.now() - startedAt);
    if (cancelled) {
      h.onEnd(why);
      return;
    }
    if (!cloudClipWorthSending(ms, chunks.length)) {
      // Too short (a stray tap): nothing is sent, nothing is spent.
      h.onProblem('too_short');
      h.onEnd(why);
      return;
    }
    h.onSending();
    void send(locale, new Blob(chunks, { type: choice.declare }), Math.ceil(ms / 1000)).then((r) => {
      if (r.ok) {
        if (r.text.trim() === '') h.onProblem('no_speech');
        else h.onText(r.text, r.remaining);
      } else h.onProblem(r.problem);
      h.onEnd(r.ok ? why : 'error');
    });
  };
  recorder.start();
  return {
    stop,
    cancel: () => {
      cancelled = true;
      stop();
    },
  };
}
