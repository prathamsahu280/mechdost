/**
 * Admin → Analytics → Links (founder 2026-12-24): what each tagged link brought. A link is all four tags together, an empty medium
 * included; orders, their value and the goals are real rows, whatever the browser claims; rare unknown tags are one row; staff
 * devices are left out; days are Indian days.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { LinksReportDto, type LinksReport } from '@mechdost/shared/admin-links-api';
import { resolveAnalyticsRange } from '@mechdost/shared/analytics-range';
import * as s from '../src/schema';
import { linksReport, syncRbacCatalogue } from '../src/repo';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
let shop: string;
let n = 0;

const NOW = new Date('2026-12-30T06:00:00Z');
const DAY = '2026-12-26';
/** An Indian clock time on the day under test. */
const ist = (time: string, day = DAY) => new Date(`${day}T${time}:00+05:30`).toISOString();

async function report(from = DAY, to = DAY): Promise<LinksReport> {
  const range = resolveAnalyticsRange({ from, to }, NOW);
  if (!range.ok) throw new Error(range.code);
  // Never an answer the screen would refuse.
  return LinksReportDto.parse(await linksReport(db, { range }));
}
const find = (r: LinksReport, source: string, medium: string, campaign: string, content = '') =>
  r.links.find(
    (l) => l.source === source && l.medium === medium && l.campaign === campaign && l.content === content,
  );

async function web(
  anon: string,
  event: string,
  at: string,
  props: Record<string, unknown>,
  sid = `s-${anon}`,
) {
  await db.execute(sql`insert into events (occurred_at, source, event, anonymous_id, session_id, props)
    values (${at}::timestamptz, 'web', ${event}, ${anon}, ${sid}, ${JSON.stringify(props)}::jsonb)`);
}
type Tags = readonly [source: string, medium?: string, campaign?: string, content?: string];
const given = (o: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v));
const utm = ([source, medium, campaign, content]: Tags) =>
  given({ utmSource: source, utmMedium: medium, utmCampaign: campaign, utmContent: content });
const ft = ([source, medium, campaign, content]: Tags) =>
  given({ ftSource: source, ftMedium: medium, ftCampaign: campaign, ftContent: content });
const visit = (anon: string, tags: Tags, at = ist('12:00'), sid?: string) =>
  web(anon, 'page_view', at, { path: '/', locale: 'en', srcGroup: 'campaign', ...utm(tags) }, sid);
const bought = (anon: string, code: string, tags: Tags, at = ist('12:30'), valuePaise = 1) =>
  web(anon, 'purchase_submitted', at, {
    code,
    valuePaise,
    demo: false,
    businessPurchase: false,
    ...ft(tags),
  });

/** A checkout with one part per entry of `parts`; returns its public code. */
async function order(input: {
  at?: string;
  method?: 'cod' | 'online';
  payment?: string;
  parts?: { status: string; paise: number }[];
  quote?: { id: string; offer: string };
  city?: string;
}): Promise<string> {
  n += 1;
  const parts = input.parts ?? [{ status: 'placed', paise: 50_000 }];
  const code = `MD-RPR-2026-KK${String(n).padStart(4, '0')}`;
  const total = parts.reduce((sum, p) => sum + p.paise, 0);
  const at = new Date(input.at ?? ist('12:29'));
  const [g] = await db
    .insert(s.orderGroups)
    .values({
      code,
      userId: f.customer,
      cityId: input.city ?? f.raipur,
      paymentMethod: input.method ?? 'cod',
      paymentStatus: input.payment ?? 'cod_pending',
      subtotalPaise: total,
      totalPaise: total,
      idempotencyKey: `links-order-${String(n).padStart(10, '0')}`,
      createdAt: at,
      quoteId: input.quote?.id ?? null,
      quoteOfferId: input.quote?.offer ?? null,
    })
    .returning();
  for (const [i, p] of parts.entries())
    await db.insert(s.orders).values({
      groupId: g!.id,
      subNo: i + 1,
      code: `${code}-${String(i + 1)}`,
      userId: f.customer,
      cityId: input.city ?? f.raipur,
      status: p.status,
      shopId: p.status === 'delivered' ? shop : null,
      shippingAddress: { line1: 'Sarona', pincode: '492001' },
      pincode: '492001',
      subtotalPaise: p.paise,
      totalPaise: p.paise,
      placedAt: at,
      statusReasonCode: p.status === 'cancelled' ? 'changed_mind' : null,
    });
  return code;
}

