/**
 * The 22 SKF parts (founder 2026-12-17) through the bot's real product search: "brake pads for Shine" and "brake shoe
 * for Splendor" find the SKF part, with and without the vehicle type the bot may have worked out. Real import, real
 * catalogue search (PGlite).
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from '@mechdost/db/testing';
import * as s from '@mechdost/db/schema';
import { applySkfImport, importCityPrices, type Tx } from '@mechdost/db/repo';
import { loadVehicleCatalogue, parseSkfCsv, planSkf } from '@mechdost/db/skf-import';
import { createAssistantData } from '../src/assistant/data';
import type { AssistantData } from '../src/assistant/tools';

let data: AssistantData;
const plan = planSkf({
  file: parseSkfCsv(
    'skf-list.csv',
    readFileSync(new URL('../../../packages/db/test/fixtures/skf/skf-list.csv', import.meta.url), 'utf8'),
  ),
  vehicles: loadVehicleCatalogue(),
});
const slugOf = (partNo: string) => plan.products.find((p) => p.spec.skfPartNo === partNo)?.slug ?? '';
const find = (query: string, vehicleType: '2W' | '3W' | '4W' | null = null, locale: 'en' | 'hi' = 'en') =>
  data.searchProducts({ query, vehicle: null, locale, pincode: null, vehicleType });

beforeAll(async () => {
  const { db } = await createTestDb();
  const tx = db as unknown as Tx;
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  await db.insert(s.cities).values({
    stateId: state.id,
    code: 'RPR',
    slug: 'raipur',
    name: 'Raipur',
    status: 'live',
    centroid: { lng: 81.64, lat: 21.227 },
  });
  const [staff] = await db.insert(s.users).values({ firebaseUid: 'fb-skf-bot' }).returning();
  const staffUserId = staff?.id ?? '';
  await applySkfImport(tx, plan.products, { staffUserId });
  await importCityPrices(tx, {
    rows: plan.priceRows.map((p, i) => ({
      sheet: 'skf',
      row: i + 1,
      sku: p.sku,
      pricePaise: p.sellingPaise,
    })),
    cityCode: 'RPR',
    staffUserId,
  });
  data = createAssistantData(db, 'RPR');
});

describe('the bot finds the SKF parts', () => {
  it('"brake pads for Shine" finds the SKF disc brake pads', async () => {
    const slugs = (await find('brake pads for Shine')).map((h) => h.slug);
    expect(slugs).toContain(slugOf('VKAD 3900'));
    expect((await find('brake pads for Shine', '2W')).map((h) => h.slug)).toContain(slugOf('VKAD 3900'));
  });

  it('"brake shoe for Splendor" finds the SKF brake shoes', async () => {
    const slugs = (await find('brake shoe for Splendor')).map((h) => h.slug);
    expect(slugs).toContain(slugOf('VKAD 4022'));
    expect((await find('brake shoe for Splendor', '2W')).map((h) => h.slug)).toContain(slugOf('VKAD 4022'));
  });

  it('"clutch plate", "clutch cable" and "wheel bearing" find the SKF parts', async () => {
    expect((await find('clutch plate')).map((h) => h.slug)).toEqual(
      expect.arrayContaining([expect.stringContaining('skf-clutch-plates')]),
    );
    expect((await find('clutch cable')).map((h) => h.slug)).toContain(slugOf('VKWD 6200'));
    expect((await find('wheel bearing')).map((h) => h.slug)).toEqual(
      expect.arrayContaining([expect.stringContaining('skf-wheel-bearing-kit')]),
    );
  });

  it('the hit is orderable on order at the admin price and shows the brand', async () => {
    const hit = (await find('brake shoe for Splendor')).find((h) => h.slug === slugOf('VKAD 4022'));
    expect(hit).toMatchObject({ brand: 'SKF', priceRupees: 154, mrpRupees: 237, orderableNow: true });
  });
});
