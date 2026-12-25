/**
 * Admin → Analytics → Audience (founder 2026-12-03): IST day boundaries (00:01 and 23:59 IST), distinct visitors,
 * staff devices and staff accounts left out, new vs returning, sign-ins counted once (server row only) with the role
 * split, sign-ups, active users (live for one day, the rolling roll-up figure for 7 days), the hourly series, and the
 * three-visitor floor on page paths and named sources. Visitors who declined analytics never reach `events` (the
 * ingest refuses web events without consent; apps/api/test/events-ingest*), so they are absent here by construction.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { audienceReport, events, syncRbacCatalogue, type Tx } from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;

// 2026-11-20 17:30 IST.
const NOW = new Date('2026-11-20T12:00:00Z');
const A = randomUUID();
const B = randomUUID();
const C = randomUUID();
const E = randomUUID();
const F = randomUUID();
const STAFF = randomUUID();

async function web(anon: string, event: string, at: string, props: Record<string, unknown>) {
  await db.insert(events).values({
    id: randomUUID(),
    occurredAt: new Date(at),
    source: 'web',
    event,
    anonymousId: anon,
    sessionId: `s-${anon.slice(0, 8)}`,
    props,
    device: { kind: 'mobile' },
    consentVersion: '2026-11-14',
  });
}
async function server(userId: string, event: string, at: string, props: Record<string, unknown>) {
  await db.insert(events).values({
    id: randomUUID(),
    occurredAt: new Date(at),
    source: 'server',
    event,
    userId,
    props,
  });
}
async function userWith(role: string | null): Promise<string> {
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-${randomUUID()}`, createdAt: new Date('2026-11-20T05:00:00Z') })
    .returning();
  if (!u) throw new Error('user');
  if (role) {
    const [r] = await db
      .select()
      .from(s.roles)
      .where(sql`${s.roles.key} = ${role}`);
    if (!r) throw new Error(role);
    await db.insert(s.userRoles).values({ userId: u.id, roleId: r.id });
  }
  return u.id;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  const pv = (path: string, extra: Record<string, unknown> = {}) => ({ path, locale: 'en', ...extra });
  // A: 00:01 IST and 23:59 IST on the 20th; B: seen on the 13th, back on the 20th; F: the 20th only.
  await web(A, 'page_view', '2026-11-19T18:31:00Z', pv('/', { srcGroup: 'direct' }));
  await web(A, 'page_view', '2026-11-20T18:29:00Z', pv('/'));
  await web(B, 'page_view', '2026-11-13T06:00:00Z', pv('/'));
  await web(B, 'page_view', '2026-11-20T06:00:00Z', pv('/', { srcGroup: 'direct' }));
  await web(F, 'page_view', '2026-11-20T06:30:00Z', pv('/', { srcGroup: 'direct' }));
  // C: one visit from WhatsApp to a product page (one visitor: the path and the named source stay hidden).
  await web(
    C,
    'page_view',
    '2026-11-20T08:00:00Z',
    pv('/shop/exide-mileage', { srcGroup: 'whatsapp', refHost: 'wa.me' }),
  );
  // E: 23:59 IST on the 19th — yesterday, never today.
  await web(E, 'page_view', '2026-11-19T18:29:00Z', pv('/'));
  // A staff member's browser: staff sign-in the day before, browses on the 20th — never a visitor.
  await web(STAFF, 'auth_signin_completed', '2026-11-19T10:00:00Z', {
    method: 'password',
    actor: 'staff',
    path: '/login',
  });
  await web(STAFF, 'page_view', '2026-11-20T10:00:00Z', pv('/admin'));

  const customer = await userWith(null);
  const admin = await userWith('super_admin');
  const shop = await userWith('seller_owner');
  // Customer signs in twice (the browser copy must not count), staff and shop once each.
  await server(customer, 'auth_signin_completed', '2026-11-20T04:00:00Z', {
    method: 'password',
    deviceKind: 'mobile',
  });
  await server(customer, 'auth_signin_completed', '2026-11-20T09:00:00Z', {
    method: 'password',
    deviceKind: 'mobile',
  });
  await web(A, 'auth_signin_completed', '2026-11-20T04:00:01Z', {
    method: 'password',
    actor: 'customer',
    path: '/login',
  });
  await server(admin, 'auth_signin_completed', '2026-11-20T05:00:00Z', {
    method: 'staff_code',
    deviceKind: 'desktop',
  });
  await server(shop, 'auth_signin_completed', '2026-11-20T08:10:00Z', {
    method: 'password',
    deviceKind: 'mobile',
  });
  await server(customer, 'profile_updated', '2026-11-20T07:00:00Z', { fields: ['name'] });
  // Rolling 7-day active users for yesterday, as the nightly roll-up writes it.
  await db.execute(sql`insert into analytics_daily (period, day, metric, dim, dim_value, value)
    values ('day', '2026-11-19', 'active_users_r7', 'all', 'all', 5)`);
}, 120_000);

afterAll(async () => {
  await client.close();
});

describe('audienceReport', () => {
  it('today: IST boundaries, distinct non-staff visitors, new vs returning', async () => {
    const r = await audienceReport(t(), { range: 'today', now: NOW });
    expect(r.from).toBe('2026-11-20');
    expect(r.bucket).toBe('hour');
    expect(r.totals.visitors).toBe(4); // A, B, C, F
    expect(r.totals.pageViews).toBe(5);
    expect(r.totals.newVisitors).toBe(3); // A, C and F; B was seen on the 13th
    expect(r.totals.returningVisitors).toBe(1);
  });

  it('counts server sign-ins once, by role, plus sign-ups and live active users', async () => {
    const r = await audienceReport(t(), { range: 'today', now: NOW });
    expect(r.totals.signIns).toBe(4);
    expect(r.totals.signedInUsers).toBe(3);
    const role = (k: string) => r.signInsByRole.find((x) => x.role === k);
    expect(role('customer')).toEqual({ role: 'customer', signIns: 2, users: 1 });
    expect(role('staff')).toEqual({ role: 'staff', signIns: 1, users: 1 });
    expect(role('shop')).toEqual({ role: 'shop', signIns: 1, users: 1 });
    expect(role('workshop')?.signIns).toBe(0);
    expect(r.totals.signUps).toBe(2); // the staff account is left out
    expect(r.totals.activeUsers).toBe(2); // customer and shop; staff left out
  });

  it('hourly series in IST hours', async () => {
    const r = await audienceReport(t(), { range: 'today', now: NOW });
    expect(r.series).toHaveLength(24);
    const at = (h: number) => r.series.find((x) => x.key === String(h));
    expect(at(0)?.visitors).toBe(1); // A at 00:01 IST
    expect(at(23)?.visitors).toBe(1); // A at 23:59 IST
    expect(at(13)?.visitors).toBe(1); // C at 13:30 IST
    expect(at(9)?.signIns).toBe(1); // customer 04:00 UTC = 09:30 IST
    // New accounts per hour (Home's figures, 2026-12-25): the bars add up to the total, staff left out in both.
    expect(r.series.reduce((sum, x) => sum + x.signUps, 0)).toBe(r.totals.signUps);
    expect(r.totals.signUps).toBe(2);
  });

  it('top pages and named sources need three visitors', async () => {
    const r = await audienceReport(t(), { range: 'today', now: NOW });
    expect(r.topPages).toEqual([{ path: '/', views: 4, visitors: 3 }]);
    expect(r.sources).toEqual([{ group: 'direct', source: null, visitors: 3 }]);
  });

  it('yesterday holds the 23:59 IST visit', async () => {
    const r = await audienceReport(t(), { range: 'yesterday', now: NOW });
    expect(r.from).toBe('2026-11-19');
    expect(r.totals.visitors).toBe(1);
    expect(r.totals.signIns).toBe(0);
  });

  it('7 days: daily series, rolling active users from the roll-up', async () => {
    const r = await audienceReport(t(), { range: '7d', now: NOW });
    expect(r.from).toBe('2026-11-14');
    expect(r.bucket).toBe('day');
    expect(r.series).toHaveLength(7);
    expect(r.series.at(-1)?.key).toBe('2026-11-20');
    expect(r.series.at(-1)?.signUps).toBe(2);
    expect(r.series.reduce((sum, x) => sum + x.signUps, 0)).toBe(r.totals.signUps);
    expect(r.totals.visitors).toBe(5); // A, B, C, E, F
    expect(r.totals.newVisitors).toBe(4); // B was seen on the 13th
    expect(r.totals.activeUsers).toBe(5);
    const r30 = await audienceReport(t(), { range: '30d', now: NOW });
    expect(r30.totals.activeUsers).toBeNull(); // not rolled up yet
  });
});
