/**
 * What a quiet admin still has to show, over HTTP (founder 2026-12-25): the newest accounts on Customers, and what an empty queue
 * says about itself. Who may read what: 401 without a token, 403 without the permission or for one city only, masked numbers for
 * every role, and a number of accounts only for staff who may open them.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { QUIET_QUEUES, QuietQueueDto } from '@mechdost/shared/admin-analytics-api';
import { NewestCustomersDto } from '@mechdost/shared/admin-people-api';
import * as s from '@mechdost/db/schema';
import { eq } from '@mechdost/db/testing';
import { bearer, buildApp, FakePasswordAuthority, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const passwordAuth = new FakePasswordAuthority();
let raipur = '';
let count = 10;
type Role = Parameters<typeof grantRole>[1]['role'];

async function person(role: Role | null, cityId: string | null = null, name = 'Somebody') {
  const n = String(++count);
  const identity = {
    firebaseUid: `ql-${n}`,
    phone: `+9198555555${n}`,
    email: `ql-${n}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-quiet-000000${n}`, identity);
  const user = await ensureUser(ctx.db, identity);
  await ctx.db.update(s.users).set({ name }).where(eq(s.users.id, user.id));
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId, grantedBy: null });
  return { id: user.id, phone: identity.phone, headers: bearer(token) };
}
const get = (path: string, headers?: Record<string, string>) => ctx.app.request(path, { headers });
const codeOf = async (r: Response) => ((await r.json()) as ErrorJson).error.code;

beforeAll(async () => {
  ctx = await buildApp({ passwordAuth });
  const [city] = await ctx.db.select({ id: s.cities.id }).from(s.cities).limit(1);
  if (city) raipur = city.id;
  else {
    const [state] = await ctx.db
      .insert(s.states)
      .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
      .returning();
    const [made] = await ctx.db
      .insert(s.cities)
      .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur' })
      .returning();
    raipur = made!.id;
  }
});

describe('GET /v1/admin/customers: the newest accounts', () => {
  const path = '/v1/admin/customers';

  it('401 without a token, 403 without customers:read, SCOPE_REQUIRED for one city', async () => {
    expect((await get(path)).status).toBe(401);
    for (const role of [null, 'catalogue_manager', 'marketing'] as const) {
      const r = await get(path, (await person(role)).headers);
      expect(r.status, String(role)).toBe(403);
    }
    const city = await get(path, (await person('city_manager', raipur)).headers);
    expect(city.status).toBe(403);
    expect(await codeOf(city)).toBe('SCOPE_REQUIRED');
  });

  it('masks numbers and addresses for every role, the super admin included, and is never kept', async () => {
    const shopper = await person(null, null, 'Rekha Sahu');
    for (const role of ['super_admin', 'ops_manager', 'support_agent'] as const) {
      const staff = await person(role);
      const r = await get(path, staff.headers);
      expect(r.status, role).toBe(200);
      expect(r.headers.get('cache-control')).toBe('no-store');
      const text = await r.text();
      expect(text).not.toContain(shopper.phone.slice(-10));
      expect(text).not.toMatch(/ql-\d+@example/);
      const body = NewestCustomersDto.parse(JSON.parse(text));
      expect(body.items.find((i) => i.id === shopper.id)).toMatchObject({
        name: 'Rekha Sahu',
        ordered: false,
      });
      // Colleagues are staff, not customers.
      expect(body.items.some((i) => i.id === staff.id)).toBe(false);
    }
  });

  it('a customer page of its own still answers, and unknown words in the query are refused', async () => {
    const { headers } = await person('support_agent');
    expect((await get(`${path}?limit=2`, headers)).status).toBe(200);
    expect((await get(`${path}?limit=500`, headers)).status).toBe(400);
    expect((await get(`${path}?page=2`, headers)).status).toBe(400);
    expect((await get(`${path}?cursor=nonsense`, headers)).status).toBe(422);
    const shopper = await person(null);
    expect((await get(`${path}/${shopper.id}`, headers)).status).toBe(200);
  });

  it('shares the budget of the searches, so the whole list cannot be walked by a script', async () => {
    const { headers } = await person('ops_manager');
    let last = 200;
    for (let i = 0; i < 31 && last === 200; i++) last = (await get(`${path}?limit=1`, headers)).status;
    expect(last).toBe(429);
  });
});

describe('GET /v1/admin/overview/quiet: what an empty queue says', () => {
  const path = (queue: string) => `/v1/admin/overview/quiet?queue=${queue}`;

  it('a super admin hears about every queue', async () => {
    const { headers } = await person('super_admin');
    for (const queue of QUIET_QUEUES) {
      const r = await get(path(queue), headers);
      expect(r.status, queue).toBe(200);
      const body = QuietQueueDto.parse(await r.json());
      expect(body.queue).toBe(queue);
      expect(body.newAccounts, queue).toBeGreaterThanOrEqual(0);
    }
    expect((await get(path('coins'), headers)).status).toBe(400);
    expect((await get('/v1/admin/overview/quiet', headers)).status).toBe(400);
  });

  it('401 without a token, 403 for a queue the person may not read', async () => {
    expect((await get(path('orders'))).status).toBe(401);
    const shopper = await person(null);
    const catalogue = await person('catalogue_manager');
    for (const queue of QUIET_QUEUES) {
      expect((await get(path(queue), shopper.headers)).status, queue).toBe(403);
      // The catalogue manager moderates reviews, and reads no other queue.
      expect((await get(path(queue), catalogue.headers)).status, queue).toBe(queue === 'reviews' ? 200 : 403);
    }
  });

  it('staff of one city are not told how many accounts there are', async () => {
    const { headers } = await person('city_manager', raipur);
    const body = QuietQueueDto.parse(await (await get(path('orders'), headers)).json());
    expect(body.newAccounts).toBeNull();
  });
});
