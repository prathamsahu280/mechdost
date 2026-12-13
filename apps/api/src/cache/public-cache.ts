/**
 * Shared response cache for public, anonymous GETs (egress pass 3, decision 2026-12-08; spec 16 "Database egress").
 *
 * Why: Supabase's free plan counts every byte the pooler returns to the API. Web pages are rendered for crawlers all day,
 * each render calls the API, each call read the database. Public answers are the same for everyone with the same URL,
 * so one copy is kept in the server's own Redis (the `redis` container, reached through `srh` with the existing REST
 * client; never Upstash) and served until its time to live ends or a write changes its data.
 *
 * Rules:
 * - Only answers listed in `READ_POLICIES` (public-cache-rules.ts), only GET, never for a signed-in request, only status
 *   200 JSON of at most `MAX_ENTRY_BYTES`. Signed-in or personalised answers are never stored.
 * - Tag invalidation by **version counters**: every entry stores the versions of its tags at the moment its handler
 *   started; a write bumps (INCR) the versions of the tags it touches, so every older entry stops matching at once.
 *   One MGET reads the entry and its tag versions together (one round trip).
 * - Redis is an accelerator: an error or a slow answer (> `REDIS_TIMEOUT_MS`) marks it down for `DOWN_MS` and the
 *   in-process copy takes over (time to live capped at `MEMORY_TTL_CAP_S`); a request never fails because of the cache.
 * - Bumps that could not reach Redis are kept as pending; while any is pending this process neither serves from nor
 *   stores into Redis (it would serve an entry the lost bump should have cleared). They are replayed before the next
 *   Redis read, by `flushPending()` (the worker calls it on a timer), and every process bumps every tag once at start.
 * - Single flight: concurrent misses for one key in this process share one handler run, but only a run that started
 *   under the same tag versions (a request that saw a newer version never takes an older run's answer).
 * - Memory: Redis (64 MB, `noeviction`) also holds the rate-limit counters, so each process keeps at most
 *   `redisBudgetBytes` of live entries there (each counted with `ENTRY_OVERHEAD_BYTES` of Redis overhead), and stores
 *   nothing while Redis reports `used_memory` above `redisMemoryCeilingBytes` (read with INFO every `MEMORY_CHECK_MS`).
 *   Bodies are stored gzip-compressed.
 */
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { log } from '../logger';

/** The subset of the Upstash REST client the cache uses (tests pass a fake). */
export interface CacheRedis {
  mget<T = string>(...keys: string[]): Promise<(T | null)[]>;
  set(key: string, value: string, opts: { ex: number }): Promise<unknown>;
  incr(key: string): Promise<number>;
  eval(script: string, keys: string[], args: string[]): Promise<unknown>;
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
/**
 * A run that has not answered after this long is abandoned as a flight (just under the API's 10 s request timeout):
 * waiters stop waiting and run the handler themselves, and the next request starts a fresh run. INCIDENT 2026-12-13/14:
 * one query on a dead database connection never returned, its flight stayed in the map for ever, and every later
 * request for that key joined it and ended in a 504 (1,455 of them in 2 h) until the process restarted.
 */
export const FLIGHT_MAX_MS = 9_000;
export const MEMORY_TTL_CAP_S = 30;
/** Redis's own bookkeeping per key (dict entry, expiry, object headers): counted against the budget. */
export const ENTRY_OVERHEAD_BYTES = 100;
export const DEFAULT_BUDGET_BYTES = 8 * 1024 * 1024;
/** Stop storing when Redis as a whole uses more than this (of its 64 MB). */
export const DEFAULT_MEMORY_CEILING_BYTES = 40 * 1024 * 1024;
export const MEMORY_CHECK_MS = 15_000;
/**
 * Redis EVAL of this constant Lua text (no caller input reaches it): INFO is allowed in scripts and the REST client has no
 * INFO command of its own.
 */
export const USED_MEMORY_SCRIPT = "return string.match(redis.call('INFO', 'memory'), 'used_memory:(%d+)')";
const MEMORY_MAX_ENTRIES = 300;
const LOG_EVERY = 500;

export interface PublicCacheOptions {
  redis: CacheRedis | null;
  /** Bytes this process may keep in Redis at once (sum of live entries it wrote, overhead included). */
  redisBudgetBytes?: number;
  /** Redis `used_memory` above which nothing is stored. */
  redisMemoryCeilingBytes?: number;
  now?: () => number;
}

export interface PublicCacheStats {
  hits: number;
  misses: number;
  shared: number;
  bypass: number;
  stored: number;
  overBudget: number;
  overMemory: number;
  redisErrors: number;
  badEntries: number;
  flightsAbandoned: number;
  memoryMode: boolean;
  pendingBumps: number;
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

/** A stored entry as an answer, or null when it cannot be read (counted, treated as a miss). */
function answerOf(stored: Stored): CachedAnswer | null {
  try {
    return { body: unpack(stored.z), cacheControl: stored.c };
  } catch {
    return null;
  }
}

const sameVersions = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

type Where = 'redis' | 'memory';

export class PublicCache {
  private readonly redis: CacheRedis | null;
  private readonly budget: number;
  private readonly memoryCeiling: number;
  private readonly now: () => number;
  private downUntil = 0;
  private readonly pending = new Set<string>();
  /** Live entries this process wrote to Redis: when they expire and how big they are. */
  private writes: { exp: number; bytes: number }[] = [];
  private writtenBytes = 0;
  private usedMemory = 0;
  private usedMemoryCheckedAt = Number.NEGATIVE_INFINITY;
  private readonly memory = new Map<string, { stored: Stored; exp: number }>();
  private readonly memoryTags = new Map<string, number>();
  private readonly flights = new Map<string, { versions: string[]; run: Promise<CachedAnswer | null> }>();
  private readonly counters = {
    hits: 0,
    misses: 0,
    shared: 0,
    bypass: 0,
    stored: 0,
    overBudget: 0,
    overMemory: 0,
    redisErrors: 0,
    badEntries: 0,
    flightsAbandoned: 0,
  };

