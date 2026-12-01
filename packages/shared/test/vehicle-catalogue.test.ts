/**
 * Vehicle picker logic (founder 2026-12-01): Hinglish- and typo-tolerant search, the picker's pure state machine
 * (type → make → model → optional year and fuel; "Other" at make or model; My Garage one-tap chips), the snapshot text
 * and the masked plate.
 */
import { describe, expect, it } from 'vitest';
import {
  editDistance,
  initialPickerState,
  maskPlate,
  normaliseVehicleText,
  pickerReducer,
  pickerResult,
  searchVehicleItems,
  vehicleCustomKey,
  vehiclePickText,
  vehicleSlug,
  vehicleSoundKey,
  vehicleYears,
  type PickerAction,
  type PickerState,
} from '../src/vehicle-catalogue';

const item = (name: string, aliases: string[] = [], popular = false, nameHi: string | null = null) => ({
  name,
  aliases,
  popular,
  nameHi,
});
const MODELS = [
  item('Splendor+', ['splendor plus', 'स्प्लेंडर'], true),
  item('Passion Pro', ['passion'], true),
  item('HF Deluxe', ['hf'], true),
  item('Glamour'),
  item('Activa 6G', ['activa', 'एक्टिवा'], true),
  item('Dzire', ['swift dzire', 'desire']),
  item('Wagon R', ['wagonr']),
  item('Scorpio-N', ['scorpio n']),
  item('Ape City+', ['tempo', 'auto']),
];
const names = (q: string) => searchVehicleItems(MODELS, q).map((m) => m.name);

describe('normalising', () => {
  it('reads "+" as plus, drops punctuation and case', () => {
    expect(normaliseVehicleText('  Splendor+ ')).toBe('splendor plus');
    expect(normaliseVehicleText('Scorpio-N')).toBe('scorpio n');
    expect(normaliseVehicleText('एक्टिवा')).toBe('एक्टिवा');
  });
  it('gives Hinglish spellings the same sound key', () => {
    expect(vehicleSoundKey('splender')).toBe(vehicleSoundKey('splendor'));
    expect(vehicleSoundKey('dezire')).toBe(vehicleSoundKey('dzire'));
    expect(vehicleSoundKey('wagan r')).toBe(vehicleSoundKey('wagon r'));
  });
  it('edit distance counts a swap as one', () => {
    expect(editDistance('pulsar', 'plusar')).toBe(1);
    expect(editDistance('activa', 'activa')).toBe(0);
    expect(editDistance('abc', 'xyzxyz', 2)).toBe(3);
  });
});

describe('search', () => {
  it('keeps the list order for an empty query', () => {
    expect(names('')[0]).toBe('Splendor+');
  });
  it('finds by prefix, word and alias', () => {
    expect(names('spl')[0]).toBe('Splendor+');
    expect(names('pro')).toContain('Passion Pro');
    expect(names('desire')[0]).toBe('Dzire');
    expect(names('tempo')[0]).toBe('Ape City+');
  });
  it('tolerates Hinglish and typos', () => {
    expect(names('splender')[0]).toBe('Splendor+');
    expect(names('activaa')[0]).toBe('Activa 6G');
    expect(names('scorpioo')[0]).toBe('Scorpio-N');
    expect(names('wagonr')[0]).toBe('Wagon R');
    expect(names('glamor')[0]).toBe('Glamour');
  });
  it('matches Devanagari aliases', () => {
    expect(names('एक्टिवा')[0]).toBe('Activa 6G');
  });
  it('finds nothing for unrelated text', () => {
    expect(names('zzzz')).toEqual([]);
  });
});

