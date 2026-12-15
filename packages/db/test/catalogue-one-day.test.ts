/**
 * "1 day" on the product page (founder 2026-12-15 "Yes, 1 day everywhere" for shop-listed parts in selected Raipur PIN codes,
 * said in words, never listing the PINs; on-order parts stay 2-4 days). The API decides: an offer carries `oneDayCity` (the
 * city's own name in the reader's language) only when the admin list is not empty and a buyable shop listing of that pack
 * serves one of those PINs in 1 day (`coalesce(inventory.lead_days, pincode.lead_days)`). Never the PINs themselves.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { getCatalogueProduct, listCatalogue, saveOperationalSetting, type Tx } from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const F: Record<string, string> = {};
let versions = 0;
const PINS = ['492001', '492004', '492006', '492007', '492099'];

async function setList(value: string[]) {
  const [row] = await db.select().from(s.settings).where(eq(s.settings.key, 'delivery.one_day_pincodes'));
  await saveOperationalSetting(t(), {
    key: 'delivery.one_day_pincodes',
    cityId: null,
    value,
    expectedVersion: row ? row.version : null,
    staffUserId: F.staff!,
  });
  versions += 1;
}

async function shopWith(opts: {
  name: string;
  pin: string;
  lead: number;
  invLead?: number | null;
  status?: 'approved' | 'paused';
  slug: string;
  onHand?: number;
}) {
  const [sh] = await db
    .insert(s.shops)
    .values({
      name: opts.name,
      phone: '+919800000000',
      addressLine: 'Raipur',
      pincode: '492001',
      cityId: F.raipur!,
      stateId: F.state!,
      location: { lng: 81.641, lat: 21.227 },
      status: opts.status ?? 'approved',
      ...(opts.status === 'paused' ? { statusReason: 'Audit', statusChangedBy: F.staff! } : {}),
    })
    .returning();
  await db
    .insert(s.shopPincodes)
    .values({ shopId: sh!.id, pincode: opts.pin, shippingPaise: 4000, leadDays: opts.lead });
  const [p] = await db
    .insert(s.products)
    .values({
      slug: opts.slug,
      name: opts.slug,
      brandId: F.brand!,
      categoryId: F.cat!,
      hsn: '8507',
      gstRateBp: 1800,
      status: 'live',
    })
    .returning();
  const [v] = await db
    .insert(s.productVariants)
    .values({ productId: p!.id, sku: `SKU-${opts.slug.toUpperCase()}`, mrpPaise: 150000 })
    .returning();
  await db.insert(s.shopInventory).values({
    shopId: sh!.id,
    variantId: v!.id,
    sellingPaise: 110000,
    onHand: opts.onHand ?? 5,
    ...(opts.invLead === undefined ? {} : { leadDays: opts.invLead }),
  });
  return opts.slug;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  F.state = state!.id;
  F.raipur = (
    await db
      .insert(s.cities)
      .values({
        stateId: F.state,
        code: 'RPR',
        slug: 'raipur',
        name: 'Raipur',
        nameHi: 'रायपुर',
        status: 'live',
        centroid: { lng: 81.64, lat: 21.227 },
      })
      .returning()
  )[0]!.id;
  await db.insert(s.pincodes).values(
    [...PINS, '492010'].map((pincode) => ({
      pincode,
      stateId: F.state!,
      cityId: F.raipur!,
      centroid: { lng: 81.64, lat: 21.227 },
    })),
  );
  F.staff = (await db.insert(s.users).values({ firebaseUid: 'fb-one-day-staff' }).returning())[0]!.id;
  F.cat = (
    await db.insert(s.categories).values({ slug: 'batteries', name: 'Batteries', sort: 1 }).returning()
  )[0]!.id;
  F.brand = (await db.insert(s.brands).values({ slug: 'exide', name: 'Exide' }).returning())[0]!.id;
  await setList(PINS);
  await shopWith({ name: 'Fast', pin: '492001', lead: 1, slug: 'fast-battery' });
  await shopWith({ name: 'Slow', pin: '492001', lead: 2, slug: 'slow-battery' });
  await shopWith({ name: 'Outside', pin: '492010', lead: 1, slug: 'outside-battery' });
  await shopWith({ name: 'InvFast', pin: '492004', lead: 3, invLead: 1, slug: 'inventory-fast-battery' });
  await shopWith({ name: 'Paused', pin: '492001', lead: 1, status: 'paused', slug: 'paused-battery' });
  await shopWith({ name: 'Empty', pin: '492001', lead: 1, slug: 'empty-battery', onHand: 0 });
}, 120_000);
afterAll(async () => {
  await client.close();
});

const detail = (slug: string, locale: 'en' | 'hi' = 'en') =>
  getCatalogueProduct(t(), slug, { cityCode: 'RPR', locale });
const offerOf = async (slug: string, locale: 'en' | 'hi' = 'en') =>
  (await detail(slug, locale)).variants[0]?.offer ?? null;

describe('the API decides "1 day in selected PIN codes" (spec 02)', () => {
  it('a shop offer whose shop serves a listed PIN in 1 day carries the city name', async () => {
    expect((await offerOf('fast-battery'))?.oneDayCity).toBe('Raipur');
    expect((await offerOf('fast-battery', 'hi'))?.oneDayCity).toBe('रायपुर');
  });
  it('the inventory lead time wins over the PIN lead time', async () => {
    expect((await offerOf('inventory-fast-battery'))?.oneDayCity).toBe('Raipur');
  });
  it.each(['slow-battery', 'outside-battery', 'paused-battery', 'empty-battery'])(
    '%s: not a 1-day product (2 days, a PIN outside the list, a paused shop, nothing on the shelf)',
    async (slug) => {
      const offer = await offerOf(slug);
      expect(offer?.oneDayCity ?? null).toBeNull();
    },
  );
  it('the card list carries it too, and only the right products', async () => {
    const page = await listCatalogue(t(), { cityCode: 'RPR', locale: 'en', limit: 50 });
    const byslug = Object.fromEntries(page.items.map((i) => [i.slug, i.offer?.oneDayCity ?? null]));
    expect(byslug['fast-battery']).toBe('Raipur');
    expect(byslug['slow-battery']).toBeNull();
    expect(byslug['inventory-fast-battery']).toBe('Raipur');
  });
  it('never prints the PIN list: not in the detail, not in the list', async () => {
    const json = JSON.stringify([
      await detail('fast-battery'),
      await listCatalogue(t(), { cityCode: 'RPR', locale: 'en', limit: 50 }),
    ]);
    for (const pin of PINS) expect(json).not.toContain(pin);
  });
  it('an empty admin list switches it off at once, and a new list switches it on at once', async () => {
    await setList([]);
    expect((await offerOf('fast-battery'))?.oneDayCity ?? null).toBeNull();
    await setList(['492099']);
    // The shop serves 492001, which is no longer in the list.
    expect((await offerOf('fast-battery'))?.oneDayCity ?? null).toBeNull();
    await setList(PINS);
    expect((await offerOf('fast-battery'))?.oneDayCity).toBe('Raipur');
    expect(versions).toBeGreaterThan(3);
  });
  it('a change of the shop lead time shows at once', async () => {
    await db.update(s.shopPincodes).set({ leadDays: 2 }).where(eq(s.shopPincodes.pincode, '492001'));
    expect((await offerOf('fast-battery'))?.oneDayCity ?? null).toBeNull();
    await db.update(s.shopPincodes).set({ leadDays: 1 }).where(eq(s.shopPincodes.pincode, '492001'));
    expect((await offerOf('fast-battery'))?.oneDayCity).toBe('Raipur');
  });
});
