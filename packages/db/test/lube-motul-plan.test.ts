/**
 * Motul plan (founder 2026-12-17): 100 product pages and 136 SKUs of the Motul folder become one product per real product.
 * Fixture = the public columns of the folder's two CSVs (no description text, no dealer price file) and the picture list.
 * Covers parsing, the three repeated names, the pack rules, the category of all 100 pages, Hindi, the price rules, and
 * that no dealer price (RBP) file or value is read.
 */
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { planHindiLeftovers } from '../src/battery-import';
import { fixturePacks, fixturePlan, fixtureProducts } from './fixtures/motul/plan';
import {
  discountedPaise,
  motulFounderSummary,
  motulName,
  motulPriceRows,
  parseDiscountPercent,
  planMotul,
  planMotulDir,
  rangeVehicleTypes,
} from '../src/lube-import';

const fx = (name: string) => readFileSync(new URL(`./fixtures/motul/${name}`, import.meta.url), 'utf8');
const products = fixtureProducts;
const packs = fixturePacks;
const plan = fixturePlan();
const byName = (name: string) => {
  const p = plan.products.find((x) => x.name === name);
  if (!p) throw new Error(`no product ${name}`);
  return p;
};
const labels = (name: string) => byName(name).variants.map((v) => v.model);

/** Product ID -> the category slug a person decided (the hand-checked mapping of all 100 pages). */
const EXPECTED: Record<string, string> = {};
const put = (slug: string, ids: string) => {
  for (const id of ids.split(' ')) EXPECTED[id] = slug;
};
put(
  'motorcycle-oil',
  '96282 12501 13103 13104 13102 13795 13796 13806 13810 13790 15401 15402 15403 15404 16501 16704 16705 16706 16708 96290 96280 96292 96291 37105 48899 48901 57550 57803 58002',
);
put(
  'car-engine-oil',
  '14301 14460 14461 14462 14704 14703 14706 16934 16935 16930 16932 16933 16940 76585 25727 25728 25729 25731',
);
put('diesel-engine-oil', '19260');
put('tractor-agri-oils', '18283 18284 18285 18286 18287 27927 34715');
put('heavy-duty-oils', '69549 69135 69136 69137 70404');
put('gear-oils', '34710 45617 45618 57900');
put('speciality-oils', '41200 27099 46554 29316');
put('brake-fluid-fork-oil', '27307 48103 31800 31920');
put('coolants', '19533 38350 43804');
put('greases', '23455 39496 45704');
put('cleaners-shampoos', '19780 21560 23008 23007 20509 65802 35175 35783 35784 35785 41320');
put('polishes-waxes', '26505 58208');
put('care-greases', '23321 28503 28501 15525');
put('aerosol-sprays', '48080 75101');
put('car-care-products', '29090');
put('cloths-accessories', '85436');

