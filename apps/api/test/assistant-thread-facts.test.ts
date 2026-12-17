import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guessPartKind } from '../src/assistant/part-kind';
import { findVehicle, nextQuestion, threadFacts } from '../src/assistant/thread-facts';
import { guardUnmatchedReply, unmatchedFallback } from '../src/assistant/unmatched';

/** The words the guard lets out (the mode it worked in is tested separately). */
const guardText = (...a: Parameters<typeof guardUnmatchedReply>) => guardUnmatchedReply(...a).text;

const item = (make: string, name: string, over: Partial<VehicleIndexItem> = {}): VehicleIndexItem => ({
  id: `${make}-${name}`,
  slug: `${make}-${name}-2W`.toLowerCase(),
  makeId: make,
  make,
  makeHi: null,
  makeAliases: [],
  name,
  nameHi: null,
  aliases: [],
  type: '2W',
  body: 'motorcycle',
  fuels: ['petrol'],
  yearFrom: 2010,
  yearTo: null,
  yearsApprox: false,
  discontinued: false,
  popular: true,
  sort: 1,
  ...over,
});
// A slice of the catalogue's own vehicle data (`listVehicleIndex`): the matcher reads items, never a hand-typed list.
const ITEMS: VehicleIndexItem[] = [
  item('Hero', 'Splendor'),
  item('Hero', 'Splendor Plus'),
  item('Honda', 'Activa 6G', { body: 'scooter' }),
  item('Honda', 'Shine'),
  item('Maruti', 'Swift', { type: '4W', body: 'hatchback', nameHi: 'स्विफ्ट', fuels: ['petrol', 'diesel'] }),
  item('Hyundai', 'i20', { type: '4W', body: 'hatchback' }),
  item('Tata', 'Ace', { type: '4W', body: 'pickup' }),
  item('Hyundai', 'Verna', { type: '4W', body: 'sedan' }),
];

describe('vehicle names are recognised from the catalogue vehicle data', () => {
  it.each([
    ['it is for the front wheel of my Splendor', 'Hero Splendor'],
    ['Swift ke liye?', 'Maruti Swift'],
    ['honda activa 6g ke liye', 'Honda Activa 6G'],
    ['मेरी स्विफ्ट के लिए', 'Maruti Swift'],
    ['bearing for i20', 'Hyundai i20'],
  ])('"%s" names %s', (text, label) => {
    expect(findVehicle(ITEMS, text)).toBe(label);
  });
  it.each([
    'it is for the front wheel',
    'need bearing 6309-2RS',
    'ace',
    'for car',
    'battery chahiye',
    'what is the price',
    '',
  ])('"%s" names none (words of parts and chat are never vehicles)', (text) => {
    // "ace" alone is a real model but a three-letter chat word is not taken for one without its make.
    expect(findVehicle(ITEMS, text)).toBeNull();
  });
});

describe('the known facts of the thread', () => {
  it('collects vehicle, position, engine, brand, PIN and part from every earlier message', () => {
    const f = threadFacts(
      [
        'need bearing 6309-2RS',
        'it is for the front wheel of my Splendor',
        'Exide battery, pin 492010, petrol',
      ],
      ITEMS,
    );
    expect(f).toMatchObject({
      vehicle: 'Hero Splendor',
      position: 'wheel',
      engine: 'petrol',
      brand: 'exide',
      pin: '492010',
    });
  });
  it('knows nothing from nothing', () => {
    expect(threadFacts(['hello'], ITEMS)).toEqual({
      vehicle: null,
      vehicleType: null,
      twoWheelerClass: null,
      position: null,
      engine: null,
      brand: null,
      pin: null,
      part: null,
    });
  });
  it.each([
    ['alternator mein lagta hai', 'alternator'],
    ['gearbox ke liye', 'gearbox'],
    ['पहिये में', 'wheel'],
    ['rear wheel', 'wheel'],
  ])('position from "%s"', (text, position) => {
    expect(threadFacts([text], ITEMS).position).toBe(position);
  });
  it.each([
    ['diesel car', 'diesel'],
    ['bike ke liye', 'bike'],
    ['scooter', 'bike'],
    ['petrol gaadi', 'petrol'],
    ['पेट्रोल', 'petrol'],
  ])('engine from "%s"', (text, engine) => {
    expect(threadFacts([text], ITEMS).engine).toBe(engine);
  });
});

