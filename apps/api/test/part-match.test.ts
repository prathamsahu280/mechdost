import { describe, expect, it } from 'vitest';
import { filterByParts, namedParts } from '../src/assistant/part-match';
import { nearMatches } from '../src/assistant/unmatched';
import type { AssistantData, ProductHit } from '../src/assistant/tools';

const hit = (name: string, category: string, spec: string | null = null) => ({ name, category, spec });
const keep = (query: string, hits: ReturnType<typeof hit>[]) =>
  filterByParts(hits, namedParts(query)).map((h) => h.name);

const SKF = [
  hit('Disc Brake Pads', 'Spare parts'),
  hit('Brake Shoes', 'Spare parts'),
  hit('Clutch Plates', 'Spare parts'),
  hit('Pressure Plates', 'Spare parts'),
  hit('Chain & Sprocket Kit', 'Spare parts'),
  hit('Steering Race Kit', 'Spare parts'),
  hit('Wheel Bearing Kit', 'Bearings'),
  hit('Engine Bearing Kit', 'Bearings'),
  hit('Accelerator Cable', 'Spare parts'),
  hit('Brake Cable', 'Spare parts'),
  hit('Clutch Cable', 'Spare parts'),
];
const names = (...n: string[]) => n;

describe('the phrase, not one word (review 2026-12-17)', () => {
  it.each([
    ['clutch plate', names('Clutch Plates', 'Pressure Plates')],
    ['क्लच प्लेट', names('Clutch Plates', 'Pressure Plates')],
    ['clutch cable', names('Clutch Cable')],
    ['क्लच वायर', names('Clutch Cable')],
    ['brake cable', names('Brake Cable')],
    ['brake shoe', names('Brake Shoes')],
    ['ब्रेक शू', names('Brake Shoes')],
    ['brake pad', names('Disc Brake Pads')],
    ['ब्रेक पैड', names('Disc Brake Pads')],
    ['accelerator cable', names('Accelerator Cable')],
    ['race wire', names('Accelerator Cable')],
    ['chain kit', names('Chain & Sprocket Kit')],
    ['chain set', names('Chain & Sprocket Kit')],
    ['chain sprocket', names('Chain & Sprocket Kit')],
    ['steering race', names('Steering Race Kit')],
    ['cone set', names('Steering Race Kit')],
    ['wheel bearing', names('Wheel Bearing Kit')],
    ['engine bearing', names('Engine Bearing Kit')],
    ['bearing', names('Wheel Bearing Kit', 'Engine Bearing Kit')],
    ['clutch', names('Clutch Plates', 'Pressure Plates', 'Clutch Cable')],
    ['cable', names('Accelerator Cable', 'Brake Cable', 'Clutch Cable')],
  ])('%s', (q, expected) => {
    expect(keep(q, SKF).sort()).toEqual([...expected].sort());
  });
});

describe('oil, filter and the fluids', () => {
  const stock = [
    hit('Oil Filter', 'Filters'),
    hit('Servo Pride 10W-30', 'Lubricants'),
    hit('Brake Fluid DOT 4', 'Lubricants'),
    hit('Chain Lube Spray', 'Lubricants'),
    hit('Brake Cleaner 500 ml', 'Lubricants', 'Brake cleaner spray'),
    hit('Aspire 4G+', 'Tyres', 'Tyre for Maruti Swift'),
  ];
  it('"oil filter" is a filter, not an oil', () => {
    expect(keep('oil filter', stock)).toEqual(['Oil Filter']);
  });
  it('"oil and filter" is both', () => {
    expect(keep('oil and filter', stock).sort()).toEqual(
      [
        'Brake Cleaner 500 ml',
        'Brake Fluid DOT 4',
        'Chain Lube Spray',
        'Oil Filter',
        'Servo Pride 10W-30',
      ].sort(),
    );
  });
  it('"chain spray" finds the chain lube', () => {
    expect(keep('chain spray', stock)).toEqual(['Chain Lube Spray']);
  });
  it('"brake oil" finds the brake fluid, not the cleaner', () => {
    expect(keep('brake oil', stock)).toEqual(['Brake Fluid DOT 4']);
  });
  it('a brake cleaner is not a brake pad; a tyre that names the vehicle stays out', () => {
    expect(keep('brake pads for Swift', stock)).toEqual([]);
  });
});

describe('what we sell with no part word is kept, after the matches', () => {
  const stock = [
    hit('NGK CR7HSA', 'Spare parts'),
    hit('Philips H4 Halogen', 'Spare parts'),
    hit('Castrol EDGE', 'Spare parts'),
    hit('Brake Pads Front', 'Spare parts'),
    hit('Aspire 4G+', 'Tyres'),
  ];
  it('brake pads: the match first, then the unnamed products, never the tyre', () => {
    expect(keep('brake pads', stock)).toEqual([
      'Brake Pads Front',
      'NGK CR7HSA',
      'Philips H4 Halogen',
      'Castrol EDGE',
    ]);
  });
  it('no part named: nothing filtered', () => {
    expect(keep('Actisteer', stock)).toHaveLength(5);
  });
});

describe('whole words only (a Clamp is not a lamp)', () => {
  const clamp = hit('Hose Clamp', 'Spare parts');
  const bulb = hit('Philips H4 Halogen Bulb', 'Spare parts');
  it('"bulb": the bulb first, the clamp is just unnamed', () => {
    expect(keep('bulb', [clamp, bulb])).toEqual(['Philips H4 Halogen Bulb', 'Hose Clamp']);
  });
  it('"brake pads": a clamp is not seen as a bulb, so it is kept as unnamed', () => {
    expect(keep('brake pads', [clamp])).toEqual(['Hose Clamp']);
  });
  it('a real lamp or light is still a bulb', () => {
    expect(keep('brake pads', [hit('Head Lamp Assembly', 'Spare parts')])).toEqual([]);
  });
});

describe('strict mode (near suggestions): products with no recognisable part are not suggested', () => {
  const stock = [
    hit('NGK CR7HSA', 'Spare parts'),
    hit('Brake Pads Front', 'Spare parts'),
    hit('Aspire', 'Tyres'),
  ];
  it('only the matches', () => {
    expect(filterByParts(stock, namedParts('brake pads'), { keepUnnamed: false }).map((h) => h.name)).toEqual(
      ['Brake Pads Front'],
    );
  });
  it('no part named: nothing filtered', () => {
    expect(filterByParts(stock, namedParts('Actisteer'), { keepUnnamed: false })).toHaveLength(3);
  });
});

describe('nearMatches: a named part is never suggested with an unrecognisable product', () => {
  const full = (name: string, category: string): ProductHit => ({
    name,
    brand: 'X',
    category,
    priceRupees: 100,
    mrpRupees: 120,
    orderableNow: true,
    fitsVehicleTypes: [],
    spec: null,
    slug: name.toLowerCase().replace(/\W+/gu, '-'),
  });
  const data = {
    searchProducts: () =>
      Promise.resolve([full('NGK CR7HSA', 'Spare parts'), full('Brake Pads Front', 'Spare parts')]),
  } as unknown as AssistantData;
  const ctx = {
    userId: null,
    locale: 'en' as const,
    pincode: null,
    vehicleType: null,
    path: (h: string) => h,
  };
  it('brake pads: only the pads', async () => {
    const near = await nearMatches(data, ctx, 'brake pads for Swift', null, 'batteries');
    expect(near.map((h) => h.name)).toEqual(['Brake Pads Front']);
  });
  it('no part named: unchanged', async () => {
    const near = await nearMatches(data, ctx, 'XYZ-123', null, 'batteries');
    expect(near).toHaveLength(2);
  });
});
