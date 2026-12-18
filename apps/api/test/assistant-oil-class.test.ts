/**
 * Live 2026-12-18: "motul engine oil for Royal Enfield Classic 350" showed scooter oils first; "motul 7100 10w40 price" asked
 * "petrol, diesel or bike?" though 7100 4T is a motorcycle oil. A motorcycle gets motorcycle oils (scooter / JASO MB ones
 * out), a scooter the reverse, an unknown two-wheeler both.
 */
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { describe, expect, it } from 'vitest';
import { guessPartKind } from '../src/assistant/part-kind';
import { nextQuestion, threadFacts } from '../src/assistant/thread-facts';
import { engineOilsFirst, forTwoWheelerClass, oilClassOf } from '../src/assistant/vehicle-type';

const item = (
  make: string,
  name: string,
  body: 'motorcycle' | 'scooter',
  aliases: string[] = [],
): VehicleIndexItem => ({
  id: `${make}-${name}`,
  slug: `${make}-${name}`.toLowerCase(),
  makeId: make,
  make,
  makeHi: null,
  makeAliases: [],
  name,
  nameHi: null,
  aliases,
  type: '2W',
  body,
  fuels: ['petrol'],
  yearFrom: 2010,
  yearTo: null,
  yearsApprox: false,
  discontinued: false,
  popular: true,
  sort: 1,
});
const ITEMS = [
  item('Royal Enfield', 'Classic 350', 'motorcycle'),
  item('Honda', 'Activa 6G', 'scooter', ['activa']),
  item('TVS', 'Jupiter', 'scooter'),
  item('Suzuki', 'Access 125', 'scooter', ['access']),
];
const cls = (...texts: string[]) => threadFacts(texts, ITEMS).twoWheelerClass ?? null;

describe('the class of the two-wheeler (motorcycle or scooter)', () => {
  it.each([
    ['motul engine oil for Royal Enfield Classic 350', 'motorcycle'],
    ['oil for my bike', null],
    ['बाइक के लिए तेल', null],
    ['bike ka engine oil', null],
    ['oil for my motorbike', 'motorcycle'],
    ['bullet ke liye engine oil', 'motorcycle'],
    ['मोटरसाइकिल के लिए तेल', 'motorcycle'],
    ['engine oil for Activa', 'scooter'],
    ['Jupiter ke liye oil', 'scooter'],
    ['access ke liye oil', 'scooter'],
    ['scooty ka oil', 'scooter'],
    ['स्कूटर का इंजन ऑयल', 'scooter'],
    ['engine oil for my two wheeler', null],
    ['engine oil for Swift', null],
  ])('%s -> %s', (text, expected) => {
    expect(cls(text)).toBe(expected);
  });
  it('the latest vehicle named decides', () => {
    expect(cls('oil for Activa', 'and for Royal Enfield Classic 350')).toBe('motorcycle');
  });
});

const hit = (name: string, spec: string | null, category = 'Lubricants') => ({
  name,
  spec,
  category,
  fitsVehicleTypes: ['2W'],
});
const MOTUL = [
  hit('Motul Scooter Expert LE 4T 10W-30', 'Scooter oil'),
  hit('Motul Scooter Expert 4T 10W-40', 'Scooter oil'),
  hit('GULF PRIDE SCOOTER PLUS', '10W-30'),
  hit('Motul 7100 4T 10W-40', 'Motorcycle oil · JASO MA2'),
  hit('Motul 3000 4T Plus 10W-40', 'Motorcycle oil'),
  hit('Castrol Activ 4T 10W-30', 'JASO MB'),
  hit('HP Racer 20W-40', 'API SL; JASO MA2'),
  hit('Servo Pride 4T 20W-40', null),
];
const names = (x: { name: string }[]) => x.map((h) => h.name);

