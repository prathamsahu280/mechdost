/**
 * Shared response cache for public, anonymous GETs (egress pass 3, decision 2026-12-08; spec 16 "Database egress").
 *
 * Why: Supabase's free plan counts every byte the pooler returns to the API. Web pages are rendered for crawlers all day,
 * each render calls the API, each call read the database. Public answers are the same for everyone with the same URL,
 * so one copy is kept in the server's own Redis (the `redis` container, reached through `srh` with the existing REST
 * client; never Upstash) and served until its time to live ends or a write changes its data.
 *
 * Rules:
 * - Only answers listed in `READ_POLICIES` (public-cache-rules.ts), only GET, only without an `Authorization` header,
 *   only status 200 JSON of at most `MAX_ENTRY_BYTES`. Signed-in or personalised answers are never stored.
 * - Tag invalidation by **version counters**: every entry stores the versions of its tags at the moment its handler
 *   started; a write bumps (INCR) the versions of the tags it touches, so every older entry stops matching at once.
 *   One MGET reads the entry and its tag versions together (one round trip).
 * - Redis is an accelerator: an error or a slow answer (> `REDIS_TIMEOUT_MS`) marks it down for `DOWN_MS` and the
 *   in-process copy takes over (time to live capped at `MEMORY_TTL_CAP_S`); a request never fails because of the cache.
 *   Bumps that could not reach Redis are replayed on the next successful call.
 * - Single flight: concurrent misses for one key in this process share one handler run.
 * - A byte budget per process (`redisBudgetBytes`) keeps Redis (64 MB, `noeviction`, also holds the rate-limit
 *   counters) safe: past it, answers are served but not stored. Bodies are stored gzip-compressed.
 */
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { log } from '../logger';

/** The subset of the Upstash REST client the cache uses (tests pass a fake). */
export interface CacheRedis {
  mget<T = string>(...keys: string[]): Promise<(T | null)[]>;
  set(key: string, value: string, opts: { ex: number }): Promise<unknown>;
  incr(key: string): Promise<number>;
}

export interface Stored {
  /** Versions of the entry's tags when its handler started. */
  v: string[];
  /** The route's own Cache-Control header. */
  c: string | null;
  /** gzip + base64 body. */
  z: string;
}

export interface CachedAnswer {
  body: string;
  cacheControl: string | null;
}

export const KEY_PREFIX = 'rc:1:';
export const TAG_PREFIX = 'rc:t:';
export const MAX_ENTRY_BYTES = 512 * 1024;
export const REDIS_TIMEOUT_MS = 250;
export const DOWN_MS = 15_000;
export const MEMORY_TTL_CAP_S = 30;
const MEMORY_MAX_ENTRIES = 300;
const LOG_EVERY = 500;

export interface PublicCacheOptions {
  redis: CacheRedis | null;
  /** Bytes this process may keep in Redis at once (sum of live entries it wrote). */
  redisBudgetBytes?: number;
  now?: () => number;
}

export interface PublicCacheStats {
  hits: number;
  misses: number;
  shared: number;
  bypass: number;
  stored: number;
  overBudget: number;
  redisErrors: number;
  memoryMode: boolean;
}

/** `rc:1:<policy>:<hash of path + normalised query>`. */
export function cacheKey(policy: string, path: string, normalisedQuery: string): string {
  const hash = createHash('sha256').update(`${path}?${normalisedQuery}`).digest('base64url').slice(0, 32);
  return `${KEY_PREFIX}${policy}:${hash}`;
}

const tagKey = (tag: string) => `${TAG_PREFIX}${tag}`;
const pack = (body: string): string => gzipSync(Buffer.from(body, 'utf8')).toString('base64');
const unpack = (z: string): string => gunzipSync(Buffer.from(z, 'base64')).toString('utf8');

function withTimeout<T>(p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const t = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('redis_timeout'));
    }, REDIS_TIMEOUT_MS);
  });
  return Promise.race([p, t]).finally(() => {
    clearTimeout(timer);
  });
}

function parseStored(raw: unknown): Stored | null {
  // The client may hand back a parsed object (automatic deserialisation) or the raw string.
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null) return null;
  const o = value as Partial<Stored>;
  if (!Array.isArray(o.v) || typeof o.z !== 'string') return null;
  return { v: o.v.map(String), c: typeof o.c === 'string' ? o.c : null, z: o.z };
}

