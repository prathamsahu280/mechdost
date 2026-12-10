import { createMiddleware } from 'hono/factory';
import type { CachedAnswer, PublicCache } from '../cache/public-cache';
import { cacheKey } from '../cache/public-cache';
import {
  normaliseQuery,
  readPolicyFor,
  CACHE_TAGS,
  webTagsFor,
  writeRuleFor,
} from '../cache/public-cache-rules';
import { log } from '../logger';
import type { WebTag } from '../revalidate';
import type { AppEnv } from '../types';

/**
 * Public response cache in front of the handlers listed in READ_POLICIES (decision 2026-12-08, egress pass 3).
 * Bypassed for anything but GET and for a signed-in request: an `Authorization: Bearer <JWT>` header (Firebase ID
 * tokens are JWTs; signed-in callers always reach the handler). Any other Authorization value cannot be a session, the
 * public handlers ignore it, so it gets the public answer (a junk header cannot force cache misses). The API never
 * reads cookies (test/public-cache-rules.test.ts checks the source), so a Cookie header cannot change an answer.
 * `X-Cache: HIT | MISS | BYPASS` says what happened. A hit skips the route's own per-IP limit (the global per-IP limit
 * before it still counts): a hit costs no database work, which is what those limits protect.
 */
// Third part may be empty: the Auth emulator's tokens are unsigned (development).
const BEARER_JWT = /^Bearer [\w-]+\.[\w-]+\.[\w-]*$/;

export function isSignedInRequest(authorization: string | undefined): boolean {
  return authorization !== undefined && BEARER_JWT.test(authorization.trim());
}

export function publicCacheRead(cache: PublicCache) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (c.req.method !== 'GET') return next();
    const policy = readPolicyFor(c.req.path);
    if (!policy) return next();
    const url = new URL(c.req.url);
    const query = normaliseQuery(policy, url.searchParams);
    if (isSignedInRequest(c.req.header('authorization')) || query === null) {
      cache.noteBypass();
      await next();
      c.header('X-Cache', 'BYPASS');
      return;
    }
    const key = cacheKey(policy.name, c.req.path, query);
    const result = await cache.serve(key, policy.tags, policy.ttlSeconds, async () => {
      await next();
      return cacheableAnswer(c.res);
    });
    if (result.kind === 'hit' || result.kind === 'shared') {
      return c.body(result.answer.body, 200, {
        'Content-Type': 'application/json',
        ...(result.answer.cacheControl ? { 'Cache-Control': result.answer.cacheControl } : {}),
        'X-Cache': 'HIT',
      });
    }
    // A request that waited for another one's answer that could not be shared runs the handler itself.
    if (result.kind === 'shared-miss') await next();
    c.header('X-Cache', 'MISS');
  });
}

async function cacheableAnswer(res: Response): Promise<CachedAnswer | null> {
  if (res.status !== 200) return null;
  if (!(res.headers.get('content-type') ?? '').includes('application/json')) return null;
  const cc = res.headers.get('cache-control');
  if (cc && /\b(private|no-store)\b/i.test(cc)) return null;
  return { body: await res.clone().text(), cacheControl: cc };
}

/**
 * After a successful write (any status but 4xx: a 5xx may come after a commit), clear the cache tags the route can
 * change, before the answer leaves (so the writer's next read is fresh), then ask the website to refresh the same tags
 * (batched, best effort). Every mutating route must match a WRITE_RULES entry; one that does not is logged and clears
 * every tag (safe side) — the rules test keeps that from happening in practice.
 */
export function publicCacheInvalidate(cache: PublicCache, revalidate: (tags: readonly WebTag[]) => void) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const method = c.req.method;
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
    await next();
    const status = c.res.status;
    if (status >= 400 && status < 500) return;
    const rule = writeRuleFor(c.req.path);
    let tags = rule?.tags ?? null;
    if (tags === null) {
      // Only the first two path segments: later ones can be ids or tokens (invite links).
      log('warn', 'public_cache_unclassified_write', {
        method,
        path: c.req.path.split('/').slice(0, 3).join('/'),
      });
      tags = CACHE_TAGS;
    }
    const extra = c.get('cacheWriteTags') ?? [];
    if (extra.length > 0) tags = [...new Set([...tags, ...extra])];
    if (tags.length === 0) return;
    await cache.invalidate(tags);
    const web = webTagsFor(extra.length > 0 || !rule ? { tags } : rule);
    if (web.length > 0) revalidate(web);
  });
}

/**
 * Coalesce website revalidation calls: tags asked for within `delayMs` go out in one request (a bulk edit sends one, not
 * one per row). Never throws; the website's own 60-second cache life is the fallback.
 */
export function batchWebRevalidation(
  send: (tags: readonly WebTag[]) => Promise<void>,
  delayMs = 500,
): (tags: readonly WebTag[]) => void {
  const pending = new Set<WebTag>();
  let timer: NodeJS.Timeout | null = null;
  return (tags) => {
    for (const t of tags) pending.add(t);
    if (timer || pending.size === 0) return;
    timer = setTimeout(() => {
      timer = null;
      const out = [...pending];
      pending.clear();
      void send(out).catch(() => undefined);
    }, delayMs);
    timer.unref();
  };
}