describe('engine oil by class', () => {
  it('a motorcycle: scooter oils out, motorcycle-marked first, unmarked after', () => {
    expect(names(forTwoWheelerClass(MOTUL, 'motorcycle'))).toEqual([
      'Motul 7100 4T 10W-40',
      'HP Racer 20W-40',
      'Motul 3000 4T Plus 10W-40',
      'Servo Pride 4T 20W-40',
    ]);
  });
  it('a scooter: the reverse', () => {
    expect(names(forTwoWheelerClass(MOTUL, 'scooter'))).toEqual([
      'Motul Scooter Expert LE 4T 10W-30',
      'Motul Scooter Expert 4T 10W-40',
      'GULF PRIDE SCOOTER PLUS',
      'Castrol Activ 4T 10W-30',
      'Motul 3000 4T Plus 10W-40',
      'Servo Pride 4T 20W-40',
    ]);
  });
  it('unknown two-wheeler: both, unchanged', () => {
    expect(forTwoWheelerClass(MOTUL, null)).toHaveLength(MOTUL.length);
  });
  it('only oils are judged: a scooter tyre or battery stays', () => {
    const other = [
      hit('Bike / scooter tyre 90/90-12', 'Scooter tyre', 'Tyres'),
      hit('Exide scooter battery', null, 'Batteries'),
    ];
    expect(forTwoWheelerClass(other, 'motorcycle')).toHaveLength(2);
  });
  it('the class of a product', () => {
    expect(oilClassOf(hit('Motul 7100 4T', 'Motorcycle oil'))).toBeNull();
    expect(oilClassOf(hit('Motul 7100 4T', 'Motorcycle oil · JASO MA2'))).toBe('motorcycle');
    expect(oilClassOf(hit('Gulf Pride Scooter Plus', null))).toBe('scooter');
    expect(oilClassOf(hit('Castrol Activ 4T', 'JASO MB'))).toBe('scooter');
    expect(oilClassOf(hit('Servo Pride', null))).toBeNull();
  });
});

describe('no "petrol, diesel or bike" for a bike oil', () => {
  it.each([
    'motul 7100 10w40 price',
    'motul 7100 10w40 kitne ka hai',
    'motul 3100 gold 4t 10w30',
    'hp racer 20w40',
    'mobil 4t 20w50',
  ])('%s asks nothing about the engine', (text) => {
    const facts = threadFacts([text], ITEMS);
    expect(nextQuestion(guessPartKind(text), facts, null)).toBeNull();
  });
  it('a plain grade still asks', () => {
    const text = '10w40 oil';
    expect(nextQuestion(guessPartKind(text), threadFacts([text], ITEMS), null)).toBe('oil');
  });
});

describe('through the real data layer and the tool (real catalogue, PGlite)', () => {
  it('a Royal Enfield Classic gets motorcycle oils even when scooter oils fill the first page', async () => {
    const { createTestDb } = await import('@mechdost/db/testing');
    const s = await import('@mechdost/db/schema');
    const { createAssistantData } = await import('../src/assistant/data');
    const { db } = await createTestDb();
    const [state] = await db
      .insert(s.states)
      .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
      .returning();
    await db.insert(s.cities).values({
      stateId: state?.id ?? '',
      code: 'RPR',
      slug: 'raipur',
      name: 'Raipur',
      status: 'live',
      centroid: { lng: 81.64, lat: 21.227 },
    });
    const [cat] = await db
      .insert(s.categories)
      .values({ slug: 'lubricants', name: 'Lubricants', nameHi: 'लुब्रिकेंट' })
      .returning();
    const [brand] = await db.insert(s.brands).values({ slug: 'motul', name: 'Motul' }).returning();
    const add = async (slug: string, name: string, spec: string) => {
      const [p] = await db
        .insert(s.products)
        .values({
          slug,
          name,
          brandId: brand?.id ?? '',
          categoryId: cat?.id ?? '',
          hsn: '2710',
          gstRateBp: 1800,
          status: 'live',
          specSummary: spec,
          vehicleTypes: ['2W'],
        })
        .returning();
      await db
        .insert(s.productVariants)
        .values({ productId: p?.id ?? '', sku: `SKU-${slug}`, mrpPaise: 50000 });
    };
    for (let i = 1; i <= 6; i += 1)
      await add(`sc${String(i)}`, `Motul Scooter Expert ${String(i)} engine oil`, 'Scooter oil');
    await add('m7100', 'Motul 7100 4T 10W-40 engine oil', 'Motorcycle oil');
    const data = createAssistantData(db, 'RPR');
    const q = (cls: 'motorcycle' | 'scooter' | null) =>
      data.searchProducts({
        query: 'motul engine oil',
        vehicle: null,
        locale: 'en',
        pincode: null,
        vehicleType: '2W',
        twoWheelerClass: cls,
      });
    expect((await q('motorcycle')).map((h) => h.slug)).toEqual(['m7100']);
    expect((await q('scooter')).every((h) => h.slug.startsWith('sc'))).toBe(true);
    expect((await q(null)).length).toBe(5);
  }, 120_000);
});

