/**
 * Customer search and view for staff (design 2026-11-15, specs 08/13): find by phone (last 10 digits), email,
 * order/request/ticket code or name prefix; at most 20 results, contact details always masked in the list; the
 * profile view unmasks only for `customers:read_pii` and every unmasked view is audited; sections the viewer may
 * not read come back null; deleted accounts are never found.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  countNewCustomers,
  customerView,
  listAdminServiceRequests,
  newestCustomers,
  newestCustomersQuery,
  placeCodOrder,
  quietQueue,
  quoteCheckout,
  searchCustomers,
  syncRbacCatalogue,
  type AdminServiceView,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let asha = '';
let staff = '';
let cityId = '';
let orderCode = '';
let groupCode = '';
const ticketCode = 'REQ-RPR-2026-000A01';
const serviceCode = 'SR-RPR-2026-23456K';

const ALL = { orders: true, serviceRequests: true, tickets: true, refunds: true, coins: true } as const;
const NONE = { orders: false, serviceRequests: false, tickets: false, refunds: false, coins: false } as const;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  cityId = (await db.select({ id: s.cities.id }).from(s.cities).limit(1))[0]!.id;
  const [a] = await db
    .insert(s.users)
    .values({
      firebaseUid: 'cs-asha',
      name: 'Asha Verma',
      phone: '+919876500001',
      phoneVerifiedAt: new Date(),
      email: 'Asha.Verma@Example.com',
    })
    .returning();
  asha = a!.id;
  staff = (await db.insert(s.users).values({ firebaseUid: 'cs-staff', name: 'Desk' }).returning())[0]!.id;
  await db.insert(s.users).values({
    firebaseUid: 'cs-gone',
    name: 'Asha Deleted',
    phone: '+919876500002',
    deletedAt: new Date(),
    status: 'deleted',
  });

  const lines = [{ sku: 'CAS-ACT4T-0900', qty: 1 }];
  const q = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
  const placed = await placeCodOrder(t(), {
    userId: asha,
    idempotencyKey: 'customer-search-000001',
    address: {
      contactName: 'Asha',
      contactPhone: '+919876500001',
      line1: 'House 1',
      line2: null,
      landmark: null,
      pincode: '492004',
    },
    lines,
    expectedTotalPaise: q.totalPaise,
    note: null,
    locale: 'en',
  });
  groupCode = placed.code;
  orderCode = placed.orders[0]!.code;
  await db.insert(s.supportTickets).values({
    code: ticketCode,
    userId: asha,
    kind: 'other',
    slaAckDue: new Date(),
    slaResolveDue: new Date(),
  });
  await db.insert(s.serviceRequests).values({
    code: serviceCode,
    userId: asha,
    cityId,
    routingMode: 'mechdost',
    vehicleType: '2W',
    vehicleText: 'Honda Activa',
    vehicleKey: 'honda activa',
    services: [],
    pincode: '492004',
    preferredDate: '2026-12-01',
    preferredSlot: 'morning',
    idempotencyKey: 'cs-service-idem-0001',
  });
  const [grp] = await db
    .select({ id: s.orderGroups.id })
    .from(s.orderGroups)
    .where(eq(s.orderGroups.code, groupCode));
  await db.insert(s.refunds).values({
    groupId: grp!.id,
    amountPaise: 5000,
    mode: 'bank_upi',
    destinationEnc: 'v1.k1.AAAAAAAAAAAAAAAA.xxx.BBBBBBBBBBBBBBBBBBBBBB',
    idemKey: 'cs-refund-idem-0001',
    source: 'other',
    reasonCode: 'goodwill',
  });
  await db.insert(s.coinAccounts).values({ userId: asha, balance: 40, lifetimeEarned: 90 });
  await db.insert(s.consents).values([
    { userId: asha, purpose: 'marketing', granted: true, noticeVersion: 'v1', source: 'web' },
    { userId: asha, purpose: 'marketing', granted: false, noticeVersion: 'v1', source: 'web' },
    { userId: asha, purpose: 'analytics', granted: true, noticeVersion: 'v1', source: 'web' },
  ]);
});

afterAll(async () => {
  await client.close();
});

describe('searchCustomers', () => {
  it('finds by phone (any format, last 10 digits), by email (any case) and by name prefix', async () => {
    for (const q of [
      '9876500001',
      '+91 98765 00001',
      'asha.verma@example.com',
      'ASHA.verma@Example.com',
      'ash',
      'Asha V',
    ]) {
      const out = await searchCustomers(t(), { q });
      expect(
        out.results.map((r) => r.id),
        q,
      ).toEqual([asha]);
    }
  });

  it('finds the owner by order, checkout, request or ticket code', async () => {
    for (const q of [orderCode, groupCode, serviceCode, ticketCode, orderCode.toLowerCase()]) {
      const out = await searchCustomers(t(), { q });
      expect(out.kind).toBe('code');
      expect(
        out.results.map((r) => r.id),
        q,
      ).toEqual([asha]);
    }
    expect((await searchCustomers(t(), { q: 'MD-RPR-2026-ZZZZZZ' })).results).toEqual([]);
  });

  it('masks contact details, never returns deleted accounts, caps at 20, refuses weak queries', async () => {
    const out = await searchCustomers(t(), { q: '9876500001' });
    expect(out.results[0]).toMatchObject({ phoneMasked: '••••••0001', emailMasked: 'A•••@Example.com' });
    expect(JSON.stringify(out)).not.toContain('9876500001');
    expect((await searchCustomers(t(), { q: '9876500002' })).results).toEqual([]);
    expect((await searchCustomers(t(), { q: 'Asha Deleted' })).results).toEqual([]);
    for (let i = 0; i < 25; i++)
      await db.insert(s.users).values({ firebaseUid: `cs-bulk-${String(i)}`, name: `Bulkname ${String(i)}` });
    expect((await searchCustomers(t(), { q: 'bulkname' })).results).toHaveLength(20);
    for (const q of ['a', '98765', ' ', 'x'.repeat(101)])
      await expect(searchCustomers(t(), { q })).rejects.toMatchObject({ code: 'SEARCH_QUERY' });
    // LIKE wildcards in a name are literal characters
    expect((await searchCustomers(t(), { q: '%%' })).results).toEqual([]);
  });
});

describe('customerView', () => {
  it('shows everything, masked, to a viewer without the PII permission and writes no unmasked audit row', async () => {
    const v = await customerView(t(), {
      customerId: asha,
      viewerId: staff,
      canReadPii: false,
      sections: ALL,
    });
    expect(v.profile).toMatchObject({
      id: asha,
      masked: true,
      phone: '••••••0001',
      email: 'A•••@Example.com',
      phoneVerified: true,
      emailVerified: false,
    });
    expect(v.orders?.map((o) => o.code)).toEqual([orderCode]);
    expect(v.orders?.[0]?.totalPaise).toBeGreaterThan(0);
    expect(v.serviceRequests?.map((r) => r.code)).toEqual([serviceCode]);
    expect(v.tickets?.map((r) => r.code)).toEqual([ticketCode]);
    expect(v.refunds).toEqual([expect.objectContaining({ amountPaise: 5000, status: 'requested' })]);
    expect(v.coins).toEqual({ balance: 40, lifetimeEarned: 90 });
    // latest answer per purpose
    expect(v.consents.find((c) => c.purpose === 'marketing')?.granted).toBe(false);
    expect(v.consents.find((c) => c.purpose === 'analytics')?.granted).toBe(true);
    const rows = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'customer.pii_viewed'));
    expect(rows).toHaveLength(0);
  });

  it('unmasks for the PII permission and audits every such view (who looked)', async () => {
    const v = await customerView(t(), { customerId: asha, viewerId: staff, canReadPii: true, sections: ALL });
    expect(v.profile).toMatchObject({
      masked: false,
      phone: '+919876500001',
      email: 'Asha.Verma@Example.com',
    });
    await customerView(t(), { customerId: asha, viewerId: staff, canReadPii: true, sections: ALL });
    const rows = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.action, 'customer.pii_viewed'), eq(s.auditLog.entityId, asha)));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ actorUserId: staff, entity: 'user' });
    expect(JSON.stringify(rows)).not.toContain('9876500001');
  });

  it('returns null for sections the viewer may not read, 404 for an unknown or deleted customer', async () => {
    const v = await customerView(t(), {
      customerId: asha,
      viewerId: staff,
      canReadPii: false,
      sections: NONE,
    });
    expect(v).toMatchObject({
      orders: null,
      serviceRequests: null,
      tickets: null,
      refunds: null,
      coins: null,
    });
    expect(v.consents.length).toBeGreaterThan(0);
    await expect(
      customerView(t(), {
        customerId: '019a8f00-0000-7000-8000-000000000999',
        viewerId: staff,
        canReadPii: false,
        sections: ALL,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('newestCustomers: the list before anybody searches (founder 2026-12-25)', () => {
  // Read when the test runs: the staff member is made in `beforeAll`.
  const all = {
    get viewerId() {
      return staff;
    },
    cursor: null,
    limit: 50,
    canReadOrders: true,
  };
  beforeAll(async () => {
    await syncRbacCatalogue(t());
    const [role] = await db.select({ id: s.roles.id }).from(s.roles).where(eq(s.roles.key, 'support_agent'));
    await db.insert(s.userRoles).values({ userId: staff, roleId: role!.id });
    // Three people of one second: the cursor has to tell them apart by id.
    await db.insert(s.users).values(
      ['One', 'Two', 'Three'].map((name, i) => ({
        firebaseUid: `cs-same-${String(i)}`,
        name: `Same ${name}`,
        phone: `+91987651000${String(i)}`,
        createdAt: new Date('2026-01-05T05:00:00Z'),
      })),
    );
  });

  it('newest first, masked, without staff and without deleted accounts', async () => {
    const { items } = await newestCustomers(t(), all);
    const names = items.map((i) => i.name);
    expect(names).toContain('Asha Verma');
    expect(names).not.toContain('Desk');
    expect(names).not.toContain('Asha Deleted');
    const times = items.map((i) => i.createdAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(items.find((i) => i.id === asha)).toMatchObject({
      phoneMasked: '\u2022\u2022\u2022\u2022\u2022\u20220001',
      emailMasked: 'A\u2022\u2022\u2022@Example.com',
    });
    // No whole number and no whole address leaves the repository.
    expect(JSON.stringify(items)).not.toMatch(/98765\d{5}|Asha\.Verma@/i);
  });

  it('says who has ordered, and nothing about orders to a role that may not read them', async () => {
    const { items } = await newestCustomers(t(), all);
    expect(items.find((i) => i.id === asha)?.ordered).toBe(true);
    expect(items.filter((i) => i.name?.startsWith('Same')).map((i) => i.ordered)).toEqual([
      false,
      false,
      false,
    ]);
    const blind = await newestCustomers(t(), { ...all, canReadOrders: false });
    expect(blind.items.every((i) => i.ordered === null)).toBe(true);
  });

  it('pages without a gap or a repeat, also among people of the same second', async () => {
    const whole = (await newestCustomers(t(), all)).items.map((i) => i.id);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof newestCustomers>> = await newestCustomers(t(), {
        ...all,
        cursor,
        limit: 2,
      });
      expect(page.items.length).toBeLessThanOrEqual(2);
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(whole);
  });

  it('leaves one audit row per page read: who and how many, never a name or a number', async () => {
    const rows = () => db.select().from(s.auditLog).where(eq(s.auditLog.action, 'customer.list_viewed'));
    const before = (await rows()).length;
    const first = await newestCustomers(t(), { ...all, limit: 2 });
    await newestCustomers(t(), { ...all, limit: 2, cursor: first.nextCursor });
    const mine = (await rows()).slice(before);
    expect(mine.map((r) => r.after)).toEqual([
      { count: 2, continued: false },
      { count: 2, continued: true },
    ]);
    expect(mine.every((r) => r.actorUserId === staff && r.entityId === null)).toBe(true);
  });

  it('refuses a cursor that is not one of ours, and never asks for more than fifty', async () => {
    await expect(newestCustomers(t(), { ...all, cursor: 'x' })).rejects.toMatchObject({
      code: 'INVALID_CURSOR',
    });
    expect((await newestCustomers(t(), { ...all, limit: 5000 })).items.length).toBeLessThanOrEqual(50);
  });

  it('is served by users_created_id_idx, order and cursor: no migration needed', async () => {
    const { nextCursor } = await newestCustomers(t(), { ...all, limit: 1 });
    await db.execute(sql`set enable_seqscan = off`);
    const plan = await db.execute(
      sql`explain (format json) ${newestCustomersQuery({ cursor: nextCursor, limit: 25, canReadOrders: true })}`,
    );
    await db.execute(sql`set enable_seqscan = on`);
    const text = JSON.stringify(plan);
    expect(text).toContain('users_created_id_idx');
    expect(text).toMatch(/Index Cond[^}]*created_at/);
  });

  it('counts the same people the list shows', async () => {
    const since = new Date('2026-01-01T00:00:00Z');
    const { items } = await newestCustomers(t(), all);
    expect(await countNewCustomers(t(), since)).toBe(items.filter((i) => i.createdAt >= since).length);
  });
});

describe('quietQueue: what an empty queue says about itself', () => {
  const now = new Date();
  const ask = (queue: Parameters<typeof quietQueue>[1]['queue'], over = {}) =>
    quietQueue(t(), { queue, scope: { all: true }, canReadCustomers: true, now, ...over });

  it('the time of the last one, and how many people signed up', async () => {
    const orders = await ask('orders');
    expect(Math.abs(Date.parse(orders.lastAt!) - now.getTime())).toBeLessThan(10 * 60_000);
    expect(orders.newAccounts).toBeGreaterThan(0);
  });

  it('null where there has never been one', async () => {
    for (const queue of ['roadside', 'quotes', 'reviews', 'delivery'] as const)
      expect((await ask(queue)).lastAt, queue).toBeNull();
    for (const queue of ['services', 'support', 'refunds'] as const)
      expect((await ask(queue)).lastAt, queue).not.toBeNull();
  });

  it('stays inside the cities of the person: elsewhere there has been none', async () => {
    const elsewhere = { scope: { all: false, cityIds: ['019a8f00-0000-7000-8000-00000000dead'] } };
    const here = { scope: { all: false, cityIds: [cityId] } };
    for (const queue of ['orders', 'services', 'refunds'] as const) {
      expect((await ask(queue, elsewhere)).lastAt, queue).toBeNull();
      expect((await ask(queue, here)).lastAt, queue).not.toBeNull();
    }
    expect((await ask('orders', { scope: { all: false, cityIds: [] } })).lastAt).toBeNull();
  });

  it('names the tab the last one stands in, and that tab has rows in the list itself', async () => {
    // The step on an empty queue opened "Closed" while the only one was still in work: an empty tab again (review 2026-12-25).
    await db.insert(s.workshops).values({
      cityId,
      slug: 'quiet-garage',
      name: 'Quiet Garage',
      addressLine: 'GE Road',
      area: 'Shankar Nagar',
      pincode: '492004',
      location: { lng: 81.6612, lat: 21.2621 },
      vehicleTypes: ['2W'],
      hours: { open: '09:00', close: '19:00', days: [1] },
    });
    for (const status of ['needs_routing', 'proposed', 'in_progress', 'cancelled'] as const) {
      await db.execute(sql`update service_requests set status = ${status}, odometer_km = 100,
        workshop_id = (select id from workshops order by id limit 1),
        status_reason_code = ${status === 'cancelled' ? 'changed_mind' : null} where code = ${serviceCode}`);
      const { lastTab } = await ask('services');
      expect(lastTab, status).toBe(
        { needs_routing: 'needs_routing', proposed: 'awaiting', in_progress: 'active', cancelled: 'closed' }[
          status
        ],
      );
      const rows = await listAdminServiceRequests(t(), { all: true }, lastTab as AdminServiceView, {}, 'en');
      expect(rows.items.length, status).toBe(1);
    }
    expect((await ask('refunds')).lastTab).toBe('waiting');
    expect((await ask('support')).lastTab).toBe('active');
    await db.execute(sql`update support_tickets set status = 'resolved' where code = ${ticketCode}`);
    expect((await ask('support')).lastTab).toBe('done');
    // No tab to name: orders are split by the screen itself, a queue without rows has none.
    expect((await ask('orders')).lastTab).toBeNull();
    expect((await ask('quotes')).lastTab).toBeNull();
  });

  it('a quote we answered stands under "In progress", not under "Closed"', async () => {
    const insert = (n: number, status: string, by: string | null) =>
      db.execute(sql`insert into quote_requests
        (id, code, user_id, city_id, status, shipping_address, pincode, units, last_message_by,
         expires_at, idempotency_key, request_hash)
        values (${`019b0000-0000-7000-8000-00000000000${String(n)}`}, ${`QT-RPR-2026-00000${String(n)}`}, ${asha}, ${cityId},
          ${status}, '{}'::jsonb, '492004', 1, ${by}, now() + interval '7 days',
          ${`cs-quote-idem-000${String(n)}`}, 'h')`);
    await insert(1, 'negotiating', 'staff');
    expect((await ask('quotes')).lastTab).toBe('active');
    await insert(2, 'negotiating', 'customer');
    expect((await ask('quotes')).lastTab).toBe('waiting');
  });

  it('does not count accounts for somebody who may not open them', async () => {
    expect((await ask('orders', { canReadCustomers: false })).newAccounts).toBeNull();
  });
});
