import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { describe, expect, it } from 'vitest';
import { findVehicle, threadFacts } from '../src/assistant/thread-facts';

/**
 * Independent review 2026-12-15 (blocker): finding the vehicle scored every window of every earlier message against every
 * model, rebuilding the query plan each time: 5-9 s for one hostile 300-character message. A sender could stall every
 * reply. The lookup is one cached token index; the work per message is bounded by count and length.
 */
const make = (i: number): VehicleIndexItem => ({
  id: `v${String(i)}`,
  slug: `m${String(i)}`,
  makeId: `mk${String(i % 40)}`,
  make: `Make${String(i % 40)}`,
  makeHi: null,
  makeAliases: [`mk${String(i % 40)}`],
  name: `Model${String(i)} Plus`,
  nameHi: null,
  aliases: [`mod${String(i)}`, `m${String(i)}x`],
  type: i % 3 === 0 ? '4W' : '2W',
  body: 'hatchback',
  fuels: ['petrol'],
  yearFrom: 2010,
  yearTo: null,
  yearsApprox: false,
  discontinued: false,
  popular: i % 7 === 0,
  sort: i % 40,
});
const ITEMS = Array.from({ length: 1000 }, (_, i) => make(i));

const WORDS = [
  'front',
  'wheel',
  'bearing',
  'battery',
  'make3',
  'model77',
  'plus',
  'bike',
  'oil',
  'engine',
  'rate',
  'ke',
  'liye',
];
const hostile = (seed: number) => {
  let s = '';
  for (let i = 0; s.length < 300; i += 1) s += `${WORDS[(i * 7 + seed) % WORDS.length] ?? 'x'} `;
  return s.slice(0, 300);
};

describe('the vehicle lookup is bounded (independent review 2026-12-15)', () => {
  it('1,000 vehicles and 40 hostile 300-character texts: well under 50 ms in total', () => {
    const texts = Array.from({ length: 40 }, (_, i) => hostile(i));
    // Index build included (a fresh copy of the list each time); the fastest of five runs, so a busy machine's scheduling
    // gaps are not counted as work.
    const times = Array.from({ length: 5 }, () => {
      const fresh = [...ITEMS];
      const t0 = performance.now();
      const f = threadFacts(texts, fresh);
      expect(f.position).toBe('wheel');
      return performance.now() - t0;
    });
    expect(Math.min(...times)).toBeLessThan(50);
  });

  it('one very long message is cheap, and a second call reuses the index', () => {
    const long = Array.from({ length: 2000 }, (_, i) => WORDS[i % WORDS.length]).join(' ');
    const t0 = performance.now();
    findVehicle(ITEMS, long);
    findVehicle(ITEMS, long);
    expect(performance.now() - t0).toBeLessThan(25);
  });

  it('still finds a vehicle by model, alias and make plus model', () => {
    expect(findVehicle(ITEMS, 'for my model77 plus')).toBe('Make37 Model77 Plus');
    expect(findVehicle(ITEMS, 'mod123 ke liye')).toBe('Make3 Model123 Plus');
    expect(findVehicle(ITEMS, 'make5 model5 plus')).toBe('Make5 Model5 Plus');
    expect(findVehicle(ITEMS, 'front wheel bearing')).toBeNull();
  });

  it('reads only the latest eight messages and the first 200 characters of each', () => {
    const texts = ['my model1 plus', ...Array.from({ length: 8 }, (_, i) => `x${String(i)}`)];
    expect(threadFacts(texts, ITEMS).vehicle).toBeNull();
    const tail = `${'a '.repeat(150)}model9 plus`;
    expect(threadFacts([tail], ITEMS).vehicle).toBeNull();
  });
});