const BATTERY: Tags = ['poster', 'qr', 'battery'];
const QR_MECHANIC: Tags = ['qr', undefined, 'mechanic'];
const POSTER_MECHANIC: Tags = ['poster', 'qr', 'mechanic'];

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(db);
  f = await seedServiceFixture(db);
  const [state] = await db.select().from(s.states).limit(1);
  const [row] = await db
    .insert(s.shops)
    .values({
      name: 'Sharma Auto Parts',
      nameHi: 'शर्मा ऑटो पार्ट्स',
      phone: '+919800000000',
      addressLine: 'Raipur',
      pincode: '492001',
      cityId: f.raipur,
      stateId: state!.id,
      location: { lng: 81.641, lat: 21.227 },
      status: 'approved',
    })
    .returning();
  shop = row!.id;
}, 120_000);
afterAll(async () => {
  await client.close();
});

/** Each test has its own day, so none sees another's rows. */
describe('visits and visitors', () => {
  it('a link is its four tags together: the mechanic QR code and poster 4 are two rows, both with their name', async () => {
    const d = '2026-12-01';
    await visit('m1', QR_MECHANIC, ist('10:00', d));
    await visit('m2', QR_MECHANIC, ist('10:00', d));
    await visit('m2', QR_MECHANIC, ist('18:00', d), 'another-tab');
    await visit('m3', POSTER_MECHANIC, ist('10:00', d));
    const r = await report(d, d);
    expect(find(r, 'qr', '', 'mechanic')).toMatchObject({
      visits: 3,
      visitors: 2,
      group: 'given',
      name: { en: 'QR code: mechanic sign-up' },
    });
    expect(find(r, 'poster', 'qr', 'mechanic')).toMatchObject({
      visits: 1,
      visitors: 1,
      name: { en: 'Poster 4: garage stock' },
    });
    expect(r.links.map((l) => l.visits)).toEqual([3, 1]);
    expect(r.other).toBeNull();
  });

  it('puts a visit at 00:01 and at 23:59 Indian time on that day', async () => {
    const d = '2026-12-02';
    await visit('late', BATTERY, ist('23:59', '2026-12-01'));
    await visit('first', BATTERY, ist('00:01', d));
    await visit('last', BATTERY, ist('23:59', d));
    await visit('next', BATTERY, ist('00:01', '2026-12-03'));
    expect(find(await report(d, d), 'poster', 'qr', 'battery')).toMatchObject({ visits: 2, visitors: 2 });
  });

  it('leaves staff devices out, also when the staff sign-in was weeks earlier', async () => {
    const d = '2026-12-04';
    await web('staff-phone', 'auth_signin_completed', ist('10:00', '2026-11-05'), {
      method: 'password',
      actor: 'staff',
      path: '/login',
    });
    await visit('staff-phone', BATTERY, ist('10:00', d));
    await web('staff-phone', 'auth_signup_completed', ist('10:05', d), { path: '/login', ...ft(BATTERY) });
    await visit('customer-phone', BATTERY, ist('10:00', d));
    expect(find(await report(d, d), 'poster', 'qr', 'battery')).toMatchObject({
      visits: 1,
      visitors: 1,
      signUps: 0,
    });
  });

  it('a page view without a tag is no link', async () => {
    const d = '2026-12-05';
    await web('direct', 'page_view', ist('10:00', d), { path: '/', locale: 'en', srcGroup: 'direct' });
    const r = await report(d, d);
    expect(r.links).toEqual([]);
    expect(r.other).toBeNull();
  });
});

