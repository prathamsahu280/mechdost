import { ustaadTrendingTagsFor, type Tx } from '@mechdost/db/repo';
import { TtlCache } from '../ttl-cache';

/**
 * Trending tags per city, cached five minutes on this instance with single flight (rule 7: an accelerator only, a
 * miss recomputes from Postgres). The list is counts only and the same for every member of a city, so the key is the
 * city. One cache per database handle (tests get their own).
 */
const TTL_MS = 300_000;
type Trending = Awaited<ReturnType<typeof ustaadTrendingTagsFor>>;
const caches = new WeakMap<object, TtlCache<Trending>>();

export function cachedUstaadTrendingTags(
  db: Tx,
  cityCode: string,
  actor: { userId: string; memberId: string },
): Promise<Trending> {
  let cache = caches.get(db);
  if (!cache) {
    cache = new TtlCache<Trending>(TTL_MS, 100);
    caches.set(db, cache);
  }
  return cache.getOrLoad(cityCode, () => ustaadTrendingTagsFor(db, actor));
}
