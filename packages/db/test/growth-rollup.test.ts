/**
 * Growth roll-up and report (founder 2026-12-01): IST day boundaries (00:01 IST is that day, 23:59 IST too), distinct
 * visitors, new vs returning (30-day lookback), sessions split after 30 minutes, bounce, funnel and checkout time,
 * staff visitors and staff accounts excluded, sign-ups and active users, D7 visitor retention on the cohort day, the
 * report's exact 7-day uniques and stickiness, and an idempotent re-run.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import {
  events,
  growthDaysToRoll,
  growthReport,
  rollupGrowth,
  rollupGrowthDay,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import { rowsOf } from '../src/repo/sql-rows';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;

const D = '2026-11-20';
const A = randomUUID();
const B = randomUUID();
const C = randomUUID();
const STAFF = randomUUID();

async function web(
  anon: string,
  event: string,
  at: string,
  props: Record<string, unknown>,
  opts: { sid?: string; kind?: string } = {},
) {
  await db.insert(events).values({
    id: randomUUID(),
    occurredAt: new Date(at),
    source: 'web',
    event,
    anonymousId: anon,
    sessionId: opts.sid ?? `s-${anon.slice(0, 8)}`,
    props,
    device: { kind: opts.kind ?? 'mobile' },
    consentVersion: '2026-11-14',
  });
}

async function value(day: string, metric: string, dim = 'all', dimValue = 'all'): Promise<number | null> {
  const [r] = rowsOf<{ value: unknown }>(
    await db.execute(sql`select value from analytics_daily
      where period = 'day' and day = ${day}::date and metric = ${metric} and dim = ${dim} and dim_value = ${dimValue}`),
  );
  return r ? Number(r.value) : null;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  const pv = (path: string, extra: Record<string, unknown> = {}) => ({ path, locale: 'en', ...extra });
  // A: 00:01 IST and 23:59 IST on D (UTC 18:31 the day before / 18:29 on D): two sessions, both single-page bounces.
  await web(A, 'page_view', '2026-11-19T18:31:00Z', pv('/'));
  await web(A, 'page_view', '2026-11-20T18:29:00Z', pv('/'));
  // B: first seen 7 days earlier (new then), back on D: a returning visitor and D7 retention of the 13th's cohort.
  await web(B, 'page_view', '2026-11-13T06:00:00Z', pv('/'));
  await web(B, 'page_view', '2026-11-20T06:00:00Z', pv('/'));
  // C: from WhatsApp on a desktop, buys: product view, cart, checkout and purchase 60 s later; 42 engaged seconds.
  const c = { kind: 'desktop' };
  await web(C, 'page_view', '2026-11-20T08:00:00Z', pv('/shop/exide-mileage', { srcGroup: 'whatsapp' }), c);
  await web(C, 'add_to_cart', '2026-11-20T08:01:00Z', { slug: 'exide-mileage', qty: 1 }, c);
  await web(C, 'begin_checkout', '2026-11-20T08:02:00Z', { items: 1 }, c);
  await web(C, 'purchase_submitted', '2026-11-20T08:03:00Z', { method: 'cod' }, c);
  await web(
    C,
    'page_engaged',
    '2026-11-20T08:03:30Z',
    { path: '/shop/exide-mileage', section: 'shop', seconds: 42 },
    c,
  );
  // A staff member's browser: signed in as staff the day before, browses on D — never a visitor.
  await web(STAFF, 'auth_signin_completed', '2026-11-19T10:00:00Z', {
    method: 'password',
    actor: 'staff',
    path: '/login',
  });
  await web(STAFF, 'page_view', '2026-11-20T10:00:00Z', pv('/admin'));

  // Accounts: one customer and one staff account created on D; the customer acts on D.
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-${randomUUID()}`, createdAt: new Date('2026-11-20T05:00:00Z') })
    .returning();
  const [staff] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-${randomUUID()}`, createdAt: new Date('2026-11-20T05:00:00Z') })
    .returning();
  if (!u || !staff) throw new Error('users');
  const [role] = await db
    .select()
    .from(s.roles)
    .where(sql`${s.roles.key} = 'super_admin'`);
  if (!role) throw new Error('role');
  await db.insert(s.userRoles).values({ userId: staff.id, roleId: role.id });
  for (const userId of [u.id, staff.id])
    await db.insert(events).values({
      id: randomUUID(),
      occurredAt: new Date('2026-11-20T07:00:00Z'),
      source: 'server',
      event: 'profile_updated',
      userId,
      props: { fields: ['name'] },
    });

  await rollupGrowthDay(t(), '2026-11-13');
  await rollupGrowthDay(t(), '2026-11-19');
  await rollupGrowthDay(t(), D);
}, 120_000);

afterAll(async () => {
  await client.close();
});

describe('rollupGrowthDay', () => {
  it('buckets by IST day and counts distinct, non-staff visitors', async () => {
    expect(await value(D, 'visitors')).toBe(3);
    expect(await value('2026-11-19', 'visitors')).toBe(0);
    expect(await value(D, 'new_visitors')).toBe(2);
    expect(await value(D, 'visitors_r7')).toBe(3);
    expect(await value('2026-11-13', 'new_visitors')).toBe(1);
  });

  it('writes D7 retention on the cohort day', async () => {
    expect(await value('2026-11-13', 'cohort_visitors')).toBe(1);
    expect(await value('2026-11-13', 'ret_visitors_d7')).toBe(1);
    expect(await value('2026-11-19', 'ret_visitors_d1')).toBe(0);
  });

  it('splits sessions after 30 minutes and counts bounces, devices and sources', async () => {
    expect(await value(D, 'sessions')).toBe(4);
    expect(await value(D, 'bounces')).toBe(3);
    expect(await value(D, 'page_views')).toBe(4);
    expect(await value(D, 'visitors', 'device', 'desktop')).toBe(1);
    expect(await value(D, 'visitors', 'device', 'mobile')).toBe(2);
    expect(await value(D, 'visitors', 'source', 'whatsapp')).toBe(1);
    expect(await value(D, 'visitors', 'source', 'direct')).toBe(2);
  });

  it('builds the shopping funnel and the checkout time', async () => {
    expect(await value(D, 'f_visit')).toBe(3);
    expect(await value(D, 'f_product_view')).toBe(1);
    expect(await value(D, 'f_cart')).toBe(1);
    expect(await value(D, 'f_orders')).toBe(1);
    expect(await value(D, 'f_cart', 'device', 'desktop')).toBe(1);
    expect(await value(D, 'checkout_seconds_p50')).toBe(60);
    expect(await value(D, 'engaged_seconds_p50', 'section', 'shop')).toBe(42);
  });

  it('counts sign-ups and active users without staff accounts', async () => {
    expect(await value(D, 'signups')).toBe(1);
    expect(await value(D, 'active_users')).toBe(1);
  });

  it('is idempotent and marks the day done', async () => {
    const before = rowsOf<{ n: unknown }>(
      await db.execute(sql`select count(*)::int as n from analytics_daily`),
    );
    await rollupGrowthDay(t(), D);
    const after = rowsOf<{ n: unknown }>(
      await db.execute(sql`select count(*)::int as n from analytics_daily`),
    );
    expect(after[0]?.n).toBe(before[0]?.n);
    expect(await value(D, 'rollup_done')).toBe(1);
  });

  it('catches up only missing days of the last week', async () => {
    const days = await growthDaysToRoll(t(), new Date('2026-11-21T00:00:00Z')); // 05:30 IST on the 21st
    expect(days).not.toContain(D);
    expect(days).not.toContain('2026-11-19');
    expect(days[0]).toBe('2026-11-14');
    expect(await rollupGrowth(t(), new Date('2026-11-21T00:00:00Z'))).toEqual(days);
  });
});

describe('growthReport', () => {
  it('reads roll-ups only: exact 7-day uniques, conversion, stickiness, funnel worst step', async () => {
    const g = await growthReport(t(), {
      range: { fromDate: '2026-11-14', toDate: D, days: 7 },
      granularity: 'day',
      now: new Date('2026-11-21T00:00:00Z'),
    });
    expect(g.includesToday).toBe(false);
    expect(g.rolledUpTo).toBe(D);
    expect(g.tiles.visitors).toBe(3);
    expect(g.tiles.visitorsExact).toBe(true);
    expect(g.tiles.signups).toBe(1);
    expect(g.tiles.conversionBp).toBe(3333);
    expect(g.tiles.mau).toBe(3);
    // Daily visitors over 7 days: 3 on one day → average 0.43; ÷ MAU 3 = 14.3 %.
    expect(g.tiles.stickinessBp).toBe(1429);
    expect(g.series).toHaveLength(7);
    expect(g.funnels.shopping.steps.map((x) => x.count)).toEqual([3, 1, 1, 1, 1]);
    expect(g.funnels.shopping.worst).toBe('product_view');
    expect(g.breakdowns.source[0]).toEqual({ key: 'direct', visitors: 2, sessions: 3 });
    const week = g.cohorts.find((c) => c.week === '2026-11-09');
    expect(week?.visitors.size).toBe(1);
    expect(week?.visitors.d7).toBe(10_000);
  });

  it('groups by week with exact weekly uniques', async () => {
    const g = await growthReport(t(), {
      range: { fromDate: '2026-11-14', toDate: D, days: 7 },
      granularity: 'week',
      now: new Date('2026-11-21T00:00:00Z'),
    });
    expect(g.series.map((p) => p.period)).toEqual(['2026-11-09', '2026-11-16']);
    expect(g.series[1]?.visitors).toBe(3);
  });
});