describe('Motul plan: pages, names and duplicates', () => {
  it('reads 100 pages and 136 SKUs, leaves the gardening oil out and plans 92 products', () => {
    expect(products).toHaveLength(100);
    expect(packs).toHaveLength(136);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.skipped[0]).toMatchObject({ reason: 'not_automotive', name: 'Motul Timber 150' });
    expect(plan.products).toHaveLength(92);
    expect(plan.products.filter((p) => p.status === 'live')).toHaveLength(80);
    expect(plan.drafts).toHaveLength(12);
  });

  it('the 3 names that repeat (3 x 2 pages) become 1 product each, with the packs of both pages', () => {
    const names = products.map((p) => p.Product);
    const repeated = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
    expect(repeated.sort()).toEqual([
      'MOTUL 3100 GOLD 4T 10W30',
      'MOTUL 8000 PERFORMAX 5W30',
      'MOTUL TEKMA MULTI 15W40',
    ]);
    expect(labels('Motul 3100 Gold 4T 10W-30')).toEqual(['900 ml', '1 L']);
    expect(labels('Motul 8000 Perfomax 5W-30')).toEqual(['3.5 L']);
    expect(labels('Motul Tekma Multi 15W-40')).toEqual(['1 L', '3 L', '5 L', '15 L']);
    expect(plan.products.filter((p) => p.name === 'Motul Tekma Multi 15W-40')).toHaveLength(1);
  });

  it('merges the other pages that are one product (spelling, pouch, sizes, twin fork oil page)', () => {
    expect(plan.merged.map((m) => m.ids.join('+')).sort()).toEqual(
      [
        '13795+13796',
        '16932+16933',
        '16934+16935',
        '23008+23007',
        '25729+25731',
        '31800+31920',
        '69135+69136',
      ].sort(),
    );
    expect(labels('Motul C1 Chain Clean')).toEqual(['150 ml', '400 ml']);
    expect(labels('Motul CNG Power Plus 20W-50')).toEqual(['1 L']);
    expect(labels('Motul 8000 Perfomax 5W-40')).toEqual(['3.5 L']);
  });

  it('keeps 7100 10W-30 page 16501 apart (only it states API SP and the 1.2 L pack) as a draft', () => {
    const twins = plan.products.filter((p) => p.name === 'Motul 7100 4T 10W-30');
    expect(twins).toHaveLength(2);
    expect(twins.map((p) => p.status).sort()).toEqual(['draft', 'live']);
    expect(new Set(twins.map((p) => p.slug)).size).toBe(2);
  });

  it('names are clean: Motul first, once; no duplicates; slugs unique; label spellings', () => {
    for (const p of plan.products) {
      expect(p.name.startsWith('Motul ')).toBe(true);
      expect(p.name).not.toMatch(/Motul Motul/i);
    }
    expect(new Set(plan.products.map((p) => p.slug)).size).toBe(92);
    expect(motulName('GP POWER 4T 10W30')).toBe('Motul GP Power 4T 10W-30');
    expect(motulName('MOTUL 7100 4T 10W30')).toBe('Motul 7100 4T 10W-30');
    expect(motulName('MOTUL DASHBOARD AND CAR SHINE')).toBe('Motul Dashboard and Car Shine');
    expect(motulName('MOTUL LHM+')).toBe('Motul LHM+');
    expect(plan.products.some((p) => p.name.includes('OTEC'))).toBe(false);
    expect(byName('Motul 4000 Protec 10W-30').description).toMatch(/OTEC/);
  });
});

