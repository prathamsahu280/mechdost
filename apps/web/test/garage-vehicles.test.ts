/**
 * My Garage "My vehicles" (simulation 2026-11-29: B1b one tap deleted a vehicle with its records; B2 the sheet was
 * unreadable; I2 one form for add and edit). Guards: remove only after a confirm and an undo window, the edit sends
 * only what changed through the vehicle API, and every new string exists in English and Hindi.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

const calls: { fn: string; args: unknown[] }[] = [];
vi.mock('../src/lib/data-mode', () => ({ DATA_MODE: 'api' }));
vi.mock('../src/lib/account-api', () => ({
  createVehicle: (...args: unknown[]) => {
    calls.push({ fn: 'create', args });
    return Promise.resolve({ ok: true, data: { id: 'v-new' } });
  },
  updateVehicle: (...args: unknown[]) => {
    calls.push({ fn: 'update', args });
    return Promise.resolve({ ok: true, data: {} });
  },
  removeVehicle: (...args: unknown[]) => {
    calls.push({ fn: 'remove', args });
    return Promise.resolve({ ok: true, data: {} });
  },
}));
vi.mock('../src/demo/session', () => ({
  addVehicle: () => false,
  updateVehicle: () => undefined,
  removeVehicle: () => undefined,
  sessionSnapshot: () => null,
}));

describe('remove asks first and can be undone', () => {
  it('the sheet never deletes by itself: Remove opens a confirm, only its Remove button calls onRemove', () => {
    const sheet = src('components/garage/g-vehicles.tsx');
    expect(sheet).not.toMatch(/removeVehicle/);
    const confirm = sheet.indexOf("t('g_removeYes')");
    const call = sheet.indexOf('onRemove(v)');
    expect(call).toBeGreaterThan(-1);
    // The one onRemove call sits in the confirm's button, right before its label.
    expect(confirm - call).toBeGreaterThan(0);
    expect(confirm - call).toBeLessThan(200);
    expect(sheet.match(/onRemove\(v\)/g)).toHaveLength(1);
  });

  it('the page deletes only when the undo time is up (or the page closes), and Undo cancels it', () => {
    const page = src('components/garage/garage-page.tsx');
    expect(page).toMatch(/export const UNDO_MS = \d{4,}/);
    expect(page).toMatch(/setTimeout\(\(\) => \{\s*void commitRemoval\(v\);\s*\}, UNDO_MS\)/);
    expect(page).toMatch(/const undoRemoval = \(\) => \{\s*clearTimeout\(removeTimer\.current\)/);
    expect(page).not.toMatch(/VehiclesApi|vehicles-demo/);
  });
});

describe('editing a vehicle', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('sends only the changed fields with the version, the plate normalised', async () => {
    const { editVehicleInGarage } = await import('../src/lib/garage/add-vehicle');
    const res = await editVehicleInGarage('en', 'v1', 3, { year: 2019, registration: 'cg 04 ab 1234' });
    expect(res).toEqual({ ok: true });
    expect(calls).toEqual([
      { fn: 'update', args: ['en', 'v1', 3, { year: 2019, registration: 'CG04AB1234' }] },
    ]);
  });

  it('a bad plate is refused before any call; nothing changed sends nothing', async () => {
    const { editVehicleInGarage } = await import('../src/lib/garage/add-vehicle');
    expect(await editVehicleInGarage('en', 'v1', 3, { registration: '12' })).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await editVehicleInGarage('en', 'v1', 3, {})).toEqual({ ok: true });
    expect(calls).toEqual([]);
    await editVehicleInGarage('en', 'v1', 3, { colour: 'red' });
    expect(calls[0]?.args[3]).toEqual({ colour: 'red' });
    calls.length = 0;
    expect(calls).toEqual([]);
  });

  it('adding sends the body style, the odometer the owner typed and the paint (kept on the account)', async () => {
    const { addVehicleToGarage } = await import('../src/lib/garage/add-vehicle');
    await addVehicleToGarage('en', {
      type: '2W',
      make: 'Honda',
      model: 'Activa 6G',
      variant: null,
      year: 2021,
      fuel: 'petrol',
      registration: '',
      bodyStyle: 'scooter',
      odometerKm: 12_450,
      colour: 'blue',
    });
    expect(calls[0]?.args[1]).toMatchObject({
      bodyStyle: 'scooter',
      odometerKm: 12_450,
      year: 2021,
      colour: 'blue',
    });
  });
});

describe('strings', () => {
  const keys = [
    'g_vehiclesTitle',
    'g_vehiclesCount',
    'g_vehiclesAdd',
    'g_vehEdit',
    'g_vehRemove',
    'g_removeAsk',
    'g_removeBody',
    'g_removeYes',
    'g_removeNo',
    'g_removed',
    'g_undo',
    'g_removeFail',
    'g_editTitle',
    'g_saveEdit',
    'g_edited',
    'g_editFail',
    'g_variant',
    'g_regKeep',
    'g_body',
    'g_body_scooter',
    'g_body_motorcycle',
    'g_otherYear',
    'g_odoAdd',
    'g_odoAddHelp',
  ];
  it.each(keys)('%s exists in English and Hindi', (k) => {
    expect((en.garage as Record<string, string>)[k]).toBeTruthy();
    expect((hi.garage as Record<string, string>)[k]).toBeTruthy();
  });
});
