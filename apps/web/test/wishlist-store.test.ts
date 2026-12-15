/**
 * The wishlist heart answers at once and stays right when pressed fast (2026-12-15): each press changes the shared
 * list before the server answers; presses on one product reach the server in the order they were made (a slow add can
 * never land after a later remove); a refused press undoes only itself, never a later press or another product; and
 * Undo on the wishlist page sends the saved date so the product returns to its place.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Call {
  method: string;
  path: string;
  resolve: (r: { ok: true; data: unknown } | { ok: false; status: number; code: string }) => void;
}
let calls: Call[] = [];
let uid: string | null = 'uid-a';
let uidFails = false;
vi.mock('../src/lib/orders-api', () => ({
  // Like the real helper: a write that names the account it is for is refused when the signed-in token is someone else's.
  authed: (_l: string, path: string, _s: unknown, init?: { method?: string; expectUid?: string }) =>
    init?.expectUid !== undefined && init.expectUid !== uid
      ? Promise.resolve({ ok: false, status: 0, code: 'STALE_SESSION' })
      : new Promise((resolve) => {
          calls.push({ method: init?.method ?? 'GET', path, resolve });
        }),
}));
vi.mock('../src/lib/auth/firebase-client', () => ({
  currentUid: () => (uidFails ? Promise.reject(new Error('no auth')) : Promise.resolve(uid)),
  currentIdToken: () => Promise.resolve('t'),
}));

const tick = () => new Promise((r) => setTimeout(r, 0));
const ok = (slug: string, on: boolean, count: number) => ({
  ok: true as const,
  data: { slug, on, count, version: 7 },
});

beforeEach(() => {
  vi.resetModules();
  calls = [];
  uid = 'uid-a';
  uidFails = false;
});

async function store() {
  const s = await import('../src/lib/wishlist-store');
  return s;
}

describe('wishlist store writes', () => {
  it('changes the list before the server answers', async () => {
    const s = await store();
    const done = s.setWishlisted('en', 'oil', true);
    expect(s.__stateForTest().slugs.has('oil')).toBe(true);
    await tick();
    calls[0]!.resolve(ok('oil', true, 1));
    expect(await done).toBeNull();
  });

  it('sends two presses on one product in order, one after the other', async () => {
    const s = await store();
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
    await tick();
    expect(calls.map((c) => c.method)).toEqual(['PUT']);
    calls[0]!.resolve(ok('oil', true, 1));
    await a;
    await tick();
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE']);
    calls[1]!.resolve(ok('oil', false, 0));
    expect(await b).toBeNull();
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
  });

  it('a refused press puts back only itself', async () => {
    const s = await store();
    const a = s.setWishlisted('en', 'oil', true);
    const other = s.setWishlisted('en', 'filter', true);
    await tick();
    expect(s.__stateForTest().slugs.size).toBe(2);
    calls.find((c) => c.path.endsWith('/oil'))!.resolve({ ok: false, status: 422, code: 'WISHLIST_FULL' });
    expect(await a).toBe('WISHLIST_FULL');
    expect([...s.__stateForTest().slugs]).toEqual(['filter']);
    calls.find((c) => c.path.endsWith('/filter'))!.resolve(ok('filter', true, 1));
    expect(await other).toBeNull();
  });

  it('a refused press does not undo a later press on the same product', async () => {
    const s = await store();
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    await tick();
    calls[0]!.resolve({ ok: false, status: 500, code: 'HTTP_500' });
    expect(await a).toBe('HTTP_500');
    // the later press (remove) is still what the person wants: the list must not bring the product back
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
    await tick();
    calls[1]!.resolve(ok('oil', false, 0));
    await b;
  });

  it('Undo sends the saved date, and only for an add', async () => {
    const s = await store();
    const p = s.setWishlisted('en', 'oil', true, '2026-12-01T10:00:00.000Z');
    await tick();
    expect(calls[0]!.path).toBe('/me/wishlist/oil?addedAt=2026-12-01T10%3A00%3A00.000Z');
    calls[0]!.resolve(ok('oil', true, 1));
    await p;
  });
});

describe('wishlist store on a shared device (security review 2026-12-15)', () => {
  const settle = async () => {
    for (let i = 0; i < 6; i += 1) await tick();
  };

  it('a queued press is dropped when the account was reset before it was sent', async () => {
    const s = await store();
    const load = s.ensureWishlist('en');
    await settle();
    calls.shift()!.resolve({ ok: true, data: { items: [], max: 100, version: 0 } });
    await load;
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['PUT']);
    s.resetWishlist();
    calls[0]!.resolve(ok('oil', true, 1));
    await a;
    expect(await b).toBe('STALE_SESSION');
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['PUT']);
  });

  it('a queued press is dropped when another person is signed in by the time it would be sent', async () => {
    const s = await store();
    const load = s.ensureWishlist('en');
    await settle();
    calls.shift()!.resolve({ ok: true, data: { items: [], max: 100, version: 0 } });
    await load;
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    await settle();
    uid = 'uid-b';
    calls[0]!.resolve(ok('oil', true, 1));
    await a;
    expect(await b).toBe('STALE_SESSION');
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('an old answer after the switch never touches the new list, and says nothing', async () => {
    const s = await store();
    const a = s.setWishlisted('en', 'oil', true);
    await settle();
    s.resetWishlist();
    uid = 'uid-b';
    const load = s.ensureWishlist('en');
    await settle();
    calls
      .find((c) => c.method === 'GET')!
      .resolve({
        ok: true,
        data: { items: [{ slug: 'filter' }], max: 100, version: 3 },
      });
    await load;
    calls.find((c) => c.method === 'PUT')!.resolve({ ok: false, status: 500, code: 'HTTP_500' });
    await a;
    expect([...s.__stateForTest().slugs]).toEqual(['filter']);
    expect(s.__stateForTest().version).toBe(3);
  });

  it('every reset gives the page a new generation, so its Undo can tell the account changed', async () => {
    const s = await store();
    const before = s.wishlistGeneration();
    s.resetWishlist();
    expect(s.wishlistGeneration()).not.toBe(before);
  });

  it('a press before the list has loaded belongs to the account at the press, even if the person changes', async () => {
    const s = await store();
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['PUT']);
    uid = 'uid-b';
    calls[0]!.resolve(ok('oil', true, 1));
    await a;
    expect(await b).toBe('STALE_SESSION');
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('puts the heart back with the sign-in notice when nobody is signed in', async () => {
    uid = null;
    const s = await store();
    const p = s.setWishlisted('en', 'oil', true);
    expect(s.__stateForTest().slugs.has('oil')).toBe(true);
    expect(await p).toBe('AUTH_REQUIRED');
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('puts the heart back with the failure notice when the account cannot be looked up', async () => {
    uidFails = true;
    const s = await store();
    const p = s.setWishlisted('en', 'oil', true);
    expect(await p).toBe('AUTH_REQUIRED');
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('the list read sets the owner the same way and resets on a different account', async () => {
    const s = await store();
    const load = s.fetchWishlist('en');
    await settle();
    calls[0]!.resolve({ ok: true, data: { items: [{ slug: 'oil' }], max: 100, version: 1 } });
    await load;
    uid = 'uid-b';
    const again = s.fetchWishlist('en');
    await settle();
    // A's hearts are gone before B's list arrives, and the request names B.
    expect(s.__stateForTest().slugs.size).toBe(0);
    calls[1]!.resolve({ ok: true, data: { items: [{ slug: 'filter' }], max: 100, version: 2 } });
    expect(await again).toMatchObject({ ok: true });
    expect([...s.__stateForTest().slugs]).toEqual(['filter']);
  });

  it('the fast double press sends the second request as soon as the first answers', async () => {
    const s = await store();
    const load = s.ensureWishlist('en');
    await settle();
    calls.shift()!.resolve({ ok: true, data: { items: [], max: 100, version: 0 } });
    await load;
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    await settle();
    calls[0]!.resolve(ok('oil', true, 1));
    await a;
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE']);
    calls[1]!.resolve(ok('oil', false, 0));
    expect(await b).toBeNull();
  });

  it('one function sends every write, and it names the account (guard)', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/lib/wishlist-store.ts', import.meta.url), 'utf8');
    expect(src.match(/method: on \? 'PUT' : 'DELETE'/g)).toHaveLength(1);
    expect(src.match(/\bmethod:/g)).toHaveLength(1);
    expect(src).toMatch(/expectUid: owner/);
  });
});
