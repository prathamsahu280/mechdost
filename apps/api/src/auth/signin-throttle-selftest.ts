import { randomUUID } from 'node:crypto';
import type { RedisLike } from '../rate-limit/redis-rest';
import { parseTakeReply, TAKE_SCRIPT, takeArgs, throttleRedisKey } from './signin-throttle';

/**
 * Startup self-test of the sign-in wait script (lead decision 2026-12-03): the store fails closed, so a script the
 * real Redis refuses (Upstash or Serverless Redis HTTP) would answer 503 to every sign-in. Each API process runs the
 * real script once on two throwaway keys (unique per boot, 60 s TTL, deleted after) and checks the reply shape and
 * values. Until it passes `/ready` answers 503, and deploy/release.sh only switches to a slot whose `/ready` is 200, so
 * a broken script never reaches visitors. Liveness (`/health`) is not affected, so a running slot never flaps.
 */
export type SelfTestState = 'pending' | 'ok' | 'failed';

export async function selfTestSignInThrottle(
  redis: RedisLike,
  now: () => number = Date.now,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const id = randomUUID();
  const keys = [throttleRedisKey(`selftest:${id}:i`), throttleRedisKey(`selftest:${id}:a`)];
  try {
    const t = now();
    const reply = await redis.eval(TAKE_SCRIPT, keys, takeArgs(t, 60_000, false));
    const take = parseTakeReply(reply, t);
    // Fresh keys: the first try is allowed and is the first miss on both counts, with no wait yet.
    if (
      take.result !== 'allowed' ||
      take.misses !== 1 ||
      take.accountMisses !== 1 ||
      take.retryAfterSeconds !== 0
    )
      return { ok: false, reason: 'unexpected_reply' };
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.name : 'unknown' };
  } finally {
    await redis.del(...keys).catch(() => undefined);
  }
}

/** Waits between tries after a failure (review 2026-12-03): 1, 2, 4, 8, 16 s, then every 30 s until it passes. */
export const SELFTEST_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];

/**
 * Runs the self-test until it passes (a Redis blip at boot must not leave `/ready` at 503 for good) and keeps its
 * state for `/ready`. A failure is reported once per distinct reason, not on every retry.
 */
export function startSignInThrottleSelfTest(
  redis: RedisLike,
  report: (reason: string) => void,
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms).unref();
    }),
): () => SelfTestState {
  let state: SelfTestState = 'pending';
  void (async () => {
    let lastReason = '';
    for (let attempt = 0; ; attempt += 1) {
      const r = await selfTestSignInThrottle(redis);
      if (r.ok) {
        state = 'ok';
        return;
      }
      state = 'failed';
      if (r.reason !== lastReason) report(r.reason);
      lastReason = r.reason;
      await sleep(SELFTEST_BACKOFF_MS[Math.min(attempt, SELFTEST_BACKOFF_MS.length - 1)] ?? 30_000);
    }
  })();
  return () => state;
}
