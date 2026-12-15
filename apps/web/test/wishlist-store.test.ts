/**
 * The wishlist heart answers at once and stays right when pressed fast (2026-12-15): each press changes the shared
 * list before the server answers; presses on one product reach the server in the order they were made; a refused press
 * undoes only itself; Undo sends the saved date so the product returns to its place. And on a shared device (security
 * review 2026-12-15) everything belongs to one account object: another person signing in discards it, and no queued,
 * pressed or late request can touch the new person's list.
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
let emit: (next: string | null) => void = () => undefined;
vi.mock('../src/lib/orders-api', () => ({
  // Like the real helper: a write that names an account is refused when the signed-in token is someone else's.
  authed: (_l: string, path: string, _s: unknown, init?: { method?: string; expectUid?: string }) =>
    init?.expectUid !== undefined && init.expectUid !== uid
      ? Promise.resolve({ ok: false, status: 0, code: 'STALE_SESSION' })
      : new Promise((resolve) => {
          calls.push({ method: init?.method ?? 'GET', path, resolve });
        }),
}));
vi.mock('../src/lib/auth/firebase-client', () => ({
  currentUid: () => (uidFails ? Promise.reject(new Error('no auth')) : Promise.resolve(uid)),
  watchUid: (_l: string, cb: (next: string | null) => void) => {
    emit = cb;
    return () => undefined;
  },
}));

const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await tick();
};
const ok = (slug: string, on: boolean, count: number) => ({
  ok: true as const,
  data: { slug, on, count, version: 7 },
});
const listOf = (version: number, ...slugs: string[]) => ({
  ok: true as const,
  data: { items: slugs.map((slug) => ({ slug })), max: 100, version },
});
/** The sign-in changes in the browser: Firebase's own state first, then its listener. */
const switchTo = (next: string | null) => {
  uid = next;
  emit(next);
};

beforeEach(() => {
  vi.resetModules();
  calls = [];
  uid = 'uid-a';
  uidFails = false;
  emit = () => undefined;
});

async function loaded(...slugs: string[]) {
  const s = await import('../src/lib/wishlist-store');
  const load = s.ensureWishlist('en');
  await settle();
  calls.shift()!.resolve(listOf(1, ...slugs));
  await load;
  return s;
}