describe('Motul plan: packs, SKUs and MRP', () => {
  it('uses the Motul SKU as the pack SKU, the size as the label and the net quantity in ml or g', () => {
    const gold = byName('Motul 3100 Gold 4T 10W-30');
    expect(gold.variants.map((v) => [v.sku, v.model, v.mrpPaise, v.netQuantity])).toEqual([
      ['MOTUL-115249', '900 ml', 65600, { qty: 900, unit: 'ml' }],
      ['MOTUL-115131', '1 L', 71200, { qty: 1000, unit: 'ml' }],
    ]);
    expect(byName('Motul C5 Chain Paste').variants[0]?.netQuantity).toEqual({ qty: 150, unit: 'ml' });
    expect(byName('Motul Irix Multi Service AP3').variants.map((v) => [v.model, v.netQuantity])).toEqual([
      ['200 g', { qty: 200, unit: 'g' }],
      ['500 g', { qty: 500, unit: 'g' }],
      ['1 kg', { qty: 1000, unit: 'g' }],
    ]);
    const allSkus = plan.products.flatMap((p) => p.variants.map((v) => v.sku));
    expect(new Set(allSkus).size).toBe(allSkus.length);
    // Only a product with no pack at all (bulk only) gets a placeholder "Standard pack" with a made-up SKU.
    expect(allSkus.filter((s) => !/^MOTUL-\d{6}$/.test(s))).toEqual([
      'MOTUL-GP-POWER-4T-10W-30-STANDARD-PACK',
    ]);
  });

  it('two Motul SKUs for one size: one pack, the other SKUs kept in the spec', () => {
    expect(byName('Motul Scooter LE 4T 10W-30').variants).toHaveLength(1);
    expect(byName('Motul Scooter LE 4T 10W-30').spec.otherSkus).toEqual({
      '800 ml': ['MOTUL-115427', 'MOTUL-115267'],
    });
    expect(byName('Motul Scooter LE 4T 10W-30').variants[0]?.sku).toBe('MOTUL-115145');
  });

  it('SKUs with no size (blank or KIT) are left out and listed; a product with none left is a draft', () => {
    expect(labels('Motul 4000 Motion Plus 15W-40')).toEqual(['1 L']);
    const dropped = plan.droppedPacks.filter((d) => d.name === 'Motul 4000 Motion Plus 15W-40');
    expect(dropped.map((d) => d.sku).sort()).toEqual(['115182', '115184']);
    expect(plan.droppedPacks.find((d) => d.sku === '115477')?.reason).toMatch(/no pack size \("KIT"\)/);
    expect(plan.droppedPacks.filter((d) => d.size === '')).toHaveLength(8);
  });

  it('a bulk pack above 210 L is left out; 15 L and 20 L stay; a product with only a bulk pack is a draft', () => {
    const bulk = plan.droppedPacks.find((d) => d.sku === '114645');
    expect(bulk?.reason).toMatch(/bulk pack of 1000 L/);
    expect(plan.drafts.find((d) => d.name === 'Motul GP Power 4T 10W-30')?.reason).toBe('bulk_only');
    expect(labels('Motul Tekma Mega Fleet LD 15W-40')).toEqual(['15 L']);
    expect(labels('Motul Bioclean Liquid')).toEqual(['20 L']);
  });

  it('MRP in paise from the price list; a pack with no MRP is price on request (null) and listed', () => {
    expect(byName('Motul 7100 4T 10W-50').variants.map((v) => [v.model, v.mrpPaise])).toEqual([
      ['1 L', 116000],
      ['1.5 L', 172000],
      ['1.7 L', 193000],
    ]);
    expect(byName('Motul 300V FL Road Racing 5W-30').variants[0]?.mrpPaise).toBeNull();
    const por = plan.priceOnRequest.map((x) => x.sku);
    expect(por).toContain('MOTUL-115240');
    const packsAll = plan.products.flatMap((p) => p.variants);
    expect(packsAll.filter((v) => v.mrpPaise !== null).length + por.length).toBe(packsAll.length);
    // Every one of the 136 SKUs is a pack, a second SKU of a pack, or left out (and listed).
    const secondSkus = plan.products.reduce(
      (n, p) =>
        n +
        Object.values((p.spec.otherSkus ?? {}) as Record<string, string[]>).reduce((m, l) => m + l.length, 0),
      0,
    );
    expect(
      packsAll.length -
        1 /* the placeholder pack of the bulk-only draft */ +
        secondSkus +
        plan.droppedPacks.length,
    ).toBe(136 - 1 /* Timber 150's SKU: the page is left out */);
  });

  it('the pack of a merged page keeps the price and a barcode only when 13 digits are printed', () => {
    expect(byName('Motul LHM+').variants[0]?.barcode).toBe('3374650013534');
    expect(byName('Motul Glass Clean').variants[0]?.barcode).toBeNull();
  });
});

