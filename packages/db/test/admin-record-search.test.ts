/**
 * The records the search of the admin finds (usability stage 3, 2026-12-26): orders, requests and tickets by their public
 * code or its last six characters, products by name, brand, part number or SKU, shops and workshops by name, customers
 * through the existing customer search. Every kind is bounded by the viewer's cities and by an index.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  adminCodeQuery,
  adminOrderSearchQuery,
  adminProductSearchQuery,
  adminShopSearchQuery,
  adminWorkshopSearchQuery,
  listAdminProducts,
  placeCodOrder,
  quoteCheckout,
  searchAdminRecords,
  syncRbacCatalogue,
  type AdminSearchScopes,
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
let cityId = '';
let orderCode = '';
let groupCode = '';
const ticketCode = 'REQ-RPR-2026-7K3M9Q';
const serviceCode = 'SR-RPR-2026-23456K';
const ALL = { all: true, cityIds: [] as string[] };
const NOWHERE = { all: false, cityIds: ['00000000-0000-7000-8000-000000000000'] };
const everything: AdminSearchScopes = {
  orders: ALL,
  requests: ALL,
  tickets: ALL,
  customers: true,
  products: true,
  shops: ALL,
  workshops: ALL,
};

const refs = async (q: string, scopes: AdminSearchScopes = everything) =>
  Object.fromEntries(
    (await searchAdminRecords(t(), { q, scopes })).map((g) => [g.kind, g.items.map((i) => i.ref)]),
  );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  await seedRaipurDemo(t(), fixture);
  cityId = (await db.select({ id: s.cities.id }).from(s.cities).where(eq(s.cities.code, 'RPR')))[0]!.id;
  const [a] = await db
    .insert(s.users)
    .values({
      firebaseUid: 'as-asha',
      name: 'Asha Verma',
      phone: '+919876500001',
      phoneVerifiedAt: new Date(),
      email: 'asha.verma@example.com',
    })
    .returning();
  const asha = a!.id;
  await db.insert(s.workshops).values({
    cityId,
    slug: 'as-workshop',
    name: 'Ram Garage',
    nameHi: 'राम गैराज',
    addressLine: 'GE Road',
    area: 'Shankar Nagar',
    pincode: '492004',
    location: { lng: 81.6612, lat: 21.2621 },
    vehicleTypes: ['2W'],
    hours: { open: '09:00', close: '19:00', days: [1] },
  });
  const lines = [{ sku: 'CAS-ACT4T-0900', qty: 1 }];
  const quote = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
  const placed = await placeCodOrder(t(), {
    userId: asha,
    idempotencyKey: 'admin-search-000001',
    address: {
      contactName: 'Asha',
      contactPhone: '+919876500001',
      line1: 'House 1',
      line2: null,
      landmark: null,
      pincode: '492004',
    },
    lines,
    expectedTotalPaise: quote.totalPaise,
    note: null,
    locale: 'en',
  });
  groupCode = placed.code;
  orderCode = placed.orders[0]!.code;
  await db.insert(s.supportTickets).values({
    code: ticketCode,
    userId: asha,
    cityId,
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
    idempotencyKey: 'as-service-idem-0001',
  });
});

afterAll(async () => {
  await client.close();
});

describe('adminCodeQuery', () => {
  it('reads a whole code or exactly its last six characters, nothing shorter', () => {
    expect(adminCodeQuery('md-rpr-2026-abc123')).toEqual({ full: 'MD-RPR-2026-ABC123', tail: null });
    expect(adminCodeQuery(' 7k3m9q ')).toEqual({ full: null, tail: '7K3M9Q' });
    for (const q of ['K3M9Q', '7K3M9QX', 'ILOU12', 'asha verma']) expect(adminCodeQuery(q), q).toBeNull();
  });
});

describe('searchAdminRecords', () => {
  it('finds an order by its code, the checkout’s code or the last six characters', async () => {
    for (const q of [orderCode, groupCode, groupCode.slice(-6).toLowerCase()])
      expect((await refs(q)).orders, q).toEqual([orderCode]);
    expect((await refs('MD-RPR-2026-ZZZZZZ')).orders).toEqual([]);
  });

  it('finds a request and a ticket by code and by the last six characters', async () => {
    for (const q of [serviceCode, '23456K']) expect((await refs(q)).requests, q).toEqual([serviceCode]);
    for (const q of [ticketCode, '7K3M9Q']) expect((await refs(q)).tickets, q).toEqual([ticketCode]);
    // Another kind's code asks nothing of this kind.
    expect((await refs(serviceCode)).orders).toEqual([]);
    expect((await refs(serviceCode)).tickets).toEqual([]);
  });

  it('finds a customer by any usual way of writing a mobile and by name, always masked', async () => {
    for (const q of [
      '9876500001',
      '+91 98765 00001',
      '098765-00001',
      '(+91) 98765.00001',
      '91 9876500001',
      'asha v',
    ]) {
      const groups = await searchAdminRecords(t(), { q, scopes: everything });
      const found = groups.find((g) => g.kind === 'customers')!.items;
      expect(found, q).toHaveLength(1);
      expect(found[0]).toMatchObject({ title: 'Asha Verma', phoneMasked: '••••••0001' });
      expect(JSON.stringify(groups)).not.toMatch(/9876500001|asha\.verma@/u);
    }
  });

  it('never looks up an account by a code or by part of a number', async () => {
    for (const q of [orderCode, serviceCode, ticketCode, '98765'])
      expect((await refs(q)).customers, q).toEqual([]);
  });

  it('finds products by brand, name words, SKU and part of a SKU', async () => {
    for (const q of ['CAS-ACT4T-0900', 'act4t-0900', 'castrol activ', 'Castrol Act'])
      expect((await refs(q)).products?.length, q).toBeGreaterThan(0);
    expect((await refs('castrol zzzzzz')).products).toEqual([]);
    // LIKE wildcards are literal characters.
    expect((await refs('%%%')).products).toEqual([]);
  });

  it('says the brand once when the product name already starts with it', async () => {
    const ask = async () =>
      (await searchAdminRecords(t(), { q: 'CAS-ACT4T-0900', scopes: { products: true } }))
        .find((g) => g.kind === 'products')!
        .items.map((i) => i.title);
    const [title] = await ask();
    const [row] = await db
      .select({ id: s.products.id, name: s.products.name })
      .from(s.products)
      .innerJoin(s.productVariants, eq(s.productVariants.productId, s.products.id))
      .where(eq(s.productVariants.sku, 'CAS-ACT4T-0900'));
    await db.update(s.products).set({ name: title! }).where(eq(s.products.id, row!.id));
    expect(title).toMatch(/^Castrol /);
    expect(await ask()).toEqual([title]);
    await db.update(s.products).set({ name: row!.name }).where(eq(s.products.id, row!.id));
  });

  it('finds a product by a part number', async () => {
    const [v] = await db
      .select({ id: s.productVariants.id })
      .from(s.productVariants)
      .where(eq(s.productVariants.sku, 'CAS-ACT4T-0900'));
    await db
      .insert(s.partNumbers)
      .values({ variantId: v!.id, kind: 'oe', value: '94109-12000', normalised: '9410912000' });
    for (const q of ['94109-12000', '9410912000', '94109 12000'])
      expect((await refs(q)).products?.length, q).toBe(1);
  });

  it('gives the admin products list the same matching', async () => {
    const found = await listAdminProducts(t(), { q: 'castrol activ' });
    expect(found.items.length).toBeGreaterThan(0);
    expect(found.items.map((p) => p.slug).sort()).toEqual(
      [...((await refs('castrol activ')).products ?? [])].sort().slice(0, found.items.length),
    );
    expect((await listAdminProducts(t(), { q: 'zzzzzz' })).items).toEqual([]);
  });

  it('finds shops and workshops by name, at most five of each', async () => {
    const [shop] = await db.select({ id: s.shops.id, name: s.shops.name }).from(s.shops).limit(1);
    expect((await refs(shop!.name)).shops).toContain(shop!.id);
    const [w] = await db.select({ id: s.workshops.id, name: s.workshops.name }).from(s.workshops).limit(1);
    expect((await refs(w!.name)).workshops).toContain(w!.id);
    for (const g of await searchAdminRecords(t(), { q: 'raipur', scopes: everything }))
      expect(g.items.length, g.kind).toBeLessThanOrEqual(5);
  });

  it('keeps every city-bound kind to the viewer’s cities', async () => {
    const elsewhere: AdminSearchScopes = {
      orders: NOWHERE,
      requests: NOWHERE,
      tickets: NOWHERE,
      shops: NOWHERE,
      workshops: NOWHERE,
    };
    const [shop] = await db.select({ name: s.shops.name }).from(s.shops).limit(1);
    for (const q of [orderCode, serviceCode, ticketCode, shop!.name])
      expect(Object.values(await refs(q, elsewhere)).flat(), q).toEqual([]);
    const here: AdminSearchScopes = { orders: { all: false, cityIds: [cityId] } };
    expect((await refs(orderCode, here)).orders).toEqual([orderCode]);
  });

  it('answers only for the kinds asked for', async () => {
    const out = await searchAdminRecords(t(), { q: orderCode, scopes: { tickets: ALL } });
    expect(out.map((g) => g.kind)).toEqual(['tickets']);
  });

  it('says which kind failed and keeps the others, without the typed text in the report', async () => {
    const seen: string[] = [];
    await client.query('alter table workshops rename column name_hi to name_hi_gone');
    try {
      const out = await searchAdminRecords(t(), {
        q: 'castrol',
        scopes: everything,
        onError: (kind, code) => seen.push(`${kind}:${String(code)}`),
      });
      expect(out.find((g) => g.kind === 'workshops')).toMatchObject({ failed: true, items: [] });
      expect(out.find((g) => g.kind === 'products')!.items.length).toBeGreaterThan(0);
      expect(seen).toEqual(['workshops:42703']);
    } finally {
      await client.query('alter table workshops rename column name_hi_gone to name_hi');
    }
  });
});

describe('indexes', () => {
  // Sequential scans off: the test database holds a handful of rows. `bitmapOnly` also turns plain index scans off, so
  // the planner shows the trigram index of a condition where on so few rows it would walk a primary key and filter.
  const plan = async (query: ReturnType<typeof sql>, bitmapOnly = false) =>
    db.transaction(async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      if (bitmapOnly) await tx.execute(sql`set local enable_indexscan = off`);
      const res = (await tx.execute(sql`explain ${query}`)) as unknown as { rows: Record<string, string>[] };
      return res.rows.map((r) => Object.values(r)[0]).join('\n');
    });

  it('orders: the unique index on the code', async () => {
    const text = await plan(adminOrderSearchQuery(ALL, { full: null, tail: '7K3M9Q' }));
    expect(text).toContain('orders_code_unique');
    expect(text).not.toMatch(/Seq Scan on orders\b/u);
  });

  it('products: trigram, text and number indexes, no scan of products or variants', async () => {
    const text = await plan(adminProductSearchQuery('castrol activ 94109-12000')!, true);
    for (const index of [
      'products_search_vector_idx',
      'products_name_trgm_idx',
      'product_variants_sku_trgm_idx',
      'part_numbers_normalised_index',
      'products_brand_id_index',
    ])
      expect(text, index).toContain(index);
    expect(text).not.toMatch(/Seq Scan on (products|product_variants|part_numbers)\b/u);
  });

  it('shops and workshops: the city index, the name filtered', async () => {
    const one = { all: false, cityIds: [cityId] };
    for (const scope of [ALL, one]) {
      expect(await plan(adminShopSearchQuery(scope, 'sharma'))).toContain('shops_city_id_status_index');
      expect(await plan(adminWorkshopSearchQuery(scope, 'sharma'))).toContain(
        'workshops_city_id_published_index',
      );
    }
  });
});