describe('the next question is only what is still missing', () => {
  const none = threadFacts([], ITEMS);
  it('a bearing code: where it is fitted first, then the vehicle, then nothing', () => {
    const bearing = guessPartKind('6309-2RS');
    expect(nextQuestion(bearing, none, null)).toBe('bearing');
    expect(nextQuestion(bearing, threadFacts(['front wheel'], ITEMS), null)).toBe('generic');
    expect(nextQuestion(bearing, threadFacts(['front wheel of my Splendor'], ITEMS), null)).toBeNull();
    expect(nextQuestion(bearing, threadFacts(['my Splendor'], ITEMS), null)).toBe('bearing');
  });
  it('an oil grade: the engine, never again when it was said or a vehicle was named', () => {
    const oil = guessPartKind('10W-30');
    expect(nextQuestion(oil, none, null)).toBe('oil');
    expect(nextQuestion(oil, threadFacts(['for my bike'], ITEMS), null)).toBeNull();
    expect(nextQuestion(oil, threadFacts(['for Swift'], ITEMS), null)).toBeNull();
  });
  it('a battery or tyre: the vehicle, a saved vehicle as a yes or no, nothing once named', () => {
    const battery = guessPartKind('40B20L');
    expect(nextQuestion(battery, none, null)).toBe('battery');
    expect(nextQuestion(battery, none, 'Honda Activa')).toBe('saved');
    expect(nextQuestion(battery, threadFacts(['Swift'], ITEMS), 'Honda Activa')).toBeNull();
    expect(nextQuestion(guessPartKind('185/65 R15'), none, null)).toBe('tyre');
  });
  it('an unrecognised part: the vehicle, then the part itself, then nothing', () => {
    expect(nextQuestion(null, none, null)).toBe('generic');
    expect(nextQuestion(null, threadFacts(['Swift'], ITEMS), null)).toBe('part');
    expect(nextQuestion(null, threadFacts(['brake pad for Swift'], ITEMS), null)).toBeNull();
  });
});

describe('the fixed fallback asks only what is missing', () => {
  const facts = threadFacts(['need bearing 6309-2RS', 'it is for the front wheel of my Splendor'], ITEMS);
  it('conversation 1: the Splendor was just named, so no vehicle question, only the link follows', () => {
    const text = unmatchedFallback('en', {
      guess: guessPartKind('6309-2RS'),
      nearShown: true,
      savedVehicle: null,
      facts,
    });
    expect(text).not.toMatch(/which vehicle|vehicle and model/iu);
    expect(text).not.toMatch(/\?/u);
    expect(text).toContain("couldn't find that exact one yet");
  });
  it.each(['hi', 'hinglish'] as const)('%s: the same', (style) => {
    const text = unmatchedFallback(style, {
      guess: guessPartKind('6309'),
      nearShown: false,
      savedVehicle: null,
      facts,
    });
    expect(text).not.toMatch(/\?/u);
  });
  it('the guard keeps the model words and asks nothing more when nothing is missing', () => {
    const out = guardText(
      'The 6309-2RS is not in our catalogue. These bearings may fit your Splendor, please check them.',
      'en',
      { guess: guessPartKind('6309-2RS'), nearShown: true, savedVehicle: null, facts },
    );
    expect(out).toBe(
      "I couldn't find that exact one yet. These bearings may fit your Splendor, please check them.",
    );
  });
  it('and still asks when something useful is missing', () => {
    const out = guardText("We don't have it.", 'en', {
      guess: guessPartKind('40B20L'),
      nearShown: false,
      savedVehicle: null,
      facts: threadFacts([], ITEMS),
    });
    expect(out).toContain('Which vehicle and model is it for?');
  });
});

