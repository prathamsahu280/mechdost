/**
 * `GET /v1/admin/search` (usability stage 3): each kind of record is answered exactly to who may open that screen (asked
 * of the screen's own API, for every staff role), nobody else gets anything, the typed text reaches no log and no audit
 * row, and the search has its own budget of 30 a minute.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole, syncRbacCatalogue } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { AdminSearchResult, type AdminSearchKind } from '@mechdost/shared/admin-search-api';
import { ROLES, type RoleKey } from '@mechdost/shared/rbac';
import { setLogSink } from '../src/logger';
import { RATE_RULES } from '../src/middleware/rate-limit';
import { bearer, buildApp } from './helpers';

/** The API of the screen each kind opens: who passes it is who may find the kind. */
const SCREEN_OF: Record<AdminSearchKind, string> = {
  orders: '/v1/admin/orders',
  requests: '/v1/admin/service-requests',
  tickets: '/v1/admin/support/tickets',
  customers: '/v1/admin/customers/search?q=asha',
  products: '/v1/admin/catalogue/products',
  shops: '/v1/admin/shops',
  workshops: '/v1/admin/workshops',
};
const STAFF_ROLES = (Object.keys(ROLES) as RoleKey[]).filter((r) => ROLES[r].staff);
const CITY_SCOPED = (role: RoleKey) => ROLES[role].scope === 'city';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let cityId = '';
let n = 0;
const lines: string[] = [];

async function signIn(role: RoleKey | null) {
  n += 1;
  const uid = `search-${role ?? 'nobody'}-${randomUUID().slice(0, 8)}`;
  const identity = {
    firebaseUid: uid,
    phone: `+9196${String(40_000_000 + n).slice(-8)}`,
    email: `${uid}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-record-search-${uid}`, identity);
  const user = await ensureUser(ctx.db, identity);
  if (role)
    await grantRole(ctx.db, {
      userId: user.id,
      role,
      cityId: CITY_SCOPED(role) ? cityId : null,
      grantedBy: null,
    });
  return bearer(token);
}

const get = (path: string, headers: Record<string, string>) => ctx.app.request(path, { headers });
const search = (q: string, headers: Record<string, string>) =>
  get(`/v1/admin/search?q=${encodeURIComponent(q)}`, headers);

beforeAll(async () => {
  ctx = await buildApp();
  await syncRbacCatalogue(ctx.db);
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [city] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  cityId = city!.id;
  await ctx.db
    .insert(s.users)
    .values({ firebaseUid: 'search-asha', name: 'Asha Verma', phone: '+919876500001' });
  setLogSink((line) => lines.push(typeof line === 'string' ? line : JSON.stringify(line)));
}, 120_000);

describe('who finds what', () => {
  it('a kind is answered exactly when the person passes the API of its screen', async () => {
    const drift: string[] = [];
    for (const role of STAFF_ROLES) {
      const headers = await signIn(role);
      const may: string[] = [];
      for (const [kind, path] of Object.entries(SCREEN_OF)) {
        const city = CITY_SCOPED(role) && kind === 'workshops' ? '?city=RPR' : '';
        const res = await get(`${path}${city}`, headers);
        if (![401, 403, 404].includes(res.status)) may.push(kind);
      }
      const res = await search('asha verma', headers);
      const found =
        res.status === 200 ? AdminSearchResult.parse(await res.json()).groups.map((g) => g.kind) : [];
      if (res.status !== (may.length > 0 ? 200 : 403)) drift.push(`${role}: status ${String(res.status)}`);
      if (found.join() !== may.join()) drift.push(`${role}: screens ${may.join()} · search ${found.join()}`);
    }
    expect(drift).toEqual([]);
  });

  it('nothing for a signed-in person without a staff role, a shop, or nobody', async () => {
    expect((await search('asha', await signIn(null))).status).toBe(403);
    expect((await ctx.app.request('/v1/admin/search?q=asha')).status).toBe(401);
  });
});

describe('the answer and what is typed', () => {
  it('is never stored by a browser and masks the number', async () => {
    const res = await search('98765 00001', await signIn('super_admin'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const text = await res.text();
    expect(text).toContain('••••••0001');
    expect(text).not.toContain('9876500001');
  });

  it('asks nothing for fewer than three or more than eighty characters, or another parameter', async () => {
    const headers = await signIn('super_admin');
    for (const q of ['ab', '  ab  ', 'x'.repeat(81)]) expect((await search(q, headers)).status, q).toBe(400);
    expect((await get('/v1/admin/search?q=asha&city=RPR', headers)).status).toBe(400);
  });

  it('puts the typed text into no log line and writes no audit row', async () => {
    const headers = await signIn('super_admin');
    const before = (await ctx.db.select().from(s.auditLog)).length;
    lines.length = 0;
    expect((await search('98765 00001', headers)).status).toBe(200);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toMatch(/98765|00001/u);
    expect((await ctx.db.select().from(s.auditLog)).length).toBe(before);
  });

  it('has its own budget, equal to the other staff searches', async () => {
    const headers = await signIn('super_admin');
    expect(RATE_RULES.adminRecordSearch).toMatchObject({ limit: 30, windowSeconds: 60 });
    expect(RATE_RULES.adminRecordSearch.name).not.toBe(RATE_RULES.adminSearch.name);
    for (let i = 0; i < 30; i++) expect((await search('asha', headers)).status).toBe(200);
    expect((await search('asha', headers)).status).toBe(429);
    // The customer search keeps its own budget.
    expect((await get('/v1/admin/customers/search?q=asha', headers)).status).toBe(200);
  });
});
