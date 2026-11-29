import { VOICE_MAX_SECONDS } from '@mechdost/shared/garage-ai-tools';
import { mp4Check, oggFacts, webmCheck, type ContainerFacts } from '../ustaad/media/duration';

/**
 * What the SERVER knows about a voice note (security review 2026-11-29: the client's `seconds` was trusted for the
 * speech vendor's metering). Type and duration come from the container's own structure (the same fail-closed readers
 * the Ustaad uploads use); the client's number is only ever a claim that can raise the reservation, never lower it.
 * Anything the readers cannot size is refused, and so is anything whose bytes do not fit its stated length (an
 * hour of audio cannot be 40 KB, and 30 seconds cannot be 3 MB of anything but padding).
 */
export type VoiceKind = 'webm' | 'ogg' | 'mp4';
export type VoiceProblem = 'type' | 'unreadable' | 'too_long' | 'padded';

export interface VoiceAudio {
  kind: VoiceKind;
  mime: string;
  /** Measured length in whole seconds, rounded UP. */
  seconds: number;
}

const MIME: Record<VoiceKind, string> = { webm: 'audio/webm', ogg: 'audio/ogg', mp4: 'audio/mp4' };
const HEAD_BYTES = 64 * 1024;
const MOOV_MAX = 8 * 1024 * 1024;
/**
 * Most bytes per second a voice note may weigh: 8 KB/s = 64 kbit/s. The recorder asks for 32 kbit/s mono (Opus or
 * AAC, about 4 KB/s) and containers add a little; 64 kbit/s leaves room for a browser that ignores the request and is
 * still far below music or padded audio (security review 2026-11-29: the earlier 64 KB/s bound allowed 16x padding).
 */
export const MAX_VOICE_BYTES_PER_SECOND = 8_000;
const MAX_BYTES_PER_SECOND = MAX_VOICE_BYTES_PER_SECOND;

export function sniffVoice(b: Uint8Array): VoiceKind | null {
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  if (b.length >= 4 && b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) return 'ogg';
  if (b.length >= 12 && String.fromCharCode(b[4] ?? 0, b[5] ?? 0, b[6] ?? 0, b[7] ?? 0) === 'ftyp')
    return 'mp4';
  return null;
}

/** Measure a voice note, or say why it is refused. Never trusts the declared mime type or any client number. */
export async function measureVoice(
  audio: Uint8Array,
): Promise<{ ok: true; value: VoiceAudio } | { ok: false; problem: VoiceProblem }> {
  const kind = sniffVoice(audio);
  if (!kind) return { ok: false, problem: 'type' };
  const read = (start: number, end: number) => Promise.resolve(audio.subarray(start, end + 1));
  let facts: ContainerFacts;
  try {
    facts =
      kind === 'mp4'
        ? await mp4Check(read, audio.length, MOOV_MAX)
        : kind === 'webm'
          ? await webmCheck(read, audio.length)
          : oggFacts(audio.subarray(0, HEAD_BYTES), audio.subarray(Math.max(0, audio.length - HEAD_BYTES)));
  } catch {
    return { ok: false, problem: 'unreadable' };
  }
  if (facts.problem !== null || facts.durationMs === null || !(facts.durationMs > 0))
    return { ok: false, problem: 'unreadable' };
  const seconds = Math.ceil(facts.durationMs / 1000);
  if (seconds > VOICE_MAX_SECONDS) return { ok: false, problem: 'too_long' };
  if (audio.length / seconds > MAX_BYTES_PER_SECOND) return { ok: false, problem: 'padded' };
  return { ok: true, value: { kind, mime: MIME[kind], seconds } };
}