describe('wishlist store writes', () => {
  it('changes the list before the server answers', async () => {
    const s = await loaded();
    const done = s.setWishlisted('en', 'oil', true);
    expect(s.__stateForTest().slugs.has('oil')).toBe(true);
    expect(s.isWishlisted('oil')).toBe(true);
    await settle();
    calls[0]!.resolve(ok('oil', true, 1));
    expect(await done).toBeNull();
  });

  it('sends two presses on one product in order, one after the other', async () => {
    const s = await loaded();
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['PUT']);
    calls[0]!.resolve(ok('oil', true, 1));
    await a;
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE']);
    calls[1]!.resolve(ok('oil', false, 0));
    expect(await b).toBeNull();
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
  });

  it('a refused press puts back only itself', async () => {
    const s = await loaded();
    const a = s.setWishlisted('en', 'oil', true);
    const other = s.setWishlisted('en', 'filter', true);
    await settle();
    expect(s.__stateForTest().slugs.size).toBe(2);
    calls.find((c) => c.path.endsWith('/oil'))!.resolve({ ok: false, status: 422, code: 'WISHLIST_FULL' });
    expect(await a).toBe('WISHLIST_FULL');
    expect([...s.__stateForTest().slugs]).toEqual(['filter']);
    calls.find((c) => c.path.endsWith('/filter'))!.resolve(ok('filter', true, 1));
    expect(await other).toBeNull();
  });

  it('a refused press does not undo a later press on the same product', async () => {
    const s = await loaded();
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    await settle();
    calls[0]!.resolve({ ok: false, status: 500, code: 'HTTP_500' });
    expect(await a).toBe('HTTP_500');
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
    await settle();
    calls[1]!.resolve(ok('oil', false, 0));
    await b;
  });

  it('Undo sends the saved date, and only for an add', async () => {
    const s = await loaded();
    const p = s.setWishlisted('en', 'oil', true, '2026-12-01T10:00:00.000Z');
    await settle();
    expect(calls[0]!.path).toBe('/me/wishlist/oil?addedAt=2026-12-01T10%3A00%3A00.000Z');
    calls[0]!.resolve(ok('oil', true, 1));
    await p;
  });

  it('a press before the list was read finds the account first, then goes through', async () => {
    const s = await import('../src/lib/wishlist-store');
    const p = s.setWishlisted('en', 'oil', true);
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['PUT']);
    calls[0]!.resolve(ok('oil', true, 1));
    expect(await p).toBeNull();
  });

  it('a list answer that arrives after a press does not undo the press (found by the browser run)', async () => {
    const s = await import('../src/lib/wishlist-store');
    const load = s.ensureWishlist('en');
    await settle();
    // the heart is pressed while the first read of the list is still on its way
    const press = s.setWishlisted('en', 'oil', true);
    await settle();
    calls.find((c) => c.method === 'GET')!.resolve(listOf(1));
    await load;
    expect(s.__stateForTest().slugs.has('oil')).toBe(true);
    calls.find((c) => c.method === 'PUT')!.resolve(ok('oil', true, 1));
    expect(await press).toBeNull();
    expect(s.__stateForTest().slugs.has('oil')).toBe(true);
  });

  it('an older list answer that arrives after a finished press does not undo it (second browser finding)', async () => {
    const s = await import('../src/lib/wishlist-store');
    const load = s.ensureWishlist('en');
    await settle();
    const press = s.setWishlisted('en', 'oil', true);
    await settle();
    // the server answers the press first, then the list it cut before that press
    calls.find((c) => c.method === 'PUT')!.resolve(ok('oil', true, 1));
    expect(await press).toBeNull();
    calls.find((c) => c.method === 'GET')!.resolve(listOf(1));
    await load;
    expect(s.__stateForTest().slugs.has('oil')).toBe(true);
    // and the next refresh reads the list again instead of trusting what was kept
    expect(s.__stateForTest().version).toBe(-1);
  });

  it('a list read that started while a press was on its way never undoes it, whatever answers first (third finding)', async () => {
    const s = await import('../src/lib/wishlist-store');
    const load = s.ensureWishlist('en');
    await settle();
    const press = s.setWishlisted('en', 'oil', true);
    await settle();
    // the first read answers late; the store reads again (the press is still on its way) ...
    calls.find((c) => c.method === 'GET')!.resolve(listOf(1));
    await load;
    await settle();
    const second = calls.filter((c) => c.method === 'GET').at(-1)!;
    // ... then the press is answered, and only then the second read, which the server cut before the press
    calls.find((c) => c.method === 'PUT')!.resolve(ok('oil', true, 1));
    expect(await press).toBeNull();
    second.resolve(listOf(1));
    await settle();
    expect(s.__stateForTest().slugs.has('oil')).toBe(true);
  });

  it('a refresh with an unknown version asks for the full list, never since=-1 (review finding A)', async () => {
    const s = await loaded('oil');
    // a failed press leaves the version unknown ...
    const press = s.setWishlisted('en', 'filter', true);
    await settle();
    calls.at(-1)!.resolve({ ok: false, status: 500, code: 'HTTP_500' });
    await press;
    expect(s.__stateForTest().version).toBe(-1);
    const refresh = s.refreshWishlist('en');
    await settle();
    expect(calls.at(-1)!.path).not.toMatch(/since=/);
    calls.at(-1)!.resolve(listOf(5, 'oil'));
    expect(await refresh).toBe(true);
    expect(s.__stateForTest()).toMatchObject({ version: 5 });
    // ... and so does a count mismatch (another device changed the list too)
    const other = s.setWishlisted('en', 'filter', true);
    await settle();
    calls.at(-1)!.resolve(ok('filter', true, 9));
    await other;
    expect(s.__stateForTest().version).toBe(-1);
    const again = s.refreshWishlist('en');
    await settle();
    expect(calls.at(-1)!.path).not.toMatch(/since=/);
    calls.at(-1)!.resolve(listOf(6, 'oil', 'filter'));
    await again;
    expect(s.__stateForTest()).toMatchObject({ version: 6 });
    // with a known version the cheap form is used
    const cheap = s.refreshWishlist('en');
    await settle();
    expect(calls.at(-1)!.path).toMatch(/since=6/);
    calls.at(-1)!.resolve({ ok: true, data: { unchanged: true, version: 6 } });
    await cheap;
  });

  it('a failed first load is not a ready, empty list, and the next refresh reads it again (review finding A)', async () => {
    const s = await import('../src/lib/wishlist-store');
    const load = s.ensureWishlist('en');
    await settle();
    calls.shift()!.resolve({ ok: false, status: 500, code: 'HTTP_500' });
    await load;
    expect(s.__stateForTest()).toMatchObject({ ready: false });
    const refresh = s.refreshWishlist('en');
    await settle();
    const retry = calls.at(-1)!;
    expect(retry.method).toBe('GET');
    expect(retry.path).not.toMatch(/since=/);
    retry.resolve(listOf(2, 'oil'));
    expect(await refresh).toBe(true);
    expect(s.__stateForTest()).toMatchObject({ ready: true, version: 2 });
    expect(s.__stateForTest().slugs.has('oil')).toBe(true);
  });

  it('two toggles before the account is known flip the heart on, then off (found by the browser run)', async () => {
    const s = await import('../src/lib/wishlist-store');
    const seen: boolean[] = [];
    const a = s.toggleWishlisted('en', 'oil', (on) => seen.push(on));
    const b = s.toggleWishlisted('en', 'oil', (on) => seen.push(on));
    await settle();
    expect(seen).toEqual([true, false]);
    expect(calls.map((c) => c.method)).toEqual(['PUT']);
    calls[0]!.resolve(ok('oil', true, 1));
    await settle();
    calls[1]!.resolve(ok('oil', false, 0));
    expect(await a).toEqual({ code: null, on: true });
    expect(await b).toEqual({ code: null, on: false });
    expect(s.__stateForTest().slugs.has('oil')).toBe(false);
  });

  it('refuses a press when nobody is signed in, or the account cannot be found', async () => {
    uid = null;
    let s = await import('../src/lib/wishlist-store');
    expect(await s.setWishlisted('en', 'oil', true)).toBe('AUTH_REQUIRED');
    vi.resetModules();
    uid = 'uid-a';
    uidFails = true;
    s = await import('../src/lib/wishlist-store');
    expect(await s.setWishlisted('en', 'oil', true)).toBe('AUTH_REQUIRED');
    expect(s.__stateForTest().slugs.size).toBe(0);
    expect(calls).toHaveLength(0);
  });
});

