import { normaliseRegistration, type VehicleFuel } from '@mechdost/shared/account';
import type { BodyStyle, GaragePaint } from '@mechdost/shared/garage';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { addVehicle, removeVehicle, sessionSnapshot, updateVehicle } from '@/demo/session';
import {
  createVehicle,
  removeVehicle as removeVehicleApi,
  updateVehicle as updateVehicleApi,
} from '../account-api';
import type { VehicleEditPatch } from './page-model';
import { DATA_MODE } from '../data-mode';

export interface NewVehicle {
  type: VehicleType;
  make: string;
  model: string;
  variant: string | null;
  year: number;
  fuel: VehicleFuel;
  registration: string;
  /** Two-wheelers: scooter or motorcycle (the parts list follows it); null for other types. */
  bodyStyle: BodyStyle | null;
  /** The meter reading now, when the owner typed one. */
  odometerKm: number | null;
  /** The paint picked when parking, kept on the account (founder 2026-11-30). */
  colour: GaragePaint;
  /** Vehicle picker (founder 2026-12-01): catalogue ids, or `custom` when typed under "Other". */
  catalogue?: { makeId: string | null; modelId: string | null; custom: boolean };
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
      ...(v.variant ? { variant: v.variant } : {}),
      year: v.year,
      registration,
      ...(v.bodyStyle ? { bodyStyle: v.bodyStyle } : {}),
      ...(v.odometerKm === null ? {} : { odometerKm: v.odometerKm }),
      colour: v.colour,
      ...(v.catalogue
        ? {
            vehicleMakeId: v.catalogue.makeId,
            vehicleModelId: v.catalogue.modelId,
            vehicleCustom: v.catalogue.custom,
          }
        : {}),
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
    odometerKm: v.odometerKm ?? 0,
  });
  const last = sessionSnapshot()?.vehicles.at(-1);
  return ok && last ? { ok: true, id: last.id } : { ok: false, reason: 'full' };
}

export type EditResult = { ok: true } | { ok: false; reason: 'invalid' | 'failed' };

/** "Save changes" on the edit form: the changed fields only, through the API (with the version read) or the demo. */
export async function editVehicleInGarage(
  locale: string,
  id: string,
  version: number,
  patch: VehicleEditPatch,
): Promise<EditResult> {
  if (Object.keys(patch).length === 0) return { ok: true };
  let registration: string | null | undefined;
  if (patch.registration !== undefined) {
    registration = normaliseRegistration(patch.registration);
    if (registration === null) return { ok: false, reason: 'invalid' };
  }
  const { registration: _typed, catalogue, ...rest } = patch;
  if (DATA_MODE === 'api') {
    const res = await updateVehicleApi(locale, id, version, {
      ...rest,
      ...(catalogue
        ? {
            vehicleMakeId: catalogue.makeId,
            vehicleModelId: catalogue.modelId,
            vehicleCustom: catalogue.custom,
          }
        : {}),
      ...(registration === undefined ? {} : { registration }),
    });
    return res.ok ? { ok: true } : { ok: false, reason: 'failed' };
  }
  updateVehicle(id, {
    ...(rest.type ? { type: rest.type } : {}),
    ...(rest.make ? { make: rest.make } : {}),
    ...(rest.model ? { model: rest.model } : {}),
    ...(typeof rest.year === 'number' ? { year: rest.year } : {}),
    ...(rest.fuel ? { fuel: DEMO_FUEL[rest.fuel] } : {}),
    ...(registration ? { registration } : {}),
  });
  return { ok: true };
}

/** Removes a vehicle for good (after the owner confirmed and the undo time ran out). */
export async function removeVehicleFromGarage(locale: string, id: string, version: number): Promise<boolean> {
  if (DATA_MODE === 'api') return (await removeVehicleApi(locale, id, version)).ok;
  removeVehicle(id);
  return true;
}