describe('unknown tags', () => {
  it('fewer than 3 visitors: one row together, with distinct visitors, and nothing gets lost', async () => {
    const d = '2026-12-06';
    // `rare_a` and `rare_b` share a visitor; `diwali` has three.
    await visit('u1', ['rare_a'], ist('10:00', d), 't1');
    await visit('u1', ['rare_b'], ist('11:00', d), 't2');
    await visit('u2', ['rare_b'], ist('11:00', d));
    await web('u2', 'auth_signup_completed', ist('11:05', d), { path: '/login', ...ft(['rare_b']) });
    for (const who of ['u3', 'u4', 'u5']) await visit(who, ['instagram', 'story', 'diwali'], ist('12:00', d));
    await visit('u6', BATTERY, ist('12:00', d));
    const r = await report(d, d);
    expect(r.links.map((l) => [l.source, l.campaign, l.name === null])).toEqual([
      ['instagram', 'diwali', true],
      ['poster', 'battery', false],
    ]);
    expect(find(r, 'instagram', 'story', 'diwali')?.group).toBe('given');
    expect(r.other).toMatchObject({ tags: 2, visits: 3, visitors: 2, signUps: 1, orders: 0 });
    expect(JSON.stringify(r)).not.toContain('rare_');
    const visits = r.links.reduce((sum, l) => sum + l.visits, 0) + (r.other?.visits ?? 0);
    expect(visits).toBe(7);
  });

  it('never shows a tag with a phone number in it, however many visitors it has (rows from before the API refused them)', async () => {
    const d = '2026-12-23';
    for (const who of ['p1', 'p2', 'p3', 'p4'])
      await visit(who, ['flyer', undefined, 'call-9876543210'], ist('10:00', d));
    const r = await report(d, d);
    expect(r.links).toEqual([]);
    expect(r.other).toMatchObject({ tags: 1, visits: 4, visitors: 4 });
  });

  it('nor a number split by a dash, a dot or an underscore: such a row is one of the rest, and the report still answers', async () => {
    const d = '2026-12-24';
    const numbers = ['98765-43210', '987.654.3210', '98765_43210', 'call-98765-43210', '98765--43210'];
    for (const [i, campaign] of numbers.entries())
      for (const who of ['s1', 's2', 's3'])
        await visit(`${who}-${String(i)}`, ['flyer', undefined, campaign], ist('10:00', d));
    for (const who of ['t1', 't2', 't3'])
      await visit(who, ['flyer', undefined, '2026-12-25'], ist('10:00', d));
    const r = await report(d, d);
    expect(r.links.map((l) => l.campaign)).toEqual(['2026-12-25']);
    expect(r.other).toMatchObject({ tags: 5, visits: 15, visitors: 15 });
    expect(JSON.stringify(r)).not.toMatch(/43210/u);
  });

  it('names at most forty of them, however many somebody invents', async () => {
    const d = '2026-12-22';
    await db.execute(sql`insert into events (occurred_at, source, event, anonymous_id, session_id, props)
      select ${ist('10:00', d)}::timestamptz, 'web', 'page_view', 'spam-' || t || '-' || v, 'spam-' || t || '-' || v,
        jsonb_build_object('path', '/', 'locale', 'en', 'utmSource', 'invented' || t)
      from generate_series(1, 45) t, generate_series(1, 3) v`);
    const r = await report(d, d);
    expect(r.links).toHaveLength(40);
    expect(r.other).toMatchObject({ tags: 5, visits: 15, visitors: 15 });
  });

  it('a message of our own that has no name yet stands with our messages', async () => {
    const d = '2026-12-07';
    for (const who of ['e1', 'e2', 'e3'])
      await visit(who, ['email', 'notification', 'new_one'], ist('10:00', d));
    expect(find(await report(d, d), 'email', 'notification', 'new_one')).toMatchObject({
      group: 'own',
      name: null,
    });
  });
});

