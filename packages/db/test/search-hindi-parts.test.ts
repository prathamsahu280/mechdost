/**
 * Live 2026-12-17: "स्प्लेंडर के लिए चेन सेट चाहिए" found nothing although SKF Chain & Sprocket Kits for Splendor are live: the
 * Hindi name says "किट", the customer says "सेट" (and "वायर" for a cable, "कोन सेट" for a steering race kit). Part words in
 * Hindi must reach the live SKF names. Real catalogue search (PGlite), names as the SKF importer writes them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { listCatalogue, type Tx } from '../src/repo';

let db: TestDb;
const t = () => db as unknown as Tx;

const PARTS: [slug: string, name: string, nameHi: string, specHi: string][] = [
  [
    'chain',
    'SKF Chain & Sprocket Kit VKWJ 60013 for Hero Splendor',
    'SKF चेन और स्प्रोकेट किट VKWJ 60013 हीरो स्प्लेंडर के लिए',
    'VKWJ 60013 · चेन और स्प्रोकेट किट',
  ],
  [
    'pad',
    'SKF Disc Brake Pads VKBP 1001 for Hero Splendor',
    'SKF डिस्क ब्रेक पैड VKBP 1001 हीरो स्प्लेंडर के लिए',
    'VKBP 1001 · ब्रेक पैड',
  ],
  [
    'shoe',
    'SKF Brake Shoes VKBS 2002 for Hero Splendor',
    'SKF ब्रेक शू VKBS 2002 हीरो स्प्लेंडर के लिए',
    'VKBS 2002 · ब्रेक शू',
  ],
  [
    'clutch-plate',
    'SKF Clutch Plates VKCP 3003 for Hero Splendor',
    'SKF क्लच प्लेट VKCP 3003 हीरो स्प्लेंडर के लिए',
    'VKCP 3003 · क्लच प्लेट',
  ],
  [
    'clutch-cable',
    'SKF Clutch Cable VKCC 4004 for Hero Splendor',
    'SKF क्लच केबल VKCC 4004 हीरो स्प्लेंडर के लिए',
    'VKCC 4004 · क्लच केबल',
  ],
  [
    'accel-cable',
    'SKF Accelerator Cable VKAC 5005 for Hero Splendor',
    'SKF एक्सीलरेटर केबल VKAC 5005 हीरो स्प्लेंडर के लिए',
    'VKAC 5005 · एक्सीलरेटर केबल',
  ],
  [
    'race',
    'SKF Steering Race Kit VKSR 6006 for Hero Splendor',
    'SKF स्टीयरिंग रेस किट VKSR 6006 हीरो स्प्लेंडर के लिए',
    'VKSR 6006 · स्टीयरिंग रेस किट',
  ],
  [
    'wheel',
    'SKF Wheel Bearing Kit VKWB 7007 for Hero Splendor',
    'SKF व्हील बेयरिंग किट VKWB 7007 हीरो स्प्लेंडर के लिए',
    'VKWB 7007 · व्हील बेयरिंग किट',
  ],
];

const slugs = async (q: string, locale: 'en' | 'hi' = 'hi') =>
  (await listCatalogue(t(), { cityCode: 'RPR', q, locale })).items.map((i) => i.slug);

beforeAll(async () => {
  ({ db } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  await db.insert(s.cities).values({
    stateId: state!.id,
    code: 'RPR',
    slug: 'raipur',
    name: 'Raipur',
    status: 'live',
    centroid: { lng: 81.64, lat: 21.227 },
  });
  const [cat] = await db
    .insert(s.categories)
    .values({ slug: 'spare-parts', name: 'Spare parts', nameHi: 'स्पेयर पार्ट्स' })
    .returning();
  const [brand] = await db.insert(s.brands).values({ slug: 'skf', name: 'SKF' }).returning();
  for (const [slug, name, nameHi, specHi] of PARTS) {
    const [p] = await db
      .insert(s.products)
      .values({
        slug,
        name,
        nameHi,
        specSummary: name,
        specSummaryHi: specHi,
        brandId: brand!.id,
        categoryId: cat!.id,
        hsn: '8714',
        gstRateBp: 1800,
        status: 'live',
        vehicleTypes: ['2W'],
      })
      .returning();
    await db.insert(s.productVariants).values({ productId: p!.id, sku: `SKU-${slug}`, mrpPaise: 50000 });
  }
}, 240_000);
afterAll(() => undefined);

describe('Hindi, Hinglish and English part words reach the SKF names (2026-12-17)', () => {
  it.each([
    ['स्प्लेंडर के लिए चेन सेट चाहिए', 'chain'],
    ['चेन सेट', 'chain'],
    ['चेन किट', 'chain'],
    ['चेन स्प्रोकेट', 'chain'],
    ['chain set', 'chain'],
    ['chain sprocket', 'chain'],
    ['chain kit splendor', 'chain'],
    ['ब्रेक पैड', 'pad'],
    ['ब्रेक शू', 'shoe'],
    ['क्लच प्लेट', 'clutch-plate'],
    ['क्लच वायर', 'clutch-cable'],
    ['एक्सीलरेटर वायर', 'accel-cable'],
    ['एक्सीलरेटर केबल', 'accel-cable'],
    ['रेस किट', 'race'],
    ['कोन सेट', 'race'],
    ['व्हील बेयरिंग', 'wheel'],
  ])('%s finds %s', async (q, slug) => {
    expect(await slugs(q)).toContain(slug);
  });
  it('the same words find them from the English side', async () => {
    expect(await slugs('clutch wire', 'en')).toContain('clutch-cable');
    expect(await slugs('cone set', 'en')).toContain('race');
  });
});
