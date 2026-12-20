import { VOICE_MAX_SECONDS } from '@mechdost/shared/garage-ai-tools';
import { ApiError } from '../errors';
import { SpeechToTextError, STT_BRANDS, keytermsFrom, type SpeechToText } from '../garage-ai/stt';
import { measureVoice } from '../garage-ai/voice-audio';
import { log } from '../logger';
import { RateLimitUnavailable, type RateLimiter, type RateRule } from '../rate-limit/limiter';

/**
 * Speak to type on the Mechanic Network through Sarvam AI (founder 2026-12-20; spec 23 § 10c). One clip of up to 30 s
 * in, text out. The audio and the words are never stored or logged. Spend is bounded three ways, each an atomic counter
 * in the shared rate limiter (no read-then-write): a per-member clip count a day, a site-wide audio-minutes budget a
 * day (metered in seconds, reserved BEFORE the vendor is called), and a short burst limit in the route. The vendor is
 * the voice job card's adapter (`garage-ai/stt.ts`); nothing here knows a vendor key.
 */
const DAY_SECONDS = 86_400;
export const DICTATION_MEMBER_RULE = {
  name: 'ustaad_dictation_member_day',
  windowSeconds: DAY_SECONDS,
} as const;
export const DICTATION_SITE_RULE = {
  name: 'ustaad_dictation_site_seconds_day',
  windowSeconds: DAY_SECONDS,
} as const;
export const DICTATION_BURST_RULE: RateRule = { name: 'ustaad_dictation_burst', limit: 8, windowSeconds: 60 };
/** The most words kept from one clip: far above 30 s of speech, so only a broken answer is ever cut. */
export const DICTATION_MAX_CHARS = 1000;

export interface DictationSettings {
  'ustaad.media.dictation'?: unknown;
  'ustaad.media.dictation_per_member_day'?: unknown;
  'ustaad.media.dictation_daily_minutes'?: unknown;
}

const positive = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** Whether Speak to type goes to Sarvam: the admin switch, a Sarvam key on the server, and both caps above 0. */
export function dictationCloudOn(stt: SpeechToText | null | undefined, s: DictationSettings): boolean {
  return (
    s['ustaad.media.dictation'] === true &&
    stt?.name === 'sarvam' &&
    positive(s['ustaad.media.dictation_per_member_day']) > 0 &&
    positive(s['ustaad.media.dictation_daily_minutes']) > 0
  );
}

/** What the engine heard, tidied for a text box: control characters out, one space between words, bounded. */
export function tidyTranscript(raw: string): string {
  return raw
    .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, DICTATION_MAX_CHARS);
}

export interface DictationOutcome {
  text: string;
  remainingToday: number;
  seconds: number;
  ms: number;
  status: 'ok' | 'nothing_heard';
}

