import { RateLimitUnavailable, type RateLimiter, type RateRule } from '../rate-limit/limiter';

/**
 * The two caps on paid speech to text, taken BEFORE the vendor is called: one person's clips a day and the whole site's
 * audio seconds a day, each an atomic counter in the shared limiter (no read-then-write), failing closed. Used by Speak
 * to type (`ustaad/dictation.ts`) and WhatsApp voice notes (`assistant/voice-note.ts`).
 */
export type SpeechReservation =
  | {
      ok: true;
      /** Clips this person has left today. */
      remaining: number;
      /** Returns what was not spent: the clip, and `seconds` of the site's budget. Best effort, never a double charge. */
      giveBack: (clip: boolean, seconds: number) => Promise<void>;
      /**
       * After the vendor answered: the site's budget follows the seconds it billed. Fewer are given back; more are taken on top, so a
       * file that declares a shorter length than it plays cannot spend uncounted time. Unknown = the reservation stands.
       */
      settle: (vendorSeconds: number | null | undefined) => Promise<void>;
    }
  | { ok: false; reason: 'one' | 'site' | 'unavailable'; resetAt: number };

export async function reserveSpeech(
  limiter: RateLimiter,
  input: { one: RateRule; oneKey: string; site: RateRule; seconds: number },
): Promise<SpeechReservation> {
  const one: RateRule = { ...input.one, failClosed: true };
  const site: RateRule = { ...input.site, failClosed: true };
  const giveBack = async (clip: boolean, seconds: number) => {
    // A store that cannot credit just keeps the reservation.
    if (clip) await limiter.credit?.(one, input.oneKey, 1).catch(() => undefined);
    if (seconds > 0) await limiter.credit?.(site, 'site', seconds).catch(() => undefined);
  };
  const settle = async (vendorSeconds: number | null | undefined) => {
    if (typeof vendorSeconds !== 'number' || !Number.isFinite(vendorSeconds)) return;
    const extra = Math.ceil(vendorSeconds) - input.seconds;
    // Already spent: the counter may pass its limit, which stops the next clip.
    if (extra > 0) await limiter.hit(site, 'site', extra).catch(() => undefined);
    else if (vendorSeconds < input.seconds) await giveBack(false, input.seconds - vendorSeconds);
  };
  let taken = false;
  try {
    const mine = await limiter.hit(one, input.oneKey, 1);
    if (!mine.allowed) {
      await giveBack(true, 0);
      return { ok: false, reason: 'one', resetAt: mine.resetAt };
    }
    taken = true;
    const all = await limiter.hit(site, 'site', input.seconds);
    if (!all.allowed) {
      await giveBack(true, input.seconds);
      return { ok: false, reason: 'site', resetAt: all.resetAt };
    }
    return { ok: true, remaining: mine.remaining, giveBack, settle };
  } catch (err) {
    if (!(err instanceof RateLimitUnavailable)) throw err;
    if (taken) await giveBack(true, 0);
    return { ok: false, reason: 'unavailable', resetAt: 0 };
  }
}
