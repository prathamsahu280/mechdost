/**
 * SKF plan (founder 2026-12-17): reading the list (title rows, side columns, "1,035", en dashes, BOM), splitting the
 * printed models, merging a part across rows, conflicts, the price rules, and the English and Hindi texts of the 22 parts.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  fitOf,
  loadVehicleCatalogue,
  parseSkfCsv,
  planSkf,
  skfFounderSummary,
  skfHindiLeftovers,
  splitModels,
  VehicleIndex,
  typeLabel,
} from '../src/skf-import';

const text = (name: string) => readFileSync(new URL(`./fixtures/skf/${name}`, import.meta.url), 'utf8');
const vehicles = loadVehicleCatalogue();
const index = new VehicleIndex(vehicles);
const real = planSkf({ file: parseSkfCsv('skf-list.csv', text('skf-list.csv')), vehicles });
const edge = planSkf({ file: parseSkfCsv('edge.csv', text('edge.csv')), vehicles });
const by = (plan: typeof real, partNo: string) => {
  const p = plan.products.find((x) => x.spec.skfPartNo === partNo);
  if (!p) throw new Error(`no ${partNo}`);
  return p;
};

describe('reading the list', () => {
  it('finds the header after the title rows, ignores the side columns, reads all 22 rows', () => {
    const f = parseSkfCsv('skf-list.csv', text('skf-list.csv'));
    expect(f.problems).toEqual([]);
    expect(f.rows).toHaveLength(22);
    expect(f.rows[0]).toMatchObject({
      partNo: 'VKWB 1719',
      mrpPaise: 25500,
      sellingPaise: 12800,
      segment: '2W',
    });
    expect(f.rows.map((r) => r.type)).not.toContain('Tabs in this file');
  });

  it('reads "1,035" as 103500 paise and keeps an en dash type', () => {
    const f = parseSkfCsv('skf-list.csv', text('skf-list.csv'));
    expect(f.rows.find((r) => r.partNo === 'VKWJ 60035')?.mrpPaise).toBe(103500);
    expect(f.rows.find((r) => r.partNo === 'VKWM 1000')?.type).toBe('Cables – Accelerator');
  });

  it('reports a row it cannot read, never guesses it, and skips side-column-only rows', () => {
    const f = parseSkfCsv('edge.csv', text('edge.csv'));
    expect(f.problems.map((p) => p.code).sort()).toEqual(['BAD_MRP', 'NO_PART_NO']);
    expect(f.skippedEmpty).toBe(1);
  });

  it('refuses a file without the header and says so', () => {
    const f = parseSkfCsv('x.csv', 'a,b\n1,2\n');
    expect(f.rows).toEqual([]);
    expect(f.problems[0]?.code).toBe('NO_HEADER');
  });
});

describe('models', () => {
  it('splits "Splendor/+/NXG" into Splendor, Splendor+, Splendor NXG (NXG joined only because the catalogue knows it)', () => {
    const t = splitModels('Splendor/+/NXG');
    expect(t.map((x) => x.text)).toEqual(['Splendor', 'Splendor+', 'NXG']);
    const fit = fitOf(index, { segment: '2W', make: 'Hero', model: 'Splendor/+/NXG' });
    expect(fit.models.map((m) => m.label)).toEqual(['Splendor', 'Splendor+', 'Splendor NXG']);
    expect(fit.fitment.map((f) => `${f.make} ${f.model}`)).toEqual(
      expect.arrayContaining(['Hero Honda Splendor', 'Hero MotoCorp Splendor+', 'Hero Honda Splendor NXG']),
    );
  });

  it('leaves a model that is not in the catalogue, or has a printed qualifier, unmatched', () => {
    const fit = fitOf(index, { segment: '2W', make: 'Hero', model: 'Super Splendor (BS-6), Nonexistent 9' });
    expect(fit.fitment).toEqual([]);
    expect(fit.unmatched.map((u) => u.reason)).toEqual(['qualifier_printed', 'not_in_catalogue']);
  });

  it('matches only exact names: an alias is not enough', () => {
    expect(fitOf(index, { segment: '2W', make: 'Hero', model: 'splender' }).fitment).toEqual([]);
  });

  it('a model in a list of makes is matched only when exactly one printed make has it', () => {
    const fit = fitOf(index, {
      segment: '2W',
      make: 'Hero / Honda / TVS / Yamaha / Bajaj',
      model: 'Glamour, Unicorn',
    });
    expect(fit.fitment.every((f) => f.basis === 'printed_make_list')).toBe(true);
    expect(fit.fitment.map((f) => f.model)).toEqual(expect.arrayContaining(['Glamour', 'Unicorn']));
  });

  it('no vehicle segment (CV, General) means no fit line', () => {
    const fit = fitOf(index, { segment: 'CV', make: 'Tata', model: 'Ace' });
    expect(fit.fitment).toEqual([]);
    expect(fit.unmatched[0]?.reason).toBe('no_vehicle_segment');
  });

  it('type labels', () => {
    expect(typeLabel('Bearing – Wheel Bearing Kit')).toBe('Wheel Bearing Kit');
    expect(typeLabel('Cables – Accelerator')).toBe('Accelerator Cable');
    expect(typeLabel('Brake Shoes')).toBe('Brake Shoes');
  });
});

describe('merge, conflicts and prices', () => {
  it('merges one part across rows (with and without the space) and joins the vehicles', () => {
    const p = by(edge, 'VKWJ 60010');
    expect(p.variant.sku).toBe('SKF-VKWJ60010');
    expect(p.compatibility).toContain('Splendor');
    expect(p.compatibility).toContain('Shine');
    expect(p.name).toBe('SKF Chain & Sprocket Kit VKWJ 60010'); // two makes: no "for" clause
    expect(edge.mergedRows).toBe(2);
  });

  it('a part with two prices is reported and NOT imported', () => {
    expect(edge.conflicts.find((c) => c.partNo === 'VKWM 1000')?.field).toBe('selling_price');
    expect(edge.products.find((x) => x.spec.skfPartNo === 'VKWM 1000')).toBeUndefined();
    expect(edge.priceIssues.some((i) => i.code === 'TWO_PRICES' && i.partNo === 'VKWM 1000')).toBe(true);
  });

  it('a selling price above the MRP is not set; one under 40% is set but flagged', () => {
    expect(edge.priceIssues.find((i) => i.partNo === 'VKAD 4022')?.code).toBe('ABOVE_MRP');
    expect(edge.priceRows.map((r) => r.partNo)).not.toContain('VKAD 4022');
    expect(edge.priceIssues.find((i) => i.partNo === 'VKAD 5000')).toMatchObject({
      code: 'UNDER_40_PERCENT',
      blocked: false,
    });
    expect(edge.priceRows.map((r) => r.partNo)).toContain('VKAD 5000');
    // The product still imports with its MRP.
    expect(by(edge, 'VKAD 4022').variant.mrpPaise).toBe(23700);
  });

  it('a type with no category rule is not imported and is listed', () => {
    expect(edge.unmappedTypes).toEqual([{ type: 'Gasket Magic', parts: ['VKWD 6099'] }]);
  });

  it('selling price stays out of the public fields: only private spec.skfPrice holds it', () => {
    const p = by(real, 'VKWB 1719');
    expect(p.spec.skfPrice).toMatchObject({ sellingPaise: 12800 });
    expect(p.variant.mrpPaise).toBe(25500);
  });
});

describe('held parts', () => {
  it('a held part number is skipped and reported, with or without the space', () => {
    const held = planSkf({
      file: parseSkfCsv('skf-list.csv', text('skf-list.csv')),
      vehicles,
      hold: ['VKWY63000', 'vkwy 83000', 'VKXX 1'],
    });
    expect(held.products).toHaveLength(20);
    expect(held.products.map((p) => p.spec.skfPartNo)).not.toContain('VKWY 63000');
    expect(held.held.map((h) => h.partNo)).toEqual(['VKWY 63000', 'VKWY 83000']);
    expect(held.holdNotFound).toEqual(['VKXX 1']);
    expect(held.priceRows.map((r) => r.partNo)).not.toContain('VKWY 63000');
    expect(skfFounderSummary(held)).toContain('Held back');
  });
});

describe('names read naturally', () => {
  it('writes "Splendor Y2K, Splendor Plus" and one spelling of CD 100', () => {
    expect(by(real, 'VKWJ 60013').name).toBe(
      'SKF Chain & Sprocket Kit VKWJ 60013 for Hero Splendor Y2K, Splendor Plus',
    );
    expect(by(real, 'VKWJ 60013').nameHi).toContain('स्प्लेंडर Y2K, स्प्लेंडर प्लस');
    expect(by(real, 'VKWM 2201').name).toBe(
      'SKF Engine Bearing Kit VKWM 2201 for Hero CD 100, CD 100 SS, Dawn and more',
    );
    for (const p of real.products) {
      expect(p.name + p.nameHi + (p.compatibility ?? '') + (p.compatibilityHi ?? '')).not.toMatch(/CD100/);
    }
  });

  it('"Splendor Plus" is the catalogue model Splendor+', () => {
    expect(by(real, 'VKWJ 60013').spec.fitment).toEqual(
      expect.arrayContaining([expect.objectContaining({ model: 'Splendor+' })]),
    );
  });
});

describe('VKAD 4022 front and rear (SKF price list, brake safety)', () => {
  it('says which end each model takes, in English and Hindi, only for the listed models', () => {
    const p = by(real, 'VKAD 4022');
    const en =
      'Front: Splendor+, Splendor iSmart. Rear: Karizma, Hunk, Achiever. Front and rear: Glamour, Passion X Pro, Pleasure';
    expect(p.description).toContain(en);
    expect(p.highlights).toContain(en);
    expect(p.descriptionHi).toContain(
      'आगे: स्प्लेंडर+, स्प्लेंडर iSmart। पीछे: करिज्मा, हंक, अचीवर। आगे और पीछे: ग्लैमर, पैशन X प्रो, प्लेज़र',
    );
    expect(p.highlights).toHaveLength(p.highlightsHi.length);
    expect(p.highlights.length).toBeLessThanOrEqual(8);
    expect((p.spec.fittingEnds as { source: string }).source).toContain('SKF');
  });

  it('says the contents plainly (never "front and rear brake shoe set") and the summary carries the fitting ends', () => {
    const p = by(real, 'VKAD 4022');
    const ends =
      'Front on Splendor+, Splendor iSmart; rear on Karizma, Hunk, Achiever; front and rear on Glamour, Passion X Pro, Pleasure';
    expect(p.specSummary).toBe(`VKAD 4022 · 1 set of brake shoes (2 pieces) · ${ends}`);
    expect(p.specSummaryHi).toBe(
      'VKAD 4022 · 1 ब्रेक शू सेट (2 नग) · आगे में: स्प्लेंडर+, स्प्लेंडर iSmart; पीछे में: करिज्मा, हंक, अचीवर; आगे और पीछे में: ग्लैमर, पैशन X प्रो, प्लेज़र',
    );
    const customerText = [
      p.description,
      p.descriptionHi,
      p.specSummary,
      p.specSummaryHi,
      ...p.highlights,
      ...p.highlightsHi,
    ].join('\n');
    expect(customerText).not.toMatch(/F&R|front and rear brake shoe|फ्रंट और रियर ब्रेक शू/i);
    expect(p.highlights).toContain('Contents: 1 set of brake shoes (2 pieces)');
    expect(p.highlightsHi).toContain('इसमें: 1 ब्रेक शू सेट (2 नग)');
    // The Front / Rear lines come first.
    expect(p.highlights[0]).toMatch(/^Front: /);
    expect(p.description.indexOf('Front: Splendor+')).toBeLessThan(p.description.indexOf('Contents:'));
    expect(p.descriptionHi.indexOf('आगे: स्प्लेंडर+')).toBeLessThan(p.descriptionHi.indexOf('इसमें:'));
    // The founder's text stays in a private key only.
    expect(p.spec.printedApplication).toBe('F&R brake shoe set (2 nos)');
    expect(p.spec.application).toBe('1 set of brake shoes (2 pieces)');
  });

  it('other parts keep their own contents and summary', () => {
    expect(by(real, 'VKAD 3900').specSummary).toBe('VKAD 3900 · Brake pad set (2 nos)');
    expect(by(real, 'VKAD 3900').spec.printedApplication).toBeUndefined();
  });

  it('other parts get no front and rear text', () => {
    expect(by(real, 'VKAD 3900').description).not.toContain('Front:');
  });
});

describe('the 22 parts', () => {
  it('plans 22 live products, no photos, 18 % GST, one pack each', () => {
    expect(real.products).toHaveLength(22);
    expect(real.priceRows).toHaveLength(22);
    expect(real.priceIssues).toEqual([]);
    expect(real.conflicts).toEqual([]);
    expect(real.unmappedTypes).toEqual([]);
    for (const p of real.products) {
      expect(p.status).toBe('live');
      expect(p.photos).toEqual([]);
      expect(p.gstRateBp).toBe(1800);
      expect(p.vehicleTypes).toEqual(['2W']);
      expect(p.variants).toHaveLength(1);
      expect(p.highlights).toHaveLength(p.highlightsHi.length);
    }
  });

  it('names the brake shoe as the brief asks', () => {
    const p = by(real, 'VKAD 4022');
    expect(p.name).toBe('SKF Brake Shoes VKAD 4022 for Hero Splendor+, Splendor iSmart, Glamour and more');
    expect(p.category.slug).toBe('brake-pads-shoes');
    expect(p.hsn).toBe('8714');
    expect(p.compatibility).toContain('Passion X Pro');
    expect(p.nameHi).toContain('ब्रेक शू');
    expect(p.nameHi).toContain('स्प्लेंडर');
  });

  it('every Hindi text has no English words outside brand, model and code names', () => {
    expect(real.untranslated).toEqual([]);
    expect(skfHindiLeftovers(real)).toEqual([]);
  });

  it('a list of makes gets no "for" clause in the name (it does not say which model belongs to which make)', () => {
    expect(by(real, 'VKWB 1719').name).toBe('SKF Wheel Bearing Kit VKWB 1719');
    expect(by(real, 'VKAD 3900').name).toBe('SKF Disc Brake Pads VKAD 3900');
    expect(by(real, 'VKWB 1719').compatibility).toContain('CD Deluxe');
  });

  it('reads the kit contents in Hindi naturally', () => {
    expect(by(real, 'VKWD 6022').specSummaryHi).toBe('VKWD 6022 · 5 का सेट');
    expect(by(real, 'VKWJ 60010').specSummaryHi).toBe('VKWJ 60010 · 1 चेन + 2 स्प्रोकेट');
  });

  it('puts bearing numbers in the specs', () => {
    expect(by(real, 'VKWM 2201').spec.bearingNumbers).toEqual(['6203', '6001']);
    expect(by(real, 'VKWB 1719').spec.bearingNumbers).toEqual(['6301-RS1']);
  });

  it('has a founder summary with categories, prices and nothing skipped', () => {
    const s = skfFounderSummary(real);
    expect(s).toContain('Products planned: 22');
    expect(s).toContain('Selling price');
    expect(s).toContain('Rows skipped: 0');
  });
});
