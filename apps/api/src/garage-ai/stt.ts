/**
 * Speech-to-text for the voice job card (founder 2026-11-29: "you can build it but we will turn it on later").
 * The service only sees `SpeechToText`; the vendor is chosen by config (`GARAGE_STT_PROVIDER`). Audio is passed in
 * memory, sent once and dropped: it is never stored or logged, and neither is the transcript (docs/specs/18).
 * Tests use a fake; no test ever calls a vendor.
 */
export interface SpeechToTextResult {
  transcript: string;
  /** BCP-47 tag the engine reports (hi-IN, en-IN), or null. */
  language: string | null;
  /** Audio seconds the vendor reports it processed, when it says (used to reconcile the metering). */
  durationSeconds?: number | null;
}

export interface SpeechToText {
  /** Vendor name for the event (never a key). */
  readonly name: 'sarvam' | 'openai';
  transcribe(input: { audio: Buffer; mime: string; seconds: number }): Promise<SpeechToTextResult>;
}

export class SpeechToTextError extends Error {
  constructor(
    readonly reason: 'provider_error' | 'bad_reply',
    readonly upstreamStatus?: number,
  ) {
    super(reason);
    this.name = 'SpeechToTextError';
  }
}

/** Prices per audio minute in micro-paise (1 paise = 1,000,000), at INR 90 per USD; reserved before the call. */
export const STT_MICRO_PAISE_PER_MINUTE = {
  sarvam: 49_000_000, // INR 0.49 per minute
  openai: 27_000_000, // gpt-4o-mini-transcribe about $0.003 per minute
} as const satisfies Record<SpeechToText['name'], number>;

const TIMEOUT_MS = 25_000;

async function post(url: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new SpeechToTextError('provider_error');
  }
  if (!res.ok) throw new SpeechToTextError('provider_error', res.status);
  try {
    return await res.json();
  } catch {
    throw new SpeechToTextError('bad_reply');
  }
}

function field(json: unknown, key: string): string | null {
  if (typeof json !== 'object' || json === null) return null;
  const v = (json as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function form(audio: Buffer, mime: string, extra: Record<string, string>): FormData {
  const body = new FormData();
  body.set('file', new Blob([new Uint8Array(audio)], { type: mime }), 'note');
  for (const [k, v] of Object.entries(extra)) body.set(k, v);
  return body;
}

/** Sarvam Saaras (Indian company; Hindi, English and mixed speech; REST suits clips under 30 s). */
export function createSarvamStt(opts: { apiKey: string; model: string }): SpeechToText {
  return {
    name: 'sarvam',
    async transcribe({ audio, mime }) {
      const json = await post('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: { 'api-subscription-key': opts.apiKey },
        body: form(audio, mime, { model: opts.model, language_code: 'unknown' }),
      });
      const transcript = field(json, 'transcript');
      if (transcript === null) throw new SpeechToTextError('bad_reply');
      return { transcript, language: field(json, 'language_code') };
    },
  };
}

/** OpenAI transcription (US-processed): the config-selected alternative. */
export function createOpenAiStt(opts: { apiKey: string; model: string }): SpeechToText {
  return {
    name: 'openai',
    async transcribe({ audio, mime }) {
      const json = await post('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { authorization: `Bearer ${opts.apiKey}` },
        body: form(audio, mime, { model: opts.model, response_format: 'json' }),
      });
      const transcript = field(json, 'text');
      if (transcript === null) throw new SpeechToTextError('bad_reply');
      return { transcript, language: null };
    },
  };
}