describe('live catalogue names 2026-12-18: the NAME decides, the generic "Motorcycle oil" summary is not evidence', () => {
  const G = 'Motorcycle oil · 10W-30';
  const LIVE = [
    hit('POWER1 ULTIMATE SCOOTER 5W-40', G),
    hit('ACTIV SCOOTER 5W30', G),
    hit('ACTIV SCOOTER 10W-30', G),
    hit('GULF PRIDE SCOOTER PLUS 10W-30', G),
    hit('GULF PRIDE SCOOTER PLUS 5W-30', G),
    hit('GULF PRIDE SCOOTER COMBO PACK 10W-30', G),
    hit('BPCL MAK 4T Scootech 10W-30', G),
    hit('Motul GP Matic 4T 10W-40', 'Scooter oil'),
    hit('Motul 7100 4T 10W-40', 'Motorcycle oil'),
    hit('GULF PRIDE 4T PLUS 20W-40', G),
    hit('HP Racer 20W-40', 'Motorcycle oil · API SL; JASO MA2'),
  ];
  it('a motorcycle gets none of the scooter oils', () => {
    expect(names(forTwoWheelerClass(LIVE, 'motorcycle'))).toEqual([
      'HP Racer 20W-40',
      'Motul 7100 4T 10W-40',
      'GULF PRIDE 4T PLUS 20W-40',
    ]);
  });
  it('a scooter gets the scooter oils first, never the HP Racer', () => {
    const out = names(forTwoWheelerClass(LIVE, 'scooter'));
    expect(out.slice(0, 8)).toEqual(LIVE.slice(0, 8).map((h) => h.name));
    expect(out).not.toContain('HP Racer 20W-40');
  });
  it('the class of each', () => {
    for (const h of LIVE.slice(0, 8)) expect(oilClassOf(h)).toBe('scooter');
    expect(oilClassOf(LIVE[8]!)).toBeNull();
    expect(oilClassOf(LIVE[10]!)).toBe('motorcycle');
  });
});

describe('"matic" is a whole word: automatic and pneumatic oils are not scooter oils', () => {
  it.each([
    'Automatic Transmission Fluid ATF Dexron III',
    'Auto-Matic ATF 1 L',
    'Pneumatic Tool Oil 32',
    'Hydromatic gear oil',
    'ATF Automatic transmission fluid',
  ])('%s has no class', (name) => {
    expect(oilClassOf(hit(name, 'Transmission oil'))).toBeNull();
    expect(forTwoWheelerClass([hit(name, 'Transmission oil')], 'motorcycle')).toHaveLength(1);
  });
  it('a real GP Matic is still a scooter oil', () => {
    expect(oilClassOf(hit('Motul GP Matic 4T 10W-40', 'Scooter oil'))).toBe('scooter');
    expect(oilClassOf(hit('Some Matic 4T 10W-30', null))).toBe('scooter');
  });
});

