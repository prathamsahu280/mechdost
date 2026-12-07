import { ustaadBoardRanked, type BoardKey, type Tx } from '@mechdost/db/repo';
import type { RankedRow } from '@mechdost/shared/ustaad/recognition';
import { TtlCache } from '../ttl-cache';

/**
 * Ranked leaderboard lists (spec 23 § 9.7), cached one minute per instance with single flight (rule 7: an accelerator
 * only; a miss recomputes from Postgres). The list is the same for every viewer of a city/period/month/PIN; blocks
 * are removed per viewer after the cache, so a cached list never leaks a personal choice. One cache per database
 * handle (tests get their own).
 */
const TTL_MS = 60_000;
const caches = new WeakMap<object, TtlCache<RankedRow[]>>();

export function cachedUstaadBoard(db: Tx, key: BoardKey, minHunar: number): Promise<RankedRow[]> {
  let cache = caches.get(db);
  if (!cache) {
    cache = new TtlCache<RankedRow[]>(TTL_MS, 500);
    caches.set(db, cache);
  }
  const id = [key.cityId, key.period, key.month, key.pincode ?? '-', String(minHunar)].join('|');
  return cache.getOrLoad(id, () => ustaadBoardRanked(db, key, minHunar));
}
