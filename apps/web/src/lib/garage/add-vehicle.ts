import { normaliseRegistration, type VehicleFuel } from '@mechdost/shared/account';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { addVehicle, sessionSnapshot } from '@/demo/session';
import { createVehicle } from '../account-api';
import { DATA_MODE } from '../data-mode';

export interface NewVehicle {
  type: VehicleType;
  make: string;
  model: string;
  year: number;
  fuel: VehicleFuel;
  registration: string;
}

/** The browser demo keeps four fuels; the API's five map onto them. */
const DEMO_FUEL = {
  petrol: 'petrol',
  diesel: 'diesel',
  cng_lpg: 'cng',
  hybrid: 'petrol',
  electric: 'ev',
} as const;

export type AddResult = { ok: true; id: string } | { ok: false; reason: 'full' | 'invalid' | 'failed' };

/**
 * "Park in bay": saves a new vehicle, in the browser demo or through the API (the same two paths the vehicle forms
 * use), and answers its id so the page can open that bay and keep the chosen paint for it.
 */
export async function addVehicleToGarage(locale: string, v: NewVehicle): Promise<AddResult> {
  const registration = v.registration.trim() === '' ? null : normaliseRegistration(v.registration);
  if (v.registration.trim() !== '' && registration === null) return { ok: false, reason: 'invalid' };
  if (DATA_MODE === 'api') {
    const res = await createVehicle(locale, {
      type: v.type,
      fuel: v.fuel,
      make: v.make,
      model: v.model,
      year: v.year,
      registration,
    });
    return res.ok ? { ok: true, id: res.data.id } : { ok: false, reason: 'failed' };
  }
  const ok = addVehicle({
    type: v.type,
    make: v.make,
    model: v.model,
    year: v.year,
    fuel: DEMO_FUEL[v.fuel],
    registration: registration ?? '',
    odometerKm: 0,
  });
  const last = sessionSnapshot()?.vehicles.at(-1);
  return ok && last ? { ok: true, id: last.id } : { ok: false, reason: 'full' };
}