const sameVersions = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export class PublicCache {
  private readonly redis: CacheRedis | null;
  private readonly budget: number;
  private readonly now: () => number;
  private downUntil = 0;
  private readonly pendingBumps = new Set<string>();
  /** Live entries this process wrote to Redis: when they expire and how big they are. */
  private writes: { exp: number; bytes: number }[] = [];
  private writtenBytes = 0;
  private readonly memory = new Map<string, { stored: Stored; exp: number }>();
  private readonly memoryTags = new Map<string, number>();
  private readonly flights = new Map<string, Promise<CachedAnswer | null>>();
  private readonly counters = {
    hits: 0,
    misses: 0,
    shared: 0,
    bypass: 0,
    stored: 0,
    overBudget: 0,
    redisErrors: 0,
  };

  constructor(opts: PublicCacheOptions) {
    this.redis = opts.redis;
    this.budget = opts.redisBudgetBytes ?? 12 * 1024 * 1024;
    this.now = opts.now ?? Date.now;
  }

  stats(): PublicCacheStats {
    return { ...this.counters, memoryMode: this.liveRedis() === null };
  }

  noteBypass(): void {
    this.counters.bypass += 1;
  }

  /** The Redis client while it is considered up, else null (in-process mode). */
  private liveRedis(): CacheRedis | null {
    return this.redis !== null && this.now() >= this.downUntil ? this.redis : null;
  }

  private markDown(op: string): void {
    this.counters.redisErrors += 1;
    if (this.now() >= this.downUntil) log('warn', 'public_cache_redis_down', { op, retryInMs: DOWN_MS });
    this.downUntil = this.now() + DOWN_MS;
  }

  private note(): void {
    const c = this.counters;
    if ((c.hits + c.misses + c.shared) % LOG_EVERY === 0) {
      log('info', 'public_cache', {
        ...c,
        memoryMode: this.liveRedis() === null,
        redisBytes: this.writtenBytes,
      });
    }
  }

  /** Replay bumps that failed while Redis was down (best effort, in the background). */
  private async flushPendingBumps(redis: CacheRedis): Promise<void> {
    if (this.pendingBumps.size === 0) return;
    const tags = [...this.pendingBumps];
    this.pendingBumps.clear();
    try {
      await withTimeout(Promise.all(tags.map((t) => redis.incr(tagKey(t)))));
    } catch {
      for (const t of tags) this.pendingBumps.add(t);
      this.markDown('replay');
    }
  }

  private memoryVersions(tags: readonly string[]): string[] {
    return tags.map((t) => String(this.memoryTags.get(t) ?? 0));
  }

  /**
   * The cached answer for `key` if its tags have not changed since it was stored, plus the tag versions now (the
   * versions a fresh answer must be stored with: read before the handler runs, so a write during the run wins).
   */
  async lookup(
    key: string,
    tags: readonly string[],
  ): Promise<{ hit: CachedAnswer | null; versions: string[]; where: 'redis' | 'memory' }> {
    const redis = this.liveRedis();
    if (redis) {
      try {
        const values: unknown[] = await withTimeout(redis.mget<unknown>(key, ...tags.map(tagKey)));
        void this.flushPendingBumps(redis);
        const versions = tags.map((_, i) => {
          const v = values[i + 1];
          return typeof v === 'string' || typeof v === 'number' ? String(v) : '0';
        });
        const stored = parseStored(values[0]);
        if (stored && sameVersions(stored.v, versions)) {
          return { hit: { body: unpack(stored.z), cacheControl: stored.c }, versions, where: 'redis' };
        }
        return { hit: null, versions, where: 'redis' };
      } catch {
        this.markDown('lookup');
      }
    }
    const versions = this.memoryVersions(tags);
    const m = this.memory.get(key);
    if (m && m.exp > this.now() && sameVersions(m.stored.v, versions)) {
      return { hit: { body: unpack(m.stored.z), cacheControl: m.stored.c }, versions, where: 'memory' };
    }
    if (m) this.memory.delete(key);
    return { hit: null, versions, where: 'memory' };
  }

  private budgetAllows(bytes: number): boolean {
    const now = this.now();
    if (this.writes.length > 0 && this.writes[0] && this.writes[0].exp <= now) {
      const live = this.writes.filter((w) => w.exp > now);
      this.writtenBytes = live.reduce((s, w) => s + w.bytes, 0);
      this.writes = live;
    }
    return this.writtenBytes + bytes <= this.budget;
  }

  /** Store an answer (fire and forget from the caller's view; never throws). */
  async store(
    key: string,
    answer: CachedAnswer,
    versions: readonly string[],
    ttlSeconds: number,
    where: 'redis' | 'memory',
  ): Promise<void> {
    if (Buffer.byteLength(answer.body, 'utf8') > MAX_ENTRY_BYTES) return;
    const stored: Stored = { v: [...versions], c: answer.cacheControl, z: pack(answer.body) };
    const redis = where === 'redis' ? this.liveRedis() : null;
    if (redis) {
      const value = JSON.stringify(stored);
      const bytes = value.length + key.length;
      if (!this.budgetAllows(bytes)) {
        this.counters.overBudget += 1;
        return;
      }
      try {
        await withTimeout(redis.set(key, value, { ex: ttlSeconds }));
        const exp = this.now() + ttlSeconds * 1000;
        this.writes.push({ exp, bytes });
        this.writes.sort((a, b) => a.exp - b.exp);
        this.writtenBytes += bytes;
        this.counters.stored += 1;
        return;
      } catch {
        this.markDown('store');
        return;
      }
    }
    if (this.memory.size >= MEMORY_MAX_ENTRIES) {
      const oldest = this.memory.keys().next();
      if (!oldest.done) this.memory.delete(oldest.value);
    }
    this.memory.set(key, {
      stored,
      exp: this.now() + Math.min(ttlSeconds, MEMORY_TTL_CAP_S) * 1000,
    });
    this.counters.stored += 1;
  }

  /**
   * Forget every answer carrying one of `tags`. Bumps the in-process versions at once and the Redis versions before it
   * resolves (callers await it before answering the write, so the writer's next read is fresh). Never throws.
   */
  async invalidate(tags: readonly string[]): Promise<void> {
    if (tags.length === 0) return;
    for (const t of tags) this.memoryTags.set(t, (this.memoryTags.get(t) ?? 0) + 1);
    if (!this.redis) return;
    const redis = this.liveRedis();
    if (!redis) {
      for (const t of tags) this.pendingBumps.add(t);
      return;
    }
    try {
      await withTimeout(Promise.all(tags.map((t) => redis.incr(tagKey(t)))));
      void this.flushPendingBumps(redis);
    } catch {
      for (const t of tags) this.pendingBumps.add(t);
      this.markDown('invalidate');
    }
  }

  /**
   * The cache in front of `load`: a hit, a shared in-flight answer, or a fresh run of `load` whose answer is stored if
   * it is cacheable (`load` returns null for an answer that must not be stored, which the caller then sends as is).
   */
  async serve(
    key: string,
    tags: readonly string[],
    ttlSeconds: number,
    load: () => Promise<CachedAnswer | null>,
  ): Promise<{ kind: 'hit' | 'shared'; answer: CachedAnswer } | { kind: 'miss' | 'shared-miss' }> {
    const flying = this.flights.get(key);
    if (flying) {
      const answer = await flying.catch(() => null);
      this.counters.shared += 1;
      this.note();
      return answer ? { kind: 'shared', answer } : { kind: 'shared-miss' };
    }
    const found = await this.lookup(key, tags);
    if (found.hit) {
      this.counters.hits += 1;
      this.note();
      return { kind: 'hit', answer: found.hit };
    }
    // Another request may have started the same load while this one looked up.
    const raced = this.flights.get(key);
    if (raced) {
      const answer = await raced.catch(() => null);
      this.counters.shared += 1;
      this.note();
      return answer ? { kind: 'shared', answer } : { kind: 'shared-miss' };
    }
    this.counters.misses += 1;
    this.note();
    const flight = load();
    this.flights.set(key, flight);
    try {
      const answer = await flight;
      if (answer) await this.store(key, answer, found.versions, ttlSeconds, found.where);
    } finally {
      this.flights.delete(key);
    }
    return { kind: 'miss' };
  }
}
