import { WA_QUESTION_MAX } from '@mechdost/shared/whatsapp-autoreply';
import { reserveSpeech } from '../garage-ai/speech-budget';
import { SpeechToTextError, STT_BRANDS, keytermsFrom, type SpeechToText } from '../garage-ai/stt';
import { measureVoice } from '../garage-ai/voice-audio';
import { log } from '../logger';
import { PhotoDownloadError, type WhatsAppVoiceDownloader } from '../notify/whatsapp-media';
import type { RateLimiter } from '../rate-limit/limiter';
import { tidyTranscript } from '../ustaad/dictation';

/**
 * Hears one WhatsApp voice note (founder 2026-12-26; spec 18 "Voice notes"): download → measure → reserve the caps →
 * transcribe once → tidy. The audio stays in memory and is dropped; neither it nor the words, the number or the media id
 * is ever logged. Codes only come out beside the words.
 */
export interface VoiceNoteDeps {
  download: WhatsAppVoiceDownloader;
  stt: SpeechToText;
}

export type VoiceNoteOutcome =
  | 'heard'
  | 'nothing_heard'
  | 'too_long'
  | 'unreadable'
  | 'download_failed'
  | 'vendor_failed'
  | 'number_limit'
  | 'site_limit'
  | 'unavailable';

export interface HeardVoiceNote {
  /** The words; null when the note could not be turned into any. */
  words: string | null;
  outcome: VoiceNoteOutcome;
  /** Measured length in whole seconds; null when the file was never measured. */
  seconds: number | null;
  ms: number;
}

const DAY_SECONDS = 86_400;
export const WA_VOICE_NUMBER_RULE = {
  name: 'whatsapp_voice_number_day',
  windowSeconds: DAY_SECONDS,
} as const;
export const WA_VOICE_SITE_RULE = {
  name: 'whatsapp_voice_site_seconds_day',
  windowSeconds: DAY_SECONDS,
} as const;

export async function hearVoiceNote(
  deps: { voice: VoiceNoteDeps; limiter: RateLimiter },
  input: { mediaId: string; numberKey: string; perNumberDay: number; dailyMinutes: number },
): Promise<HeardVoiceNote> {
  const started = performance.now();
  let seconds: number | null = null;
  const result = (outcome: VoiceNoteOutcome, words: string | null = null): HeardVoiceNote => ({
    words,
    outcome,
    seconds,
    ms: Math.round(performance.now() - started),
  });

  let audio: Buffer;
  try {
    audio = await deps.voice.download(input.mediaId);
  } catch (err) {
    if (!(err instanceof PhotoDownloadError)) throw err;
    log('warn', 'whatsapp_voice_download_failed', { reason: err.reason });
    // Over the size limit = longer than a note that can be heard.
    return result(err.reason === 'too_large' ? 'too_long' : 'download_failed');
  }
  const measured = await measureVoice(audio);
  if (!measured.ok) {
    log('warn', 'whatsapp_voice_unreadable', { problem: measured.problem });
    return result(measured.problem === 'too_long' ? 'too_long' : 'unreadable');
  }
  seconds = measured.value.seconds;

  const budget = await reserveSpeech(deps.limiter, {
    one: { ...WA_VOICE_NUMBER_RULE, limit: input.perNumberDay },
    oneKey: input.numberKey,
    site: { ...WA_VOICE_SITE_RULE, limit: input.dailyMinutes * 60 },
    seconds,
  });
  if (!budget.ok)
    return result(
      budget.reason === 'one' ? 'number_limit' : budget.reason === 'site' ? 'site_limit' : 'unavailable',
    );

  const { stt } = deps.voice;
  try {
    // One call, no retry: a lost answer may already be billed.
    const r = await stt.transcribe({
      audio,
      mime: measured.value.mime,
      seconds,
      keyterms: keytermsFrom(STT_BRANDS),
    });
    if (typeof r.durationSeconds === 'number' && r.durationSeconds < seconds)
      await budget.giveBack(false, seconds - r.durationSeconds);
    const words = tidyTranscript(r.transcript).slice(0, WA_QUESTION_MAX).trim();
    return /[\p{L}\p{N}]/u.test(words) ? result('heard', words) : result('nothing_heard');
  } catch (err) {
    if (!(err instanceof SpeechToTextError)) throw err;
    // Refunded only when the vendor never did the work; a 5xx or a timeout may have run.
    if (err.billing === 'none') await budget.giveBack(true, seconds);
    log('warn', 'whatsapp_voice_failed', {
      provider: stt.name,
      reason: err.reason,
      upstreamStatus: err.upstreamStatus,
      billing: err.billing,
    });
    return result('vendor_failed');
  }
}