describe('orders and their value', () => {
  it('cash and paid online count once each, with the value of the real order, not the one the browser sent', async () => {
    const d = '2026-12-08';
    const cash = await order({ at: ist('12:00', d) });
    const online = await order({
      at: ist('12:10', d),
      method: 'online',
      payment: 'paid',
      parts: [{ status: 'placed', paise: 70_000 }],
    });
    await bought('b1', cash, BATTERY, ist('12:00', d), 99_999_999);
    await bought('b2', online, BATTERY, ist('12:12', d), 5);
    // The same order told twice, by another link the second time: the first one keeps it.
    await bought('b2', online, POSTER_MECHANIC, ist('12:30', d), 5);
    const r = await report(d, d);
    expect(find(r, 'poster', 'qr', 'battery')).toMatchObject({ orders: 2, orderPaise: 120_000 });
    expect(find(r, 'poster', 'qr', 'mechanic')?.orders ?? 0).toBe(0);
    expect(r.totals).toMatchObject({ orders: 2, orderPaise: 120_000 });
  });

  it('a link without a medium gets its order and its sign-up (an empty tag is a value)', async () => {
    const d = '2026-12-09';
    await bought('b3', await order({ at: ist('12:00', d) }), QR_MECHANIC, ist('12:01', d));
    await web('b3', 'auth_signup_completed', ist('11:50', d), { path: '/login', ...ft(QR_MECHANIC) });
    expect(find(await report(d, d), 'qr', '', 'mechanic')).toMatchObject({
      visits: 0,
      signUps: 1,
      orders: 1,
      orderPaise: 50_000,
    });
  });

  it('unpaid, expired, cancelled and made-up orders add nothing, to a link or to the total', async () => {
    const d = '2026-12-10';
    const none = [
      await order({ at: ist('12:00', d), method: 'online', payment: 'created' }),
      await order({ at: ist('12:00', d), method: 'online', payment: 'expired' }),
      await order({ at: ist('12:00', d), parts: [{ status: 'cancelled', paise: 50_000 }] }),
      'MD-RPR-2026-FAKE99',
    ];
    for (const code of none) await bought(`x-${code}`, code, BATTERY, ist('12:05', d), 10_000_000);
    const r = await report(d, d);
    expect(find(r, 'poster', 'qr', 'battery')?.orders ?? 0).toBe(0);
    expect(r.totals).toMatchObject({ orders: 0, orderPaise: 0 });
  });

  it('of an order with a cancelled part only the rest counts', async () => {
    const d = '2026-12-11';
    const code = await order({
      at: ist('12:00', d),
      parts: [
        { status: 'cancelled', paise: 30_000 },
        { status: 'delivered', paise: 20_000 },
      ],
    });
    await bought('b4', code, BATTERY, ist('12:01', d));
    expect(find(await report(d, d), 'poster', 'qr', 'battery')).toMatchObject({
      orders: 1,
      orderPaise: 20_000,
    });
  });

  it('an order belongs to the day it was placed, also when the payment was confirmed after midnight', async () => {
    const d = '2026-12-12';
    const code = await order({ at: ist('23:55', d), method: 'online', payment: 'paid' });
    await bought('b5', code, BATTERY, ist('00:05', '2026-12-13'));
    expect(find(await report(d, d), 'poster', 'qr', 'battery')?.orders).toBe(1);
    expect((await report('2026-12-13', '2026-12-13')).links).toEqual([]);
  });

  it('an order from an accepted bulk price request belongs to the link of the request', async () => {
    const d = '2026-12-14';
    const [q] = await db
      .insert(s.quoteRequests)
      .values({
        code: 'QT-RPR-2026-KK0001',
        userId: f.customer,
        cityId: f.raipur,
        pincode: '492001',
        shippingAddress: { line1: 'Sarona', pincode: '492001' },
        status: 'negotiating',
        offerVersion: 1,
        units: 4,
        expiresAt: new Date(ist('12:00', '2027-01-20')),
        idempotencyKey: 'links-quote-idem-key-1',
        requestHash: 'h',
        createdAt: new Date(ist('12:00', d)),
      })
      .returning();
    const [offer] = await db
      .insert(s.quoteOffers)
      .values({
        quoteId: q!.id,
        offerVersion: 1,
        lines: [{ sku: 'X', qty: 4, unitPaise: 20_000 }],
        subtotalPaise: 80_000,
        deliveryPaise: 0,
        totalPaise: 80_000,
        validUntil: new Date(ist('12:00', '2027-01-20')),
        createdAt: new Date(ist('12:00', d)),
      })
      .returning();
    const QUOTE: Tags = ['qr', undefined, 'quote'];
    await web('garage-1', 'goal_reached', ist('12:01', d), {
      goal: 'bulk_price',
      code: q!.code,
      ...ft(QUOTE),
    });
    await order({
      at: ist('16:00', '2026-12-16'),
      parts: [{ status: 'placed', paise: 80_000 }],
      quote: { id: q!.id, offer: offer!.id },
    });
    expect(find(await report(d, d), 'qr', '', 'quote')).toMatchObject({
      orders: 0,
      goals: { bulk_price: 1 },
    });
    // Two days later the order counts for the same link; the request itself stays on its own day.
    expect(find(await report('2026-12-16', '2026-12-16'), 'qr', '', 'quote')).toMatchObject({
      orders: 1,
      orderPaise: 80_000,
      goals: { bulk_price: 0 },
    });
  });
});

