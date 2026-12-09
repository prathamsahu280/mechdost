/**
 * One-search vehicle index (founder 2026-12-08, design § 1.6 and § 5.4): ranking table over the real seed catalogue,
 * the "every model is found by make + model" property, popular tiles, year chips, the custom pre-fill and the
 * analytics query scrub.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { VehicleFuel } from '../src/account';
import type { VehicleBody } from '../src/vehicle-catalogue';
import {
  analyticsQuery,
  customFromQuery,
  looksPersonal,
  popularVehicles,
  searchVehicleIndex,
  yearChoices,
  type VehicleIndexItem,
} from '../src/vehicle-index';
import type { VehicleType } from '../src/vehicles';
import { pictureShown } from '../src/garage/vehicle-photo';
import { CLIENT_EVENT_SCHEMAS } from '../src/analytics';

interface SeedMake {
  name: string;
  slug: string;
  nameHi: string | null;
  aliases: string[];
  sortOrder: number;
}
interface SeedModel {
  make: string;
  name: string;
  type: VehicleType;
  fuels: VehicleFuel[];
  yearFrom: number;
  yearTo: number | null;
  yearsApprox: boolean;
  discontinued: boolean;
  nameHi: string | null;
  aliases: string[];
  popular: boolean;
  body: VehicleBody;
  slug: string;
}

const seed = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../db/seed/vehicle-catalogue.json', import.meta.url)), 'utf8'),
) as { makes: SeedMake[]; models: SeedModel[] };
const makes = new Map(seed.makes.map((m) => [m.name, m]));
const INDEX: VehicleIndexItem[] = seed.models.map((m) => {
  const mk = makes.get(m.make);
  if (!mk) throw new Error(`make ${m.make} missing`);
  return {
    id: m.slug,
    slug: m.slug,
    makeId: mk.slug,
    make: mk.name,
    makeHi: mk.nameHi,
    makeAliases: mk.aliases,
    name: m.name,
    nameHi: m.nameHi,
    aliases: m.aliases,
    type: m.type,
    body: m.body,
    fuels: m.fuels,
    yearFrom: m.yearFrom,
    yearTo: m.yearTo,
    yearsApprox: m.yearsApprox,
    discontinued: m.discontinued,
    popular: m.popular,
    sort: mk.sortOrder,
  };
});
const top = (q: string, scope: 'all' | VehicleType = 'all') =>
  searchVehicleIndex(INDEX, q, scope)
    .slice(0, 3)
    .map((i) => `${i.make} ${i.name}`);

describe('searchVehicleIndex ranking (real catalogue)', () => {
  it.each([
    ['activa 6g', 'Honda Activa 6G'],
    ['Activa 6G', 'Honda Activa 6G'],
    ['thar', 'Mahindra Thar'],
    ['splendor plus', 'Hero MotoCorp Splendor+'],
    ['maruti swift dzire', 'Maruti Suzuki Swift Dzire'],
    ['honda activa 125', 'Honda Activa 125'],
    ['actva 6g', 'Honda Activa 6G'],
    ['एक्टिवा 125', 'Honda Activa 125'],
  ])('%s → %s first', (q, want) => {
    expect(top(q)[0]).toBe(want);
  });

  it('"activa" puts a current model above the discontinued 2001 Activa', () => {
    const hits = searchVehicleIndex(INDEX, 'activa');
    const first = hits[0];
    expect(first?.discontinued).toBe(false);
  });

  it('a model named in the query ranks above models that only share the make', () => {
    const hits = searchVehicleIndex(INDEX, 'honda shine');
    expect(hits[0]?.name.toLowerCase()).toContain('shine');
  });

  it('a make alone lists that make', () => {
    const hits = searchVehicleIndex(INDEX, 'mahindra', '4W');
    expect(hits.length).toBeGreaterThan(5);
    expect(hits.every((h) => h.make === 'Mahindra')).toBe(true);
  });

  it('the scope filters', () => {
    expect(searchVehicleIndex(INDEX, 'honda', '4W').every((h) => h.type === '4W')).toBe(true);
  });

  it('an empty query gives no rows (the popular tiles show)', () => {
    expect(searchVehicleIndex(INDEX, '  ')).toEqual([]);
  });

  it('property: every catalogue model is found by "make model" within the first 10', () => {
    const missed: string[] = [];
    for (const m of INDEX) {
      const hits = searchVehicleIndex(INDEX, `${m.make} ${m.name}`, 'all', 10);
      if (!hits.some((h) => h.id === m.id)) missed.push(m.slug);
    }
    expect(missed).toEqual([]);
    // 997 full-list searches take ~4 s on an idle machine and more on a busy one (gate run 2026-12-09): own timeout.
  }, 60_000);
});

describe('popularVehicles', () => {
  it('"all" mixes 5 two-wheelers, 1 three-wheeler and 3 cars, all current and popular', () => {
    const p = popularVehicles(INDEX, 'all');
    expect(p.filter((x) => x.type === '2W')).toHaveLength(5);
    expect(p.filter((x) => x.type === '3W')).toHaveLength(1);
    expect(p.filter((x) => x.type === '4W')).toHaveLength(3);
    expect(p.every((x) => x.popular && !x.discontinued)).toBe(true);
  });
  it('a type scope gives up to 9 of that type', () => {
    const p = popularVehicles(INDEX, '4W');
    expect(p.length).toBe(9);
    expect(p.every((x) => x.type === '4W')).toBe(true);
  });
});

describe('yearChoices', () => {
  it('a short span lists every year, newest first, no "Other year"', () => {
    expect(yearChoices({ yearFrom: 2020, yearTo: 2024 }, 2026)).toEqual({
      years: [2024, 2023, 2022, 2021, 2020],
      other: false,
      min: 2020,
      max: 2024,
    });
  });
  it('a long or open span gives the last 6 years and "Other year"', () => {
    const c = yearChoices({ yearFrom: 2001, yearTo: null }, 2026);
    expect(c.years).toEqual([2026, 2025, 2024, 2023, 2022, 2021]);
    expect(c.other).toBe(true);
    expect(c.min).toBe(2001);
  });
  it('a custom vehicle (no model) gets 6 years and "Other year" from 1990', () => {
    const c = yearChoices(null, 2026);
    expect(c.years[0]).toBe(2026);
    expect(c.other).toBe(true);
    expect(c.min).toBe(1990);
  });
});

describe('customFromQuery', () => {
  it('fills the make from the query and keeps the rest as the model', () => {
    const c = customFromQuery('honda shine 100', INDEX);
    expect(c.make).toBe('Honda');
    expect(c.model).toBe('shine 100');
  });
  it('without a known make the whole query is the model', () => {
    expect(customFromQuery('zxq 900', INDEX)).toEqual({
      makeId: null,
      make: '',
      model: 'zxq 900',
      type: null,
    });
  });
});

describe('analyticsQuery', () => {
  it('keeps letters and digits of a vehicle query', () => {
    expect(analyticsQuery('Honda  Shine!!')).toBe('honda shine');
    expect(analyticsQuery('pulsar 220')).toBe('pulsar 220');
    expect(analyticsQuery('x'.repeat(60))).toHaveLength(40);
  });
  // Security review 2026-12-08: digits were counted per word, so a spaced plate or phone number slipped through.
  it.each([
    'call 9876543210',
    '9876 543 210',
    'CG04AB1234',
    'CG 04 AB 1234',
    'cg-04-ab-1234',
    'MH12 1234',
    'ka 05 mn 4321',
  ])('drops the whole query when it looks personal: %s', (q) => {
    expect(looksPersonal(q)).toBe(true);
    expect(analyticsQuery(q)).toBe('');
  });
  it.each(['activa 6g', 'xuv 700', 'apache rtr 160 4v', 'hero splendor plus', 'xtreme 160r'])(
    'keeps vehicle names: %s',
    (q) => {
      expect(looksPersonal(q)).toBe(false);
    },
  );
  it('the server schema refuses a personal no-result query', () => {
    const schema = CLIENT_EVENT_SCHEMAS.vehicle_search_no_result;
    expect(schema.safeParse({ scope: 'all', q_norm: 'cg 04 ab 1234' }).success).toBe(false);
    expect(schema.safeParse({ scope: 'all', q_norm: '9876 543 210' }).success).toBe(false);
    expect(schema.safeParse({ scope: 'all', q_norm: 'honda zz 900' }).success).toBe(true);
  });
});

describe('pictureShown (fallback ladder)', () => {
  const own = (status: 'framed' | 'cutout' | 'hidden') => ({ status });
  it.each([
    ['auto', own('cutout'), true, 'own_cutout'],
    ['auto', own('framed'), true, 'own_full'],
    ['auto', own('hidden'), true, 'catalogue'],
    ['auto', null, false, 'drawing'],
    ['own_cutout', own('framed'), true, 'own_full'],
    ['own_full', own('cutout'), true, 'own_full'],
    ['catalogue', own('cutout'), true, 'catalogue'],
    ['catalogue', own('cutout'), false, 'own_cutout'],
    ['drawing', own('cutout'), true, 'drawing'],
  ] as const)('%s with %j, catalogue %s → %s', (source, o, hasCatalogue, want) => {
    expect(pictureShown({ source, own: o, hasCatalogue })).toBe(want);
  });
});
