import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * Founder 2026-12-01: "have the users select their vehicles … give an others option". Source guards: every real-mode
 * vehicle form renders the shared picker (never a bare make/model text box again), sends the catalogue ids, and the
 * pages that host it ship the picker's messages; the picker keeps the combobox pattern and the "Other" option; every
 * picker and admin string exists in English and Hindi.
 */
const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

const FORMS = [
  { file: 'components/workshops/booking-form-api.tsx', surface: 'service_request' },
  { file: 'components/roadside/roadside-request.tsx', surface: 'roadside' },
];

describe('vehicle picker wiring', () => {
  // "Add vehicle" v2 (founder 2026-12-08): one search over make and model (GFind on the vehicle index) instead of the
  // make → model picker; it still sends the catalogue ids or the typed names and the finished-pick event.
  it('the garage add sheet uses the one-search FIND step and sends the pick', () => {
    const code = src('components/garage/g-add.tsx');
    expect(code).toMatch(/<GFind/);
    expect(code).toMatch(/trackPickCompleted\('garage'/);
    expect(code).toMatch(/modelId: chosen\.item\.id/);
    expect(code).toMatch(/custom: true/);
    expect(src('components/garage/g-find.tsx')).toMatch(/role="combobox"/);
  });

  it.each(FORMS)('$file renders the picker for its surface and sends the pick', ({ file, surface }) => {
    const code = src(file);
    expect(code).toMatch(/<VehiclePicker/);
    expect(code).toContain(`surface="${surface}"`);
    expect(code).toMatch(/trackPickCompleted\(/);
  });

  it('the booking form has no free-text vehicle box and sends ids or the typed names', () => {
    const code = src('components/workshops/booking-form-api.tsx');
    expect(code).not.toMatch(/name="vehicle"/);
    expect(code).not.toMatch(/SavedVehiclePicker/);
    for (const key of [
      'vehicleMakeId',
      'vehicleModelId',
      'vehicleCustom',
      'vehicleMakeName',
      'vehicleModelName',
    ])
      expect(code).toContain(key);
  });

  it('My Garage no longer carries a hard-coded make list', () => {
    expect(src('lib/garage/page-model.ts')).not.toMatch(/export const POPULAR/);
    expect(src('components/garage/g-add.tsx')).not.toMatch(/POPULAR/);
  });

  it('the pages that host a picker ship its messages', () => {
    for (const page of [
      'app/[locale]/workshops/page.tsx',
      'app/[locale]/workshops/[slug]/page.tsx',
      'app/[locale]/roadside/page.tsx',
      'app/[locale]/garage/layout.tsx',
      'app/[locale]/admin/layout.tsx',
    ])
      expect(src(page), page).toContain("'vehiclePicker'");
    expect(src('app/[locale]/admin/layout.tsx')).toContain("'adminVehicles'");
  });

  it('the picker keeps the combobox pattern, the Other option and no Zod in the browser', () => {
    const picker = src('components/vehicles/vehicle-picker.tsx');
    for (const attr of [
      'role="combobox"',
      'aria-expanded',
      'aria-controls',
      'aria-activedescendant',
      'role="listbox"',
      'role="option"',
    ])
      expect(picker).toContain(attr);
    expect(picker).toContain("t('other')");
    expect(src('lib/vehicle-catalogue-api.ts')).not.toMatch(/from 'zod'|vehicle-catalogue-api'/);
  });
});

describe('vehicle picker copy', () => {
  it.each(['vehiclePicker', 'adminVehicles'] as const)('%s has the same keys in English and Hindi', (ns) => {
    const e = Object.keys(en[ns]).sort();
    const h = Object.keys(hi[ns]).sort();
    expect(h).toEqual(e);
    for (const k of h) expect((hi[ns] as Record<string, string>)[k]).not.toBe('');
  });

  it('every body code has a label', () => {
    for (const b of [
      'scooter',
      'motorcycle',
      'moped',
      'auto_passenger',
      'auto_cargo',
      'e_rickshaw',
      'hatchback',
      'sedan',
      'suv',
      'muv',
      'van',
      'pickup',
    ])
      expect(Object.keys(en.adminVehicles)).toContain(`body_${b}`);
  });
});
