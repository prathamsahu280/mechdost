import { Redis } from '@upstash/redis';
import type { Config } from '../config';
import { createRevalidator } from '../revalidate';
import { PublicCache, REDIS_TIMEOUT_MS } from './public-cache';
import { CACHE_TAGS, WEB_TAGS, type CacheTag } from './public-cache-rules';

/**
 * The public response cache for this process (egress pass 3, decision 2026-12-08), or null when `PUBLIC_CACHE=off`.
 * It talks to the server's own Redis through SRH with the Upstash REST client (the same `UPSTASH_REDIS_REST_*` settings
 * as the rate limits; never the Upstash service) on a client of its own that never retries and gives up after
 * `REDIS_TIMEOUT_MS`, so a slow Redis costs a cache miss, never a slow or failed request. Without those settings
 * (development) it keeps answers in process memory only.
 */
export function publicCacheFromConfig(config: Config): PublicCache | null {
  if (!config.publicCache.on) return null;
  return new PublicCache({
    redis: config.upstash
      ? new Redis({
          url: config.upstash.url,
          token: config.upstash.token,
          retry: false,
          automaticDeserialization: false,
          signal: () => AbortSignal.timeout(REDIS_TIMEOUT_MS),
        })
      : null,
    redisBudgetBytes: config.publicCache.redisBudgetBytes,
  });
}

/**
 * Bump every tag once when a process starts (a slot stopped by a blue/green switch, or a worker restart, may have died
 * with bumps it could not deliver while Redis was unreachable). Costs one cold cache after each deploy. Never throws.
 */
export function bumpAllAtStart(cache: PublicCache | null): void {
  if (cache) void cache.invalidate(CACHE_TAGS);
}

/** How often the worker retries bumps that could not reach Redis (it makes no Redis reads that would retry them). */
export const PENDING_FLUSH_MS = 5_000;

/**
 * For writes outside a request (the worker's stock-hold, unpaid-order and pause sweeps): clear the API cache tags and
 * ask the website to refresh the matching tags. Best effort, never throws.
 */
export function backgroundInvalidator(
  cache: PublicCache | null,
  config: Pick<Config, 'webBaseUrl' | 'webInternalUrl' | 'revalidateSecret'>,
): (tags: readonly CacheTag[]) => Promise<void> {
  const revalidate = createRevalidator(config);
  if (cache) {
    bumpAllAtStart(cache);
    setInterval(() => {
      void cache.flushPending();
    }, PENDING_FLUSH_MS).unref();
  }
  return async (tags) => {
    if (cache) await cache.invalidate(tags);
    await revalidate(tags.flatMap((t) => WEB_TAGS[t]));
  };
}