describe('Motul plan: categories, vehicles and drafts', () => {
  it('maps all 100 pages: one category per page, as decided by hand', () => {
    const got: Record<string, string> = {};
    for (const p of plan.products)
      for (const id of p.spec.motulProductIds as string[]) got[id] = p.category.slug;
    for (const s of plan.skipped) got['72800'] = `skipped:${s.reason}`;
    expect(Object.keys(got).length).toBe(100);
    expect(got).toEqual({ ...EXPECTED, '72800': 'skipped:not_automotive' });
  });

  it('uses only existing categories (lubricants children and accessories children), no new one', () => {
    const slugs = new Set(plan.products.map((p) => p.category.slug));
    const lubes = new Set([
      'car-engine-oil',
      'motorcycle-oil',
      'diesel-engine-oil',
      'heavy-duty-oils',
      'gear-oils',
      'brake-fluid-fork-oil',
      'coolants',
      'greases',
      'speciality-oils',
      'tractor-agri-oils',
    ]);
    const acc = new Set([
      'cleaners-shampoos',
      'car-care-products',
      'cloths-accessories',
      'coatings',
      'care-greases',
      'polishes-waxes',
      'aerosol-sprays',
    ]);
    for (const p of plan.products) {
      expect(lubes.has(p.category.slug) || acc.has(p.category.slug)).toBe(true);
      expect(p.category.parent).toBe(lubes.has(p.category.slug) ? 'lubricants' : 'accessories');
    }
    expect(slugs.size).toBe(16);
  });

  it('vehicle types come from Range and the hand rules, never invented', () => {
    expect(rangeVehicleTypes('Car, Motorcycle and scooter, Truck, bus and farm')).toEqual(['4W', '2W']);
    expect(rangeVehicleTypes('Truck, bus and farm')).toEqual([]);
    expect(byName('Motul 7100 4T 10W-40').vehicleTypes).toEqual(['2W']);
    expect(byName('Motul 8000 SUV 5W-30').vehicleTypes).toEqual(['4W']);
    expect(byName('Motul CNG Power Plus 20W-50').vehicleTypes).toEqual(['3W']);
    expect(byName('Motul APP 15W-40 (Auto Power Plus)').vehicleTypes).toEqual(['3W']);
    expect(byName('Motul Tekma Multi 15W-40').vehicleTypes).toEqual([]);
    expect(byName('Motul Motocool Expert').vehicleTypes).toEqual(['2W']);
  });

  it('specs only where the source states them: grade, standards, engine type', () => {
    const gold = byName('Motul 3100 Gold 4T 10W-30');
    expect(gold.spec).toMatchObject({
      grade: '10W-30',
      apiClass: 'SN',
      jasoClass: 'MA2',
      engineType: '4T',
      source: 'motul',
    });
    const v300 = byName('Motul 300V 4T 10W-40');
    expect(v300.spec.apiClass).toBeUndefined();
    expect(v300.spec.jasoClass).toBeUndefined();
    expect(v300.spec.baseType).toBeUndefined();
    expect(byName('Motul Gear Mega 80W-90').spec.apiClass).toBeUndefined();
    expect(byName('Motul DOT 4 Brake Fluid').spec.grade).toBe('DOT 4');
    expect(byName('Motul Fork Oil Factory Line Light/Medium 7.5W').spec.grade).toBe('7.5W');
  });

  it('base oil type is read from the description only when it states it', () => {
    const row = (desc: string) => ({
      ...products.find((p) => p['Product ID'] === '13103')!,
      Description: desc,
    });
    const base = (desc: string) =>
      planMotul({ products: [row(desc)], packs: packs.filter((p) => p['Product ID'] === '13103') })
        .products[0]?.spec.baseType;
    expect(base('A premium mineral engine oil')).toBe('mineral');
    expect(base('Technosynthese 4-stroke oil')).toBe('semi_synthetic');
    expect(base('100% Synthetic Ester based lubricant')).toBe('synthetic');
    expect(base('Fully Synthetic racing lubricant')).toBe('synthetic');
    expect(base('For racing engines')).toBeUndefined();
  });

  it('drafts and their reasons: photos of another product, no photo, bulk, unclear packs, generic photo', () => {
    const reasons = Object.fromEntries(plan.drafts.map((d) => [d.name, d.reason]));
    expect(reasons).toEqual({
      'Motul Bioclean Liquid': 'generic_photo_only',
      'Motul GP Power 4T 10W-30': 'bulk_only',
      'Motul 7100 4T 10W-30': 'no_photo_on_site',
      'Motul Agri Plus 15W-40': 'photo_of_another_product',
      'Motul Agri Super 15W-40': 'photo_of_another_product',
      'Motul C1-C2 Chain Maintenance Kit': 'unclear_packs',
      'Motul Car Care Car Body Microfiber': 'no_photo_on_site',
      'Motul EZ Lube Workshop': 'no_photo_on_site',
      'Motul M1 Helmet & Visor Clean': 'photo_of_another_product',
      'Motul MC Care P3 Tyre Repair': 'no_photo_on_site',
      'Motul MC Care P4 EZ Lube': 'no_photo_on_site',
      'Motul RBF 660 Factory Line': 'photo_of_another_product',
    });
    for (const p of plan.products) expect(p.status === 'draft').toBe(p.photos.length === 0);
  });

  it('photos: Agri Turbo 15W-40 keeps its own picture (the label matches); gallery pictures follow the main one', () => {
    expect(byName('Motul Agri Turbo 15W-40').photos.map((p) => p.file)).toEqual([
      'pictures/Truck, bus and farm/MOTUL AGRI TURBO 15W40.jpg',
    ]);
    expect(byName('Motul 7100 4T 10W-50').photos.map((p) => p.file)).toEqual([
      'pictures/Motorcycle and scooter/MOTUL 7100 4T 10W50.jpg',
      'pictures/Motorcycle and scooter/MOTUL 7100 4T 10W50 - 2.jpg',
      'pictures/Motorcycle and scooter/MOTUL 7100 4T 10W50 - 3.jpg',
    ]);
    expect(byName('Motul Tekma Multi 15W-40').photos).toHaveLength(4);
    for (const p of plan.products.filter((x) => x.photos.length > 0))
      expect(p.photos.every((ph) => ph.alt === p.name && ph.altHi === p.nameHi)).toBe(true);
  });
});