describe('picker state machine', () => {
  const run = (actions: PickerAction[], start: PickerState = initialPickerState('2W')) =>
    actions.reduce(pickerReducer, start);
  const honda = { id: 'mk-honda', name: 'Honda' };
  const activa = { id: 'md-activa', name: 'Activa 6G', fuels: ['petrol' as const] };

  it('needs a make and a model; year and fuel are optional; a single fuel is chosen for the person', () => {
    expect(pickerResult(run([{ kind: 'make', make: honda }]))).toBeNull();
    const s = run([
      { kind: 'make', make: honda },
      { kind: 'model', model: activa },
    ]);
    expect(s.fuel).toBe('petrol');
    expect(pickerResult(s)).toMatchObject({
      makeId: 'mk-honda',
      modelId: 'md-activa',
      make: 'Honda',
      model: 'Activa 6G',
      custom: false,
      year: null,
    });
  });

  it('a new make clears the model; the same make keeps it', () => {
    const s = run([
      { kind: 'make', make: honda },
      { kind: 'model', model: activa },
      { kind: 'make', make: honda },
    ]);
    expect(s.model?.id).toBe('md-activa');
    expect(run([{ kind: 'make', make: { id: 'x', name: 'TVS' } }], s).model).toBeNull();
  });

  it('a new type clears everything', () => {
    const s = run([
      { kind: 'make', make: honda },
      { kind: 'model', model: activa },
      { kind: 'type', type: '4W' },
    ]);
    expect(s).toEqual(initialPickerState('4W'));
  });

  it('"Other" make types both names and flags custom', () => {
    const s = run([
      { kind: 'makeOther' },
      { kind: 'makeText', text: 'Zoomo' },
      { kind: 'modelText', text: 'Rider X' },
    ]);
    expect(s.modelOther).toBe(true);
    expect(pickerResult(s)).toMatchObject({ makeId: null, modelId: null, make: 'Zoomo', custom: true });
  });

  it('"Other" model keeps the catalogue make', () => {
    const s = run([
      { kind: 'make', make: honda },
      { kind: 'modelOther' },
      { kind: 'modelText', text: 'Activa 7G' },
    ]);
    expect(pickerResult(s)).toMatchObject({
      makeId: 'mk-honda',
      modelId: null,
      model: 'Activa 7G',
      custom: true,
    });
  });

  it('a typed make of one letter is not enough', () => {
    const s = run([{ kind: 'makeOther' }, { kind: 'makeText', text: 'Z' }, { kind: 'modelText', text: 'X' }]);
    expect(pickerResult(s)).toBeNull();
  });

  it('a My Garage chip is one tap; "Another vehicle" goes back to an empty pick', () => {
    const s = run([
      {
        kind: 'saved',
        saved: { id: 'v1', type: '4W', make: 'Maruti Suzuki', model: 'Swift', fuel: 'petrol', year: 2019 },
      },
    ]);
    expect(s.type).toBe('4W');
    expect(pickerResult(s)).toMatchObject({ savedVehicleId: 'v1', make: 'Maruti Suzuki', year: 2019 });
    expect(pickerResult(run([{ kind: 'another' }], s))).toBeNull();
  });

  it('caps typed text at the column sizes', () => {
    const s = run([{ kind: 'makeOther' }, { kind: 'makeText', text: 'x'.repeat(99) }]);
    expect(s.makeText).toHaveLength(40);
  });
});

describe('text helpers', () => {
  it('builds the snapshot text without repeating the make', () => {
    expect(vehiclePickText({ make: 'Honda', model: 'Activa 6G', year: 2021 })).toBe('Honda Activa 6G 2021');
    expect(vehiclePickText({ make: 'Honda', model: 'Honda Shine', year: null })).toBe('Honda Shine');
  });
  it('groups typed entries by normalised names', () => {
    expect(vehicleCustomKey('2W', 'HONDA', 'Activa-7G')).toBe(vehicleCustomKey('2W', 'honda', 'activa 7g'));
  });
  it('makes slugs and year ranges', () => {
    expect(vehicleSlug('Splendor+')).toBe('splendor-plus');
    expect(vehicleYears({ yearFrom: 2009, yearTo: 2021, yearsApprox: true })).toBe('~2009–2021');
    expect(vehicleYears({ yearFrom: 2020, yearTo: null, yearsApprox: false })).toBe('2020–');
  });
  it('masks the middle of a plate', () => {
    expect(maskPlate('CG04 AB 1234')).toBe('CG04 •• 1234');
    expect(maskPlate(null)).toBeNull();
  });
});
