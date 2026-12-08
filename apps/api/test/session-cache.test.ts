/**
 * The per-instance session cache (spec 13 "cache 60 s"): an invalidation bumps the person's generation, and a session
 * loaded under an older generation is not stored (security review 2026-12-08: an in-flight request on an ended
 * device must not put its stale session back after "sign out").
 */
import { describe, expect, it } from 'vitest';
import type { UserRecord } from '@mechdost/db/repo';
import { SessionCache } from '../src/auth/session-cache';

const value = (id: string) => ({
  user: { id } as UserRecord,
  grants: [],
  blocks: [],
  sessionId: null,
});

describe('SessionCache generations', () => {
  it('stores a load whose generation is still current', () => {
    const cache = new SessionCache();
    const gen = cache.generation('u1');
    expect(cache.setIfCurrent('k1', value('u1'), gen)).toBe(true);
    expect(cache.get('k1')?.user.id).toBe('u1');
  });

  it('drops a load that started before an invalidation of that person', () => {
    const cache = new SessionCache();
    const gen = cache.generation('u1');
    cache.invalidateUser('u1');
    expect(cache.setIfCurrent('k1', value('u1'), gen)).toBe(false);
    expect(cache.get('k1')).toBeUndefined();
  });

  it('another person’s invalidation does not affect the load', () => {
    const cache = new SessionCache();
    const gen = cache.generation('u1');
    cache.invalidateUser('u2');
    expect(cache.setIfCurrent('k1', value('u1'), gen)).toBe(true);
  });

  it('stays safe when the generation table is trimmed', () => {
    const cache = new SessionCache(60_000, 4);
    const gen = cache.generation('u1');
    cache.invalidateUser('u1');
    for (let i = 0; i < 10; i += 1) cache.invalidateUser(`other-${String(i)}`);
    expect(cache.setIfCurrent('k1', value('u1'), gen)).toBe(false);
  });
});