describe('Motul plan: what each product is called (review 2026-12-17)', () => {
  const textsOf = (p: (typeof plan.products)[number]) =>
    [
      p.name,
      p.nameHi,
      p.description,
      p.descriptionHi,
      p.specSummary,
      p.specSummaryHi,
      ...p.highlights,
      ...p.highlightsHi,
      JSON.stringify(p.spec.usedFor ?? []),
    ].join(' | ');
  const bikes = plan.products.filter((p) => p.category.slug === 'motorcycle-oil');
  const isMb = (p: (typeof plan.products)[number]) =>
    p.spec.jasoClass === 'MB' || p.name === 'Motul Scooter Expert 4T 10W-30';

  it('no wet-clutch (MA, MA2 or unstated) motorcycle oil says scooter, in English or Hindi, anywhere the customer or the bot reads', () => {
    const wet = bikes.filter((p) => !isMb(p));
    expect(wet.length).toBe(24);
    for (const p of wet) {
      expect(textsOf(p), p.name).not.toMatch(/scooter|स्कूटर/i);
      expect(p.description.split('\n')[0]).toMatch(/: motorcycle engine oil by Motul\.$/);
      expect(p.descriptionHi.split('\n')[0]).toMatch(/मोटरसाइकिल इंजन ऑयल/);
    }
  });

  it('no JASO MB scooter oil says motorcycle, bike or the motorcycle category label', () => {
    const mb = bikes.filter(isMb);
    expect(mb.map((p) => p.name).sort()).toEqual([
      'Motul GP Matic 4T 10W-40',
      'Motul Scooter Expert 4T 10W-30',
      'Motul Scooter Expert LE 4T 5W-30',
      'Motul Scooter LE 4T 10W-30',
    ]);
    for (const p of mb) {
      expect(textsOf(p), p.name).not.toMatch(/motorcycle|motorbike|\bbikes?\b|मोटरसाइकिल|बाइक/i);
      expect(p.description.split('\n')[0]).toMatch(/: scooter engine oil by Motul\.$/);
      expect(p.specSummary.startsWith('Scooter oil · ')).toBe(true);
      expect(p.specSummaryHi.startsWith('स्कूटर ऑयल · ')).toBe(true);
    }
  });

  it('the first line names each thing exactly, never a category-level "brake fluid or fork oil"', () => {
    const first = (n: string) => byName(n).description.split('\n')[0];
    expect(first('Motul DOT 4 Brake Fluid')).toMatch(/: brake fluid by Motul\.$/);
    expect(first('Motul RBF 660 Factory Line')).toMatch(/: brake and clutch fluid by Motul\./);
    expect(first('Motul Fork Oil Factory Line Light/Medium 7.5W')).toMatch(/: fork oil by Motul\./);
    expect(first('Motul Gear Mega 80W-90')).toMatch(/: gear oil by Motul\./);
    expect(first('Motul Multi CVTF')).toMatch(/: CVT transmission fluid by Motul\./);
    expect(first('Motul Gear Mega UTTO')).toMatch(/tractor transmission and hydraulic oil/);
    expect(first('Motul Motocool Expert')).toMatch(/: ready-to-use motorcycle coolant by Motul\./);
    expect(first('Motul C5 Chain Paste')).toMatch(/: chain paste by Motul\./);
    expect(first('Motul C2 Chain Lube Road')).toMatch(/: chain lubricant spray by Motul\./);
    expect(first('Motul CNG Power Plus 20W-50')).toMatch(/three-wheeler engine and gearbox oil/);
    expect(first('Motul Agri Turbo 15W-40')).toMatch(/: tractor engine oil by Motul\./);
    expect(first('Motul 8000 SUV 5W-30')).toMatch(/: car engine oil by Motul\./);
    for (const p of plan.products) {
      expect(p.description.split('\n')[0], p.name).not.toMatch(
        / or |speciality vehicle product|cleaner or shampoo/,
      );
      expect(p.descriptionHi.split('\n')[0], p.name).not.toMatch(/ या /);
    }
  });

  it('the short summary the bot reads names brake fluid and fork oil exactly, and three-wheeler oils as such', () => {
    expect(byName('Motul DOT 4 Brake Fluid').specSummary).toBe('Brake fluid · DOT 4 · 100 ml');
    expect(byName('Motul DOT 4 Brake Fluid').specSummaryHi).toMatch(/^ब्रेक फ़्लूइड · DOT 4/);
    expect(byName('Motul Fork Oil Factory Line Light/Medium 7.5W').specSummary).toMatch(/^Fork oil · /);
    expect(byName('Motul CNG Power Plus 20W-50').specSummary).toMatch(
      /^Three-wheeler engine and gearbox oil · /,
    );
    expect(
      plan.products.some(
        (p) =>
          p.category.slug === 'brake-fluid-fork-oil' &&
          /Brake fluid and fork oil|ब्रेक फ्लूइड और फ़ोर्क/.test(p.specSummary + p.specSummaryHi),
      ),
    ).toBe(false);
  });

  it('DOT 4 brake fluid shows for bikes as well as cars (all disc and drum systems; the pack list says Multi Segment)', () => {
    expect(byName('Motul DOT 4 Brake Fluid').vehicleTypes).toEqual(['4W', '2W']);
    expect(byName('Motul RBF 660 Factory Line').vehicleTypes).toEqual(['4W', '2W']);
  });
});