describe('review 2026-12-18: only ENGINE oils are judged; the wide read is for engine-oil queries; the 3100 rule needs Motul', () => {
  it.each([
    hit('Motul Fork Oil Expert 10W', 'Motorcycle fork oil'),
    hit('Motul Scooter Gear 80W-90', 'Scooter gear oil'),
    hit('Motul Chain Lube Road', 'Chain lube spray'),
    hit('Motul DOT 4 Brake Fluid', 'Brake fluid'),
    hit('Motul Motocool Expert 1 L', 'Motorcycle coolant'),
    hit('Gulf Scooter Grease', 'grease'),
  ])('%s is never dropped or classed', (h) => {
    expect(oilClassOf(h)).toBeNull();
    expect(forTwoWheelerClass([h], 'scooter')).toHaveLength(1);
    expect(forTwoWheelerClass([h], 'motorcycle')).toHaveLength(1);
  });
  it.each(['3100 gold', 'the 7100 price', 'something 5100', '300V', 'room 3000'])(
    '"%s" alone asks about the engine',
    (text) => {
      expect(nextQuestion(guessPartKind('10w40 ' + text), threadFacts(['10w40 ' + text], ITEMS), null)).toBe(
        'oil',
      );
    },
  );
  it.each(['motul 3100 10w40', '7100 motul 10w40'])('"%s" is a bike oil', (text) => {
    expect(nextQuestion(guessPartKind(text), threadFacts([text], ITEMS), null)).toBeNull();
  });
});

describe('engine-oil questions show engine oils only (live 2026-12-18: gear and fork oil cards for "oil for my bike")', () => {
  const p = (name: string, category = 'Engine oil') => ({ name, spec: null, category });
  const hits = [
    p('GULF GLIDE SCOOTER GEAR OIL 80W-90', 'Lubricants'),
    p('Motul Fork Oil Factory Line Light/Medium 7.5W', 'Lubricants'),
    p('Motul 3000 4T Plus 10W-40'),
    p('GULF PRIDE SCOOTER PLUS 10W-30'),
    p('Motul मोटुल फ़ोर्क ऑयल फ़ैक्टरी लाइन लाइट/मीडियम 7.5W', 'लुब्रिकेंट'),
  ];
  it('drops fork and gear oils for a plain oil question, in English and Hindi names', () => {
    expect(engineOilsFirst(hits, 'oil for my bike').map((h) => h.name)).toEqual([
      'Motul 3000 4T Plus 10W-40',
      'GULF PRIDE SCOOTER PLUS 10W-30',
    ]);
    expect(engineOilsFirst(hits, 'Activa ke liye motul oil')).toHaveLength(2);
  });
  it('keeps the list for a fork, gear or brake oil question', () => {
    expect(engineOilsFirst(hits, 'fork oil for pulsar')).toHaveLength(5);
    expect(engineOilsFirst(hits, 'gear oil')).toHaveLength(5);
  });
  it('keeps the list when no engine oil was found', () => {
    expect(engineOilsFirst(hits.slice(0, 2), 'oil for my bike')).toHaveLength(2);
  });
  it('keeps a bike oil whose summary says wet clutch or gearbox, and classes it as motorcycle', () => {
    const wet = {
      name: 'Motul 3000 4T Plus 10W-40',
      spec: 'JASO MA2, wet clutch safe, protects the gearbox',
      category: 'Engine oil',
    };
    expect(
      engineOilsFirst(
        [hits[1], wet, hits[3]].filter((h) => h !== undefined),
        'oil for my bike',
      ),
    ).toHaveLength(2);
    expect(oilClassOf(wet)).toBe('motorcycle');
  });
  it('an oil-filter question is not an engine-oil question, and filters are never engine oils', () => {
    const filter = { name: 'Mann W 712/95', spec: null, category: 'Filters' };
    expect(
      engineOilsFirst(
        [filter, hits[2]].filter((h) => h !== undefined),
        'oil filter for swift',
      ),
    ).toHaveLength(2);
    expect(
      engineOilsFirst(
        [p('Bosch Oil Filter F002'), hits[2]].filter((h) => h !== undefined),
        'oil for swift',
      ),
    ).toHaveLength(1);
  });
  it('brake oil, 10w30 and Hindi questions', () => {
    expect(engineOilsFirst(hits, 'brake oil')).toHaveLength(5);
    expect(engineOilsFirst(hits, '10w30')).toHaveLength(2);
    expect(engineOilsFirst(hits, 'बाइक के लिए इंजन ऑयल')).toHaveLength(2);
  });
});
