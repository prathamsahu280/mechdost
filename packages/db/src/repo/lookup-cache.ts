import { TtlCache } from './ttl-cache';
import type { Tx } from './orders';

/**
 * Read-mostly lookups cached in the process, per database handle (egress 2026-12-08: the city-by-code read ran
 * ~5,000 times a day for a value that never changes). An accelerator only (rule 7): a miss reads Postgres, each
 * instance warms its own copy, a failed load is never cached. Keyed by the handle, so two databases (tests, a
 * recycled worker pool) never share an answer; a transaction handle simply gets its own short-lived cache.
 *
 * `forgetLookups(name)` drops every cached answer of that name in this process (an admin edit made here); other
 * processes follow within the TTL, so only data whose staleness is harmless for that TTL belongs here.
 */
const perDb = new WeakMap<object, Map<string, TtlCache<unknown>>>();
/** Bumped by `forgetLookups`; part of every key, so older answers are never served again. */
const generation = new Map<string, number>();

export interface LookupOptions {
  ttlMs: number;
  maxEntries?: number;
}

export function cachedLookup<T>(
  db: Tx,
  name: string,
  key: string,
  opts: LookupOptions,
  load: () => Promise<T>,
): Promise<T> {
  let byName = perDb.get(db);
  if (!byName) {
    byName = new Map();
    perDb.set(db, byName);
  }
  let cache = byName.get(name);
  if (!cache) {
    cache = new TtlCache<unknown>(opts.ttlMs, opts.maxEntries ?? 100);
    byName.set(name, cache);
  }
  const gen = generation.get(name) ?? 0;
  return cache.getOrLoad(`${String(gen)}|${key}`, load) as Promise<T>;
}

export function forgetLookups(name: string): void {
  generation.set(name, (generation.get(name) ?? 0) + 1);
}