describe('Motul plan: texts, Hindi, GST', () => {
  it('has English and Hindi names, descriptions and highlights for every product; Hindi has no stray English', () => {
    expect(planHindiLeftovers(plan)).toEqual([]);
    expect(plan.untranslated).toEqual([]);
    for (const p of plan.products) {
      expect(p.description.length).toBeGreaterThan(60);
      expect(p.descriptionHi).toMatch(/[ऀ-ॿ]/);
      expect(p.nameHi).toMatch(/^मोटुल /);
      expect(p.nameHi).not.toMatch(/Motul/);
      expect(p.highlights).toHaveLength(p.highlightsHi.length);
      expect(p.range.nameHi).toMatch(/^मोटुल /);
    }
  });

  it('writes its own short descriptions: none of the source marketing capitals', () => {
    for (const p of plan.products) expect(p.description).not.toMatch(/\b[A-Z]{5,} [A-Z]{5,} [A-Z]{5,}\b/);
    expect(byName('Motul 3100 Gold 4T 10W-30').description).toMatch(
      /Technosynthese 4-stroke motorcycle engine oil/,
    );
  });

  it('claims no grade the source does not state', () => {
    for (const p of plan.products) {
      const text = `${p.description} ${p.highlights.join(' ')}`;
      for (const [, std] of text.matchAll(/\b(API [A-Z]{2}-?\d?|JASO M[AB]2?|ACEA [A-E]\d|ILSAC GF-\d)/g)) {
        const stated =
          products.find((r) => (p.spec.motulProductIds as string[]).includes(r['Product ID'] ?? ''))
            ?.Standards ?? '';
        const known = `${stated} ${p.description}`;
        expect(known).toContain(std);
      }
    }
    expect(byName('Motul 300V 4T 10W-40').highlights.join(' ')).not.toMatch(/API|JASO|Synthetic/);
    expect(byName('Motul 5100 4T 10W-30').highlights.join(' ')).not.toMatch(/API|JASO/);
  });

  it('GST 18 % on all; oils keep the siblings HSN, care products carry a proposed HSN flagged for confirmation', () => {
    for (const p of plan.products) expect(p.gstRateBp).toBe(1800);
    expect(byName('Motul 7100 4T 10W-40').hsn).toBe('2710');
    expect(byName('Motul Irix Multi Service AP3').hsn).toBe('3403');
    expect(byName('Motul Auto Cool Longlife Premium').hsn).toBe('3820');
    expect(byName('Motul DOT 4 Brake Fluid').hsn).toBe('3819');
    expect(byName('Motul Car & Bike Shampoo').hsn).toBe('3402');
    expect(byName('Motul Car & Bike Shampoo').spec.hsnStatus).toBe('proposed_needs_confirmation');
    expect(byName('Motul 7100 4T 10W-40').spec.hsnStatus).toBeUndefined();
    expect(byName('Motul Petrol System Clean Plus').hsn).toBe('3811');
  });
});