describe('the other goals', () => {
  const d = '2026-12-18';
  const at = new Date(ist('12:00', d));
  const application = (code: string, kind: 'mechanic' | 'garage' | 'seller') => ({
    code,
    kind,
    name: 'Asha Verma',
    phone: `+9198111${String(10_000 + (n += 1))}`,
    pincode: '492001',
    details: 'Two-wheelers, ten years',
    consentAt: at,
    createdAt: at,
    ...(kind === 'seller'
      ? {
          gstStatus: 'registered',
          addressLine: 'Sarona, Raipur',
          location: { lng: 81.63, lat: 21.22 },
          locationSource: 'pin',
        }
      : {}),
  });

  it('count when the thing really exists: once each, for the first link that brought it', async () => {
    await db
      .insert(s.partnerApplications)
      .values([
        application('PA-RPR-2026-KK0001', 'mechanic'),
        application('PA-RPR-2026-KK0002', 'garage'),
        application('PA-RPR-2026-KK0003', 'seller'),
      ]);
    const workshop = await addWorkshop(db, f);
    await db.insert(s.serviceRequests).values({
      code: 'SR-RPR-2026-KK0001',
      userId: f.customer,
      cityId: f.raipur,
      workshopId: workshop.id,
      routingMode: 'chosen',
      vehicleType: '2W',
      vehicleText: 'Honda Activa 6G',
      vehicleKey: 'honda activa 6g',
      services: [],
      pincode: '492001',
      preferredDate: '2026-12-20',
      preferredSlot: 'morning',
      idempotencyKey: 'links-service-00000001',
      createdAt: at,
    });
    const roadside = {
      cityId: f.raipur,
      vehicleType: '2W',
      fuel: 'petrol',
      location: { lng: 81.63, lat: 21.22 },
      pincode: '492001',
      advancePaise: 20_000,
      createdAt: at,
    };
    await db.insert(s.rsaRequests).values([
      {
        ...roadside,
        code: 'RSA-RPR-2026-KK0001',
        userId: f.customer,
        status: 'requested',
        advancePaidAt: at,
      },
      { ...roadside, code: 'RSA-RPR-2026-KK0002', userId: f.other },
    ]);
    const goal = (who: string, name: string, code: string, tags: Tags, time = '12:01') =>
      web(who, 'goal_reached', ist(time, d), { goal: name, code, ...ft(tags) });
    await goal('g1', 'mechanic_application', 'PA-RPR-2026-KK0001', QR_MECHANIC);
    await goal('g1', 'mechanic_application', 'PA-RPR-2026-KK0001', BATTERY, '12:30');
    await goal('g2', 'workshop_application', 'PA-RPR-2026-KK0002', QR_MECHANIC);
    await goal('g3', 'shop_application', 'PA-RPR-2026-KK0003', QR_MECHANIC);
    await goal('g4', 'roadside', 'RSA-RPR-2026-KK0001', QR_MECHANIC);
    await web('g5', 'booking_confirmed', ist('12:01', d), {
      code: 'SR-RPR-2026-KK0001',
      workshop: workshop.slug,
      demo: false,
      ...ft(QR_MECHANIC),
    });
    // Made up, of another kind, or never paid for: none of them counts.
    await goal('g6', 'mechanic_application', 'PA-RPR-2026-NNNE99', QR_MECHANIC);
    await goal('g6', 'mechanic_application', 'PA-RPR-2026-KK0002', QR_MECHANIC);
    await goal('g7', 'roadside', 'RSA-RPR-2026-KK0002', QR_MECHANIC);
    const r = await report(d, d);
    expect(find(r, 'qr', '', 'mechanic')?.goals).toEqual({
      mechanic_application: 1,
      workshop_application: 1,
      shop_application: 1,
      bulk_price: 0,
      workshop_booking: 1,
      roadside: 1,
    });
    expect(find(r, 'poster', 'qr', 'battery')).toBeUndefined();
  });
});

describe('everything beside the table', () => {
  it('orders of every city are in the total, and an unpaid or cancelled one of any city is not', async () => {
    const d = '2026-12-21';
    await order({ at: ist('00:01', d) });
    await order({ at: ist('23:59', d), city: f.bhilai, parts: [{ status: 'placed', paise: 30_000 }] });
    await order({ at: ist('12:00', d), city: f.bhilai, method: 'online', payment: 'created' });
    await order({ at: ist('12:00', d), city: f.bhilai, parts: [{ status: 'cancelled', paise: 9_000 }] });
    expect((await report(d, d)).totals).toEqual({ signUps: 0, orders: 2, orderPaise: 80_000 });
  });

  it('counts sign-ups of customers, not staff, and orders with or without a link', async () => {
    const d = '2026-12-20';
    const [role] = await db.select().from(s.roles).where(eq(s.roles.key, 'super_admin'));
    const made = await db
      .insert(s.users)
      .values(
        ['c1', 'c2', 'staff'].map((k) => ({
          firebaseUid: `${k}-${randomUUID()}`,
          createdAt: new Date(ist('09:00', d)),
        })),
      )
      .returning();
    await db.insert(s.userRoles).values({ userId: made[2]!.id, roleId: role!.id });
    await order({ at: ist('12:00', d) });
    await web('v1', 'auth_signup_completed', ist('09:00', d), { path: '/login', ...ft(BATTERY) });
    const r = await report(d, d);
    expect(r.totals).toEqual({ signUps: 2, orders: 1, orderPaise: 50_000 });
    expect(find(r, 'poster', 'qr', 'battery')).toMatchObject({ signUps: 1, orders: 0 });
    expect(r.range).toEqual({ from: d, to: d, days: 1 });
  });
});