describe('the vehicle type of the thread: the latest message that names a vehicle decides (review 2026-12-16, B1)', () => {
  const typeOf = (texts: string[]) => threadFacts(texts, ITEMS).vehicleType ?? null;
  it.each([
    [['Exide battery for Activa 6G'], '2W'],
    [['bike ke liye oil'], '2W'],
    [['मेरी बाइक के लिए तेल'], '2W'],
    [['स्कूटर की बैटरी चाहिए'], '2W'],
    [['I have a Swift', 'oil chahiye'], '4W'],
    [['car battery'], '4W'],
    [['auto rickshaw battery chahiye'], '3W'],
    // The later vehicle replaces the earlier one.
    [['bike ke liye oil', 'Swift ke liye oil'], '4W'],
    [['Swift ke liye oil', 'Activa 6G ke liye bhi'], '2W'],
  ])('%j is %s', (texts, type) => {
    expect(typeOf(texts)).toBe(type);
  });
  it.each([
    // The reviewer's failing inputs: a later vehicle we cannot type clears the earlier one.
    [['bike ke liye oil', 'my Fortuner needs engine oil']],
    [['my bike chain is loose', 'tractor battery chahiye Exide']],
    [['Activa 6G', 'mera tractor ke liye battery']],
    [['Swift', 'inverter battery chahiye']],
    [['Swift', 'truck battery chahiye']],
    [['Swift', 'genset battery']],
    [['Swift', 'commercial vehicle battery']],
    [['bike ke liye oil', 'Fortuner ke liye oil']],
    [['bike', 'ट्रैक्टर की बैटरी']],
    [['bike', 'इन्वर्टर बैटरी चाहिए']],
    [['Exide battery']],
    [[]],
  ])('%j has no type: nothing is filtered', (texts) => {
    expect(typeOf(texts)).toBeNull();
  });
  it.each([
    [['Exide battery for Activa 6G', 'and the price?']],
    [['Exide battery for Activa 6G', '492001']],
    [['bike ke liye oil', 'price for 492001']],
    [['bike ke liye oil', 'my order status?']],
    [['bike ke liye oil', 'kitne din mein aayega?']],
    [['bike ke liye oil', 'Exide ka rate?']],
  ])('a follow-up that names no vehicle keeps the earlier type: %j', (texts) => {
    expect(typeOf(texts)).toBe('2W');
  });
});

describe('words that are not a vehicle never clear the vehicle type (review 2026-12-17)', () => {
  const typeOf = (texts: string[], items = ITEMS) => threadFacts(texts, items).vehicleType ?? null;
  it.each([
    'battery for my business',
    'oil for installation',
    'it is for warranty',
    'my doubt is about the grade',
    'गाड़ी के लिए तेल',
    'गाडी के लिए तेल',
    'मेरे वाहन के लिए तेल',
    'for my garage',
    'for my shop',
    'meri dukan ke liye',
  ])('after "bike ke liye oil", "%s" keeps 2W', (text) => {
    expect(typeOf(['bike ke liye oil', text])).toBe('2W');
  });
  it.each([
    'for my business Fortuner',
    'for my office Fortuner',
    'for my service Thar',
    'my service problem Fortuner',
    'for my shop and business Fortuner',
  ])('skip words are skipped and the words after them are checked: "%s" clears it', (text) => {
    expect(typeOf(['Activa 6G ke liye battery', text])).toBeNull();
  });
  it.each(['for my business', 'for installation, 10 batteries', 'for my service', 'my service problem'])(
    'skip words alone keep the type: "%s"',
    (text) => {
      expect(typeOf(['Activa 6G ke liye battery', text])).toBe('2W');
    },
  );
  it('a real model we do not know still clears it', () => {
    expect(typeOf(['bike ke liye oil', 'my Fortuner'])).toBeNull();
  });
});

describe('the real vehicle catalogue seed (packages/db/seed/vehicle-catalogue.json)', () => {
  interface SeedMake {
    name: string;
    nameHi: string | null;
    aliases: string[];
    sortOrder: number;
  }
  interface SeedModel {
    make: string;
    name: string;
    type: '2W' | '3W' | '4W';
    nameHi: string | null;
    aliases: string[];
    body: VehicleIndexItem['body'];
    fuels: VehicleIndexItem['fuels'];
    slug: string;
    popular: boolean;
  }
  const seed = JSON.parse(
    readFileSync(new URL('../../../packages/db/seed/vehicle-catalogue.json', import.meta.url), 'utf8'),
  ) as { makes: SeedMake[]; models: SeedModel[] };
  const items: VehicleIndexItem[] = seed.models.map((m) => {
    const make = seed.makes.find((k) => k.name === m.make);
    return item(m.make, m.name, {
      slug: m.slug,
      nameHi: m.nameHi,
      aliases: m.aliases,
      type: m.type,
      body: m.body,
      fuels: m.fuels,
      popular: m.popular,
      makeHi: make?.nameHi ?? null,
      makeAliases: make?.aliases ?? [],
    });
  });
  it.each([
    ['my Splendor', '2W'],
    ['my Activa', '2W'],
    ['Exide battery for Activa', '2W'],
    ['meri Splendor ke liye battery', '2W'],
    ['my Swift', '4W'],
  ])('"%s" is %s', (text, type) => {
    expect(threadFacts([text], items).vehicleType ?? null).toBe(type);
  });
});
