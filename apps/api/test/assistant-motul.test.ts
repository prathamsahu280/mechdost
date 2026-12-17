/**
 * The Motul range (founder 2026-12-17) through the bot's real product search: "engine oil" with a two-wheeler finds
 * Motul motorcycle oils (not car oils), "chain lube" finds the chain spray, Hindi finds them too, and nothing the bot shows
 * claims a grade, API class or JASO class the Motul source does not state. Real import, real catalogue search (PGlite).
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from '@mechdost/db/testing';
import * as s from '@mechdost/db/schema';
import { applyMotulImport, importListPrices, type Tx } from '@mechdost/db/repo';
import { csvRows } from '@mechdost/db/battery-import';
import { motulPriceRows, planMotul } from '@mechdost/db/lube-import';
import { createAssistantData } from '../src/assistant/data';
import type { AssistantData } from '../src/assistant/tools';

const fixture = (name: string) =>
  readFileSync(new URL(`../../../packages/db/test/fixtures/motul/${name}`, import.meta.url), 'utf8');
const plan = planMotul({
  products: csvRows(fixture('products.csv')),
  packs: csvRows(fixture('packs.csv')),
  pictureFiles: [],
  pictureExists: () => true,
});
let data: AssistantData;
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
  await db.insert(s.categories).values([
    { slug: 'lubricants', name: 'Lubricants', nameHi: 'लुब्रिकेंट' },
    { slug: 'accessories', name: 'Accessories', nameHi: 'एक्सेसरीज़' },
  ]);
  const [staff] = await db.insert(s.users).values({ firebaseUid: 'fb-motul-bot' }).returning();
  const staffUserId = staff?.id ?? '';
  await applyMotulImport(tx, plan.products, { staffUserId });
  // Customer prices only because this test chooses a discount (the real run needs --prices on --discount).
  await importListPrices(tx, {
    rows: motulPriceRows(plan, 1000).map(({ sheet, row, sku, pricePaise }) => ({
      sheet,
      row,
      sku,
      pricePaise,
    })),
    cityCode: 'RPR',
    staffUserId,
    overwrite: false,
  });
  data = createAssistantData(db, 'RPR');
}, 240_000);

describe('the bot finds Motul products', () => {
  it('"engine oil" for a two-wheeler shows Motul motorcycle oils, never a car oil', async () => {
    const hits = await find('engine oil', '2W');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.brand === 'Motul')).toBe(true);
    expect(hits.some((h) => h.category === 'Motorcycle oil')).toBe(true);
    expect(hits.every((h) => h.fitsVehicleTypes.includes('2W'))).toBe(true);
  });

  it('"engine oil 10w30" for a two-wheeler finds the 10W-30 oils with their packs, prices and MRP', async () => {
    const hits = await find('engine oil 10w30', '2W');
    const seven = hits.find((h) => h.name === 'Motul 7100 4T 10W-30');
    expect(seven).toMatchObject({ brand: 'Motul', mrpRupees: 1160, priceRupees: 1044, orderableNow: true });
    expect(hits.every((h) => h.name.includes('10W-30'))).toBe(true);
  });

  it('"chain lube" finds the Motul C2 chain lube; Hindi words find Motul too', async () => {
    expect((await find('chain lube')).map((h) => h.name)).toContain('Motul C2 Chain Lube Road');
    const hi = await find('मोटुल चेन', null, 'hi');
    expect(hi.length).toBeGreaterThan(0);
    expect(hi.every((h) => /[ऀ-ॿ]/.test(h.name))).toBe(true);
  });

  it('a pack with no MRP is price on request: no price, not orderable', async () => {
    const hit = (await find('motul 300v road racing')).find(
      (h) => h.name === 'Motul 300V FL Road Racing 5W-30',
    );
    expect(hit).toBeDefined();
    expect(hit?.mrpRupees).toBeNull();
    expect(hit?.priceRupees).toBeNull();
    expect(hit?.orderableNow).toBe(false);
  });

  it('claims no API or JASO class the source does not state', async () => {
    const hits = [...(await find('engine oil', '2W')), ...(await find('motul 300v 10w40'))];
    const v300 = hits.find((h) => h.name === 'Motul 300V 4T 10W-40');
    expect(v300?.spec ?? '').not.toMatch(/API|JASO|synthetic/i);
    expect(hits.find((h) => h.name === 'Motul 3000 4T Plus 10W-40')?.spec ?? '').not.toMatch(/JASO/);
  });
});
