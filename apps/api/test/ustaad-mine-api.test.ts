/**
 * My posts and Liked / Kaam ka API (founder 2026-11-30, spec 23 § 21z.8): members only (404 for a customer, 401
 * signed out), strict queries (unknown kind or type 400, extra fields 400), only the caller's own items: another
 * member never sees mine (role-leak), held and removed posts of others never appear in my reaction lists.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { eq, grantUstaadEligibilityForTest } from '@mechdost/db/testing';
import { bearer, buildApp, FakeTurnstile, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
interface Person {
  id: string;
  headers: Record<string, string>;
}
let n = 0;

async function person(role?: string): Promise<Person> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const identity = {
    firebaseUid: `ustaad-mine-api-${id}`,
    phone: `+9195300${id.padStart(5, '0')}`,
    email: `ustaad-mine-api-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-ustaad-mine-api-000${id}`, { ...identity, staff2fa: true });
  const user = await ensureUser(ctx.db, identity);
  await grantUstaadEligibilityForTest(ctx.db, user.id);
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId: null, grantedBy: null });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

const call = async (p: Person | null, method: string, path: string, payload?: unknown) => {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers: p?.headers ?? { 'content-type': 'application/json' },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    text,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};

const join = (displayName: string) => ({
  track: 'ustaad',
  specialities: ['two_wheeler'],
  displayName,
  showGarage: false,
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: 6,
  workPlace: 'shop',
  verifyMethods: [],
  consents: { ustaad_profile: true, ustaad_directory: false, ustaad_training: false, ustaad_offers: false },
  turnstileToken: 'human-token-123',
});

let customer: Person;
let ramesh: Person;
let suresh: Person;

async function member(name: string): Promise<Person> {
  const p = await person();
  const r = await call(p, 'POST', '/ustaad/join', join(name));
  expect(r.status, r.text).toBe(201);
  return p;
}

const newPost = async (p: Person, body: string) => {
  const r = await call(p, 'POST', '/ustaad/posts', {
    kind: 'text',
    body,
    idemKey: `idem-${randomUUID().slice(0, 12)}`,
  });
  expect(r.status, r.text).toBe(201);
  return r.body.id as string;
};

beforeAll(async () => {
  ctx = await buildApp({
    turnstile: new FakeTurnstile(['human-token-123']),
    env: { USTAAD_SHARE_SECRET: 'x'.repeat(40) },
  });
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const [raipur] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  if (!raipur) throw new Error('city');
  await ctx.db.insert(s.pincodes).values({ pincode: '492001', stateId: state.id, cityId: raipur.id });
  await ctx.db.insert(s.ustaadReachCities).values({ cityId: raipur.id });
  const superAdmin = await person('super_admin');
  customer = await person();
  const list = await call(superAdmin, 'GET', '/admin/ustaad/settings');
  const row = (list.body.settings as { key: string; version: number | null }[]).find(
    (r) => r.key === 'ustaad.access',
  );
  const open = await call(superAdmin, 'PUT', '/admin/ustaad/settings/ustaad.access', {
    value: 'open',
    version: row?.version ?? null,
  });
  expect(open.status, open.text).toBe(200);
  ramesh = await member('Ramesh Sahu');
  suresh = await member('Suresh Verma');
});

const ROUTES = ['/ustaad/me/posts', '/ustaad/me/reactions', '/ustaad/me/reactions?type=useful'];

describe('my lists API', () => {
  it('signed out 401; a customer who is not a member gets 404', async () => {
    for (const path of ROUTES) {
      expect((await call(null, 'GET', path)).status, path).toBe(401);
      expect((await call(customer, 'GET', path)).status, path).toBe(404);
    }
  });

  it('strict queries: unknown kind, type or extra field is 400', async () => {
    expect((await call(ramesh, 'GET', '/ustaad/me/posts?kind=story')).status).toBe(400);
    expect((await call(ramesh, 'GET', '/ustaad/me/posts?memberId=x')).status).toBe(400);
    expect((await call(ramesh, 'GET', '/ustaad/me/reactions?type=save')).status).toBe(400);
    expect((await call(ramesh, 'GET', '/ustaad/me/reactions?memberId=x')).status).toBe(400);
  });

  it('my posts are mine only; delete drops one; another member sees only their own (role-leak)', async () => {
    const a = await newPost(ramesh, 'Earth wire first, then the relay');
    const b = await newPost(ramesh, 'Second tip for the list');
    const mine = await call(ramesh, 'GET', '/ustaad/me/posts');
    expect(mine.status, mine.text).toBe(200);
    const items = mine.body.items as { id: string; status: string; canDelete: boolean }[];
    expect(items.map((i) => i.id)).toEqual([b, a]);
    expect(items.every((i) => i.status === 'live' && i.canDelete)).toBe(true);
    expect(mine.body.counts).toEqual({ post: 2, question: 0, answer: 0 });

    const theirs = await call(suresh, 'GET', '/ustaad/me/posts');
    expect(theirs.status).toBe(200);
    expect(theirs.body.items).toEqual([]);

    expect((await call(ramesh, 'DELETE', `/ustaad/posts/${a}`)).status).toBe(200);
    const after = await call(ramesh, 'GET', '/ustaad/me/posts?kind=post');
    expect((after.body.items as { id: string }[]).map((i) => i.id)).toEqual([b]);
  });

  it("liked and kaam ka list the posts I reacted to; never someone else's reactions; removed posts drop out", async () => {
    const p1 = await newPost(ramesh, 'Clutch plate wear signs');
    const p2 = await newPost(ramesh, 'Carb cleaning steps');
    expect((await call(suresh, 'POST', `/ustaad/posts/${p1}/like`)).status).toBe(200);
    expect((await call(suresh, 'POST', `/ustaad/posts/${p2}/useful`)).status).toBe(200);
    const liked = await call(suresh, 'GET', '/ustaad/me/reactions');
    expect(liked.status, liked.text).toBe(200);
    expect((liked.body.items as { id: string }[]).map((i) => i.id)).toEqual([p1]);
    const useful = await call(suresh, 'GET', '/ustaad/me/reactions?type=useful');
    expect((useful.body.items as { id: string }[]).map((i) => i.id)).toEqual([p2]);
    // Ramesh never sees Suresh's reactions.
    expect((await call(ramesh, 'GET', '/ustaad/me/reactions')).body.items).toEqual([]);
    expect((await call(ramesh, 'GET', '/ustaad/me/reactions?type=useful')).body.items).toEqual([]);
    // Removed by moderation: gone from the list; the author sees it as removed in My posts.
    await ctx.db.update(s.ustaadPosts).set({ status: 'removed' }).where(eq(s.ustaadPosts.id, p1));
    expect((await call(suresh, 'GET', '/ustaad/me/reactions')).body.items).toEqual([]);
    const mine = await call(ramesh, 'GET', '/ustaad/me/posts?kind=post');
    const row = (mine.body.items as { id: string; status: string; canDelete: boolean }[]).find(
      (i) => i.id === p1,
    );
    expect(row).toMatchObject({ status: 'removed', canDelete: false });
  });
});

describe('edit my own post (founder 2026-12-01, Q-U-MINE1)', () => {
  it('saves, shows Edited, stale is 409, foreign is 404, mass assignment is 400, signed out 401', async () => {
    const id = await newPost(ramesh, 'Original words about the earth wire');
    const loaded = await call(ramesh, 'GET', `/ustaad/me/posts/${id}`);
    expect(loaded.status, loaded.text).toBe(200);
    const version = loaded.body.version as number;
    expect((await call(suresh, 'GET', `/ustaad/me/posts/${id}`)).status).toBe(404);
    const patch = (who: Person | null, payload: unknown) =>
      call(who, 'PATCH', `/ustaad/me/posts/${id}`, payload);
    expect((await patch(suresh, { kind: 'post', version, body: 'Hijack' })).status).toBe(404);
    for (const extra of [{ status: 'removed' }, { authorId: randomUUID() }])
      expect((await patch(ramesh, { kind: 'post', version, body: 'x', ...extra })).status).toBe(400);
    const saved = await patch(ramesh, { kind: 'post', version, body: 'Earth wire first, then the relay' });
    expect(saved.status, saved.text).toBe(200);
    const detail = await call(ramesh, 'GET', `/ustaad/posts/${id}`);
    expect(detail.body).toMatchObject({ body: 'Earth wire first, then the relay' });
    expect(detail.body.editedAt).toBeTypeOf('string');
    const stale = await patch(ramesh, { kind: 'post', version, body: 'Late' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('USTAAD_EDIT_STALE');
    expect((await patch(customer, { kind: 'post', version, body: 'x' })).status).toBe(404);
    expect((await patch(null, { kind: 'post', version, body: 'x' })).status).toBe(401);
  });
});