export async function runDictation(input: {
  stt: SpeechToText | null | undefined;
  limiter: RateLimiter;
  settings: DictationSettings;
  memberId: string;
  audio: Buffer;
  declaredSeconds?: number;
}): Promise<DictationOutcome> {
  const { stt, limiter, settings, memberId, audio } = input;
  // Off, no Sarvam key, or a cap at 0: the same answer as a route that does not exist.
  if (!stt || !dictationCloudOn(stt, settings)) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const perMember = positive(settings['ustaad.media.dictation_per_member_day']);
  const siteSeconds = Math.floor(positive(settings['ustaad.media.dictation_daily_minutes']) * 60);

  // The length comes from the audio itself; the client's number can only raise what is reserved, never lower it.
  const measured = await measureVoice(audio);
  if (!measured.ok) {
    throw measured.problem === 'too_long'
      ? new ApiError(422, 'VOICE_TOO_LONG', `Speak for at most ${String(VOICE_MAX_SECONDS)} seconds`)
      : measured.problem === 'type'
        ? new ApiError(422, 'UPLOAD_TYPE', 'Send the audio as webm, ogg or mp4')
        : new ApiError(422, 'VOICE_UNREADABLE', 'We could not read the length of this recording');
  }
  const billed = Math.max(measured.value.seconds, input.declaredSeconds ?? 0);
  if (billed > VOICE_MAX_SECONDS)
    throw new ApiError(422, 'VOICE_TOO_LONG', `Speak for at most ${String(VOICE_MAX_SECONDS)} seconds`);

  const memberRule: RateRule = { ...DICTATION_MEMBER_RULE, limit: perMember, failClosed: true };
  const siteRule: RateRule = { ...DICTATION_SITE_RULE, limit: siteSeconds, failClosed: true };
  const giveBack = async (member: boolean, site: number) => {
    // Best effort: a store that cannot credit just keeps the reservation (never a double charge to anyone).
    if (member) await limiter.credit?.(memberRule, memberId, 1).catch(() => undefined);
    if (site > 0) await limiter.credit?.(siteRule, 'site', site).catch(() => undefined);
  };

  let mine: Awaited<ReturnType<RateLimiter['hit']>>;
  try {
    mine = await limiter.hit(memberRule, memberId, 1);
  } catch (err) {
    if (err instanceof RateLimitUnavailable)
      throw new ApiError(503, 'DICTATION_UNAVAILABLE', 'Speak to type is not available right now');
    throw err;
  }
  if (!mine.allowed) {
    await giveBack(true, 0);
    throw new ApiError(
      429,
      'DICTATION_DAILY_LIMIT',
      "You have used all of today's Speak to type. Type instead, or try tomorrow.",
      {
        retryAfterSeconds: Math.max(1, Math.ceil((mine.resetAt - Date.now()) / 1000)),
      },
    );
  }
  try {
    const site = await limiter.hit(siteRule, 'site', billed);
    if (!site.allowed) {
      await giveBack(true, billed);
      throw new ApiError(
        429,
        'DICTATION_BUDGET',
        'Speak to type is full for today. Type instead, or try tomorrow.',
      );
    }
  } catch (err) {
    if (err instanceof RateLimitUnavailable) {
      await giveBack(true, 0);
      throw new ApiError(503, 'DICTATION_UNAVAILABLE', 'Speak to type is not available right now');
    }
    throw err;
  }

  const started = performance.now();
  let heard: string;
  let vendorSeconds: number | null;
  try {
    // The usual brands and grades bias the engine; no database read for this (cheap clip, one call, no retry).
    const result = await stt.transcribe({
      audio,
      mime: measured.value.mime,
      seconds: billed,
      keyterms: keytermsFrom(STT_BRANDS),
    });
    heard = result.transcript;
    vendorSeconds = typeof result.durationSeconds === 'number' ? result.durationSeconds : null;
  } catch (err) {
    if (err instanceof SpeechToTextError) {
      // Refunded only when the vendor never did the work; a 5xx or a timeout may have run, so the reservation stays.
      if (err.billing === 'none') await giveBack(true, billed);
      log('warn', 'ustaad_dictation_failed', {
        provider: stt.name,
        reason: err.reason,
        upstreamStatus: err.upstreamStatus,
        billing: err.billing,
      });
      throw new ApiError(
        502,
        'DICTATION_UNAVAILABLE',
        'Could not turn your speech into text. Try again or type.',
      );
    }
    throw err;
  }
  // The vendor's own length, when it is shorter than the reservation, is what was spent: give the rest back.
  if (vendorSeconds !== null && vendorSeconds < billed) await giveBack(false, billed - vendorSeconds);
  const text = tidyTranscript(heard);
  return {
    text,
    remainingToday: Math.min(200, mine.remaining),
    seconds: vendorSeconds !== null ? Math.min(vendorSeconds, billed) : billed,
    ms: Math.round(performance.now() - started),
    status: text.length === 0 ? 'nothing_heard' : 'ok',
  };
}
