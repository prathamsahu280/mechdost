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
let uid = 'uid-a';
vi.mock('../src/lib/orders-api', () => ({
  authed: (_l: string, path: string, _s: unknown, init?: { method?: string }) =>
    new Promise((resolve) => {
      calls.push({ method: init?.method ?? 'GET', path, resolve });
    }),
}));
vi.mock('../src/lib/auth/firebase-client', () => ({
  currentUid: () => Promise.resolve(uid),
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
