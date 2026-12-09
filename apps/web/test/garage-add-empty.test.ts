import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addStepMissing, EMPTY_ADD_DRAFT, type AddDraft } from '../src/lib/garage/page-model';

/**
 * Founder 2026-11-30 (Q-GAR-ADDPRESET): "start it empty". A new vehicle starts with nothing chosen (the approved demo
 * pre-picked TVS Jupiter, 2024, petrol, which a hurried owner could save by mistake). Next stays unavailable until the
 * step's choices are made; editing keeps the vehicle's values.
 */
const NOW = new Date('2026-11-30T12:00:00Z');
const full: AddDraft = { type: '2W', make: 'Honda', model: 'Activa', year: 2022, fuel: 'petrol' };

describe('add vehicle starts empty', () => {
  it('the empty draft has nothing chosen', () => {
    expect(EMPTY_ADD_DRAFT).toEqual({ type: null, make: null, model: null, year: null, fuel: null });
  });

  it('step 1 needs a type, then a make of two letters or more', () => {
    expect(addStepMissing(1, EMPTY_ADD_DRAFT, NOW)).toBe('type');
    expect(addStepMissing(1, { ...EMPTY_ADD_DRAFT, type: '2W' }, NOW)).toBe('make');
    // "Other" make with nothing typed yet is still missing, not "unset vs custom" confusion.
    expect(addStepMissing(1, { ...EMPTY_ADD_DRAFT, type: '2W', make: '' }, NOW)).toBe('make');
    expect(addStepMissing(1, { ...EMPTY_ADD_DRAFT, type: '2W', make: 'H' }, NOW)).toBe('make');
    expect(addStepMissing(1, { ...EMPTY_ADD_DRAFT, type: '2W', make: 'Honda' }, NOW)).toBeNull();
  });

  it('step 2 needs a model, a valid year and a fuel, in that order', () => {
    const s1 = { ...EMPTY_ADD_DRAFT, type: '2W' as const, make: 'Honda' };
    expect(addStepMissing(2, s1, NOW)).toBe('model');
    expect(addStepMissing(2, { ...s1, model: '  ' }, NOW)).toBe('model');
    expect(addStepMissing(2, { ...s1, model: 'Activa' }, NOW)).toBe('year');
    expect(addStepMissing(2, { ...s1, model: 'Activa', year: 1980 }, NOW)).toBe('year');
    expect(addStepMissing(2, { ...s1, model: 'Activa', year: Number.NaN }, NOW)).toBe('year');
    expect(addStepMissing(2, { ...s1, model: 'Activa', year: 2022 }, NOW)).toBe('fuel');
    expect(addStepMissing(2, full, NOW)).toBeNull();
  });

  it('the sheet no longer pre-picks TVS Jupiter 2024 petrol for a new vehicle', () => {
    const sheet = readFileSync(join(__dirname, '..', 'src', 'components', 'garage', 'g-add.tsx'), 'utf8');
    expect(sheet).not.toMatch(/\?\? 'TVS'|\?\? 'Jupiter'|\?\? 2024|\?\? 'petrol'/);
    // Add vehicle v2 (2026-12-08): nothing is preset; a missing year is said only after "Park in bay" was pressed,
    // tied to the Year group, and Park refuses without a year and a fuel.
    expect(sheet).toContain('aria-describedby={yearErr ? `${base}-yerr` : undefined}');
    expect(sheet).toMatch(/year === null \|\| fuelNow === null/);
  });
});