  constructor(opts: PublicCacheOptions) {
    this.redis = opts.redis;
    this.budget = opts.redisBudgetBytes ?? DEFAULT_BUDGET_BYTES;
    this.memoryCeiling = opts.redisMemoryCeilingBytes ?? DEFAULT_MEMORY_CEILING_BYTES;
    this.now = opts.now ?? Date.now;
  }

  stats(): PublicCacheStats {
    return { ...this.counters, memoryMode: this.liveRedis() === null, pendingBumps: this.pending.size };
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
        pendingBumps: this.pending.size,
        redisBytes: this.writtenBytes,
        redisUsedMemory: this.usedMemory,
      });
    }
  }

  /**
   * Replay bumps that could not reach Redis. True when none is left pending. Called before every Redis read, by the
   * worker on a timer, and after a successful invalidation. Never throws.
   */
  async flushPending(): Promise<boolean> {
    if (this.pending.size === 0) return true;
    const redis = this.liveRedis();
    if (!redis) return false;
    const tags = [...this.pending];
    this.pending.clear();
    try {
      await withTimeout(Promise.all(tags.map((t) => redis.incr(tagKey(t)))));
      return this.pending.size === 0;
    } catch {
      for (const t of tags) this.pending.add(t);
      this.markDown('replay');
      return false;
    }
  }

  private memoryVersions(tags: readonly string[]): string[] {
    return tags.map((t) => String(this.memoryTags.get(t) ?? 0));
  }

  private fromMemory(key: string, tags: readonly string[]) {
    const versions = this.memoryVersions(tags);
    const m = this.memory.get(key);
    if (m && m.exp > this.now() && sameVersions(m.stored.v, versions)) {
      const hit = answerOf(m.stored);
      if (hit) return { hit, versions, where: 'memory' as Where };
      this.counters.badEntries += 1;
    }
    if (m) this.memory.delete(key);
    return { hit: null, versions, where: 'memory' as Where };
  }

  /**
   * The cached answer for `key` if its tags have not changed since it was stored, plus the tag versions now (the
   * versions a fresh answer must be stored with: read before the handler runs, so a write during the run wins).
   */
  async lookup(
    key: string,
    tags: readonly string[],
  ): Promise<{ hit: CachedAnswer | null; versions: string[]; where: Where }> {
    // A lost bump must reach Redis before Redis may answer again; until then the in-process copy serves.
    if (!(await this.flushPending())) return this.fromMemory(key, tags);
    const redis = this.liveRedis();
    if (!redis) return this.fromMemory(key, tags);
    let values: unknown[];
    try {
      values = await withTimeout(redis.mget<unknown>(key, ...tags.map(tagKey)));
    } catch {
      this.markDown('lookup');
      return this.fromMemory(key, tags);
    }
    const versions = tags.map((_, i) => {
      const v = values[i + 1];
      return typeof v === 'string' || typeof v === 'number' ? String(v) : '0';
    });
    const stored = values[0] === null || values[0] === undefined ? null : parseStored(values[0]);
    if (values[0] !== null && values[0] !== undefined && !stored) this.counters.badEntries += 1;
    if (stored && sameVersions(stored.v, versions)) {
      const hit = answerOf(stored);
      if (hit) return { hit, versions, where: 'redis' };
      this.counters.badEntries += 1; // unreadable entry: a miss, Redis itself is fine
    }
    return { hit: null, versions, where: 'redis' };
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

  /** Redis as a whole below the ceiling (INFO read at most every MEMORY_CHECK_MS; unknown = allowed). */
  private async memoryAllows(redis: CacheRedis): Promise<boolean> {
    if (this.now() - this.usedMemoryCheckedAt >= MEMORY_CHECK_MS) {
      this.usedMemoryCheckedAt = this.now();
      try {
        const used = Number(await withTimeout(redis.eval(USED_MEMORY_SCRIPT, [], [])));
        if (Number.isFinite(used)) this.usedMemory = used;
      } catch {
        this.markDown('memory');
        return false;
      }
    }
    return this.usedMemory <= this.memoryCeiling;
  }

  /** Store an answer (never throws). */
  async store(
    key: string,
    answer: CachedAnswer,
    versions: readonly string[],
    ttlSeconds: number,
    where: Where,
  ): Promise<void> {
    if (Buffer.byteLength(answer.body, 'utf8') > MAX_ENTRY_BYTES) return;
    const stored: Stored = { v: [...versions], c: answer.cacheControl, z: pack(answer.body) };
    if (where === 'redis') {
      const redis = this.pending.size === 0 ? this.liveRedis() : null;
      if (!redis) return;
      const value = JSON.stringify(stored);
      const bytes = value.length + key.length + ENTRY_OVERHEAD_BYTES;
      if (!this.budgetAllows(bytes)) {
        this.counters.overBudget += 1;
        return;
      }
      if (!(await this.memoryAllows(redis))) {
        this.counters.overMemory += 1;
        return;
      }
      try {
        await withTimeout(redis.set(key, value, { ex: ttlSeconds }));
        const exp = this.now() + ttlSeconds * 1000;
        this.writes.push({ exp, bytes });
        this.writes.sort((a, b) => a.exp - b.exp);
        this.writtenBytes += bytes;
        this.counters.stored += 1;
      } catch {
        this.markDown('store');
      }
      return;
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
    for (const t of tags) this.pending.add(t);
    await this.flushPending();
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
    const found = await this.lookup(key, tags);
    if (found.hit) {
      this.counters.hits += 1;
      this.note();
      return { kind: 'hit', answer: found.hit };
    }
    // Join a run already going for this key only if it started under the same tag versions.
    const flying = this.flights.get(key);
    if (flying && sameVersions(flying.versions, found.versions)) {
      const answer = await this.waitFor(flying.run);
      this.counters.shared += 1;
      this.note();
      return answer ? { kind: 'shared', answer } : { kind: 'shared-miss' };
    }
    this.counters.misses += 1;
    this.note();
    const run = load();
    const flight = { versions: found.versions, run };
    this.flights.set(key, flight);
    // A run that never answers must not stay joinable for ever (FLIGHT_MAX_MS).
    const abandon = setTimeout(() => {
      if (this.flights.get(key) === flight) {
        this.flights.delete(key);
        this.counters.flightsAbandoned += 1;
        log('warn', 'public_cache_flight_abandoned', {
          policyKey: key.split(':')[2] ?? '',
          afterMs: FLIGHT_MAX_MS,
        });
      }
    }, FLIGHT_MAX_MS);
    abandon.unref();
    try {
      const answer = await run;
      if (answer) await this.store(key, answer, found.versions, ttlSeconds, found.where);
    } finally {
      clearTimeout(abandon);
      if (this.flights.get(key) === flight) this.flights.delete(key);
    }
    return { kind: 'miss' };
  }

  /** The answer of a run another request started, or null when it failed or is still going after FLIGHT_MAX_MS. */
  private waitFor(run: Promise<CachedAnswer | null>): Promise<CachedAnswer | null> {
    let timer: NodeJS.Timeout | undefined;
    const limit = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        resolve(null);
      }, FLIGHT_MAX_MS);
      timer.unref();
    });
    return Promise.race([run.catch(() => null), limit]).finally(() => {
      clearTimeout(timer);
    });
  }
}
