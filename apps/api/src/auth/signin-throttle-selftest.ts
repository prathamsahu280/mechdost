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

/** Runs the self-test once and keeps its state for `/ready`; a failure is logged and reported. */
export function startSignInThrottleSelfTest(
  redis: RedisLike,
  report: (reason: string) => void,
): () => SelfTestState {
  let state: SelfTestState = 'pending';
  void selfTestSignInThrottle(redis).then((r) => {
    state = r.ok ? 'ok' : 'failed';
    if (!r.ok) report(r.reason);
  });
  return () => state;
}