describe('wishlist store on a shared device (security review 2026-12-15)', () => {
  it('a queued press is dropped when the account is reset before it is sent', async () => {
    const s = await loaded();
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    await settle();
    s.resetWishlist();
    calls[0]!.resolve(ok('oil', true, 1));
    await a;
    expect(await b).toBe('STALE_SESSION');
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('a queued press is dropped when another person signs in (also from another tab)', async () => {
    const s = await loaded();
    const a = s.setWishlisted('en', 'oil', true);
    const b = s.setWishlisted('en', 'oil', false);
    await settle();
    switchTo('uid-b');
    calls[0]!.resolve(ok('oil', true, 1));
    await a;
    expect(await b).toBe('STALE_SESSION');
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('A’s list is gone the moment B’s uid arrives, and a press for A changes nothing for B', async () => {
    const s = await loaded('oil', 'filter');
    expect(s.__stateForTest()).toMatchObject({ uid: 'uid-a' });
    switchTo('uid-b');
    // not one read in between shows A's products
    expect(s.__stateForTest()).toMatchObject({ uid: 'uid-b', ready: false });
    expect(s.__stateForTest().slugs.size).toBe(0);
    const press = s.setWishlisted('en', 'oil', false, undefined, 'uid-a');
    expect(await press).toBe('STALE_SESSION');
    await settle();
    expect(calls).toHaveLength(0);
    expect(s.__stateForTest().slugs.size).toBe(0);
  });

  it('Undo from A after the switch does nothing', async () => {
    const s = await loaded('oil');
    switchTo('uid-b');
    expect(await s.setWishlisted('en', 'oil', true, '2026-12-01T10:00:00.000Z', 'uid-a')).toBe(
      'STALE_SESSION',
    );
    await settle();
    expect(calls).toHaveLength(0);
  });

  it('an old answer after the switch never touches the new list, and says nothing', async () => {
    const s = await loaded();
    const a = s.setWishlisted('en', 'oil', true);
    await settle();
    switchTo('uid-b');
    const load = s.ensureWishlist('en');
    await settle();
    calls.find((c) => c.method === 'GET')!.resolve(listOf(3, 'filter'));
    await load;
    calls.find((c) => c.method === 'PUT')!.resolve({ ok: false, status: 500, code: 'HTTP_500' });
    expect(await a).toBe('STALE_SESSION');
    expect([...s.__stateForTest().slugs]).toEqual(['filter']);
    expect(s.__stateForTest().version).toBe(3);
  });

  it('a list read of another account replaces the account before anything is drawn', async () => {
    const s = await loaded('oil');
    uid = 'uid-b';
    const again = s.fetchWishlist('en');
    await settle();
    expect(s.__stateForTest().slugs.size).toBe(0);
    calls[0]!.resolve(listOf(2, 'filter'));
    expect(await again).toMatchObject({ ok: true, uid: 'uid-b' });
    expect([...s.__stateForTest().slugs]).toEqual(['filter']);
  });

  it('the fast double press sends the second request as soon as the first answers', async () => {
    const s = await loaded();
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

  it('one function sends every write, it names the account object, and no generation counter is left (guard)', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/lib/wishlist-store.ts', import.meta.url), 'utf8');
    expect(src.match(/method: on \? 'PUT' : 'DELETE'/g)).toHaveLength(1);
    expect(src.match(/\bmethod:/g)).toHaveLength(1);
    expect(src).toMatch(/expectUid: acct\.uid/);
    expect(src).not.toMatch(/generation/i);
  });
});