describe('Motul prices: only with an explicit discount, rounded, never above MRP', () => {
  it('parses the percent off MRP into basis points and rejects nonsense', () => {
    expect(parseDiscountPercent('10')).toBe(1000);
    expect(parseDiscountPercent('7.5')).toBe(750);
    expect(parseDiscountPercent('12.25%')).toBe(1225);
    for (const bad of ['', '0', '0.00', '91', '100', '-5', 'ten', '10.123', '1e1', '5 6'])
      expect(() => parseDiscountPercent(bad)).toThrow();
  });

  it('rounds the customer price to the nearest whole rupee, half up, and never above the MRP', () => {
    expect(discountedPaise(71200, 1000)).toBe(64100); // 640.80 -> 641
    expect(discountedPaise(61400, 1000)).toBe(55300); // 552.60 -> 553
    expect(discountedPaise(7200, 1000)).toBe(6500); // 64.80 -> 65
    expect(discountedPaise(7200, 5000)).toBe(3600);
    expect(discountedPaise(10100, 5000)).toBe(5100); // 50.50 -> 51 (half up)
    expect(discountedPaise(7200, 1)).toBe(7200); // 71.9928 -> 72 = the MRP, not above it
    for (const mrp of [7200, 8700, 12800, 71200, 679900, 339000])
      for (const bp of [1, 250, 1000, 3333, 9000]) {
        const price = discountedPaise(mrp, bp);
        expect(price).toBeLessThanOrEqual(mrp);
        expect(price % 100).toBe(0);
        expect(price).toBeGreaterThan(0);
      }
  });

  it('price rows: live products with an MRP only, one per pack, never above the MRP; none for drafts or packs without an MRP', () => {
    const rows = motulPriceRows(plan, 1000);
    const live = plan.products.filter((p) => p.status === 'live').flatMap((p) => p.variants);
    expect(rows).toHaveLength(live.filter((v) => v.mrpPaise !== null).length);
    const draftSkus = new Set(
      plan.products.filter((p) => p.status !== 'live').flatMap((p) => p.variants.map((v) => v.sku)),
    );
    expect(rows.some((r) => draftSkus.has(r.sku))).toBe(false);
    expect(rows.every((r) => r.pricePaise <= r.mrpPaise && r.pricePaise > 0)).toBe(true);
    expect(rows.find((r) => r.sku === 'MOTUL-115131')?.pricePaise).toBe(64100);
    expect(new Set(rows.map((r) => r.sku)).size).toBe(rows.length);
  });

  it('the founder summary says what customers see and shows the price preview only with a discount', () => {
    const off = motulFounderSummary(plan);
    expect(off).toMatch(/Customer prices: OFF/);
    expect(off).toMatch(/Out of stock/);
    const on = motulFounderSummary(plan, { discountBp: 1000 });
    expect(on).toMatch(/--discount 10 %/);
    expect(on).toMatch(/MRP Rs 712 -> Rs 641/);
  });
});

describe('Motul plan: the dealer price (RBP) is never read', () => {
  it('the importer source never names the dealer price file or the RBP column', () => {
    const dir = fileURLToPath(new URL('../src/lube-import/', import.meta.url));
    const files = readdirSync(dir).filter((f) => f.startsWith('motul'));
    const cli = fileURLToPath(new URL('../../../apps/api/src/cli/import-motul.ts', import.meta.url));
    for (const f of [...files.map((x) => join(dir, x)), cli]) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/price_list|RBP\b/i);
    }
  });

  it('a folder with a dealer price file next to the CSVs plans the same, and no RBP value reaches the plan', () => {
    const dir = mkdtempSync(join(tmpdir(), 'motul-plan-'));
    try {
      writeFileSync(join(dir, 'motul_products.csv'), fx('products.csv'));
      writeFileSync(join(dir, 'motul_pack_sizes.csv'), fx('packs.csv'));
      writeFileSync(join(dir, 'motul_price_list_dealer.csv'), 'Product,RBP\n7100 4T 10W-40,424242.42\n');
      mkdirSync(join(dir, 'pictures'));
      const plain = planMotulDir(dir);
      expect(plain.products).toHaveLength(92);
      const text = JSON.stringify(plain) + motulFounderSummary(plain, { discountBp: 1000 });
      expect(text).not.toMatch(/424242|RBP/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
