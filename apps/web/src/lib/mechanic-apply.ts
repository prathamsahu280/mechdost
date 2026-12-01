import { MECHANIC_SERVICE_RADII_KM, type MechanicServiceRadiusKm } from '@mechdost/shared/partner-codes';
import type { MechanicApplication } from '@mechdost/shared/partners';
import {
  USTAAD_SEGMENT_CODES,
  USTAAD_WORK_CODES,
  type UstaadSpecialityCode,
} from '@mechdost/shared/ustaad/codes';

/**
 * The structured "Apply as a mechanic" answers (founder 2026-12-01: experience and skills are selected, not typed).
 * Pure helpers so the rules are unit-tested without rendering the form.
 */
export interface MechanicDraft {
  name: string;
  pincode: string;
  specialities: UstaadSpecialityCode[];
  /** Kept as the chosen option text until submit (an empty choice is not 0). */
  yearsClaimed: string;
  serviceRadiusKm: MechanicServiceRadiusKm | null;
  note: string;
  consent: boolean;
}

export type MechanicField =
  'name' | 'pincode' | 'specialities' | 'yearsClaimed' | 'serviceRadiusKm' | 'consent';
export type MechanicErrorKey =
  'errName' | 'errPincode' | 'mechErrSkills' | 'mechErrYears' | 'mechErrRadius' | 'errConsent';

export const MECHANIC_RADII = MECHANIC_SERVICE_RADII_KM;
export const MECHANIC_YEARS = Array.from({ length: 61 }, (_, i) => i);

export function emptyMechanicDraft(): MechanicDraft {
  return {
    name: '',
    pincode: '',
    specialities: [],
    yearsClaimed: '',
    serviceRadiusKm: null,
    note: '',
    consent: false,
  };
}

/** Errors in field order (the form focuses the first). Vehicle type and work are both required. */
export function mechanicErrors(d: MechanicDraft): Partial<Record<MechanicField, MechanicErrorKey>> {
  const e: Partial<Record<MechanicField, MechanicErrorKey>> = {};
  if (d.name.trim().length < 2) e.name = 'errName';
  if (!/^[1-9]\d{5}$/.test(d.pincode)) e.pincode = 'errPincode';
  const has = (codes: readonly UstaadSpecialityCode[]) => codes.some((c) => d.specialities.includes(c));
  if (!has(USTAAD_SEGMENT_CODES) || !has(USTAAD_WORK_CODES)) e.specialities = 'mechErrSkills';
  const years = Number(d.yearsClaimed);
  if (d.yearsClaimed.trim() === '' || !Number.isInteger(years) || years < 0 || years > 60)
    e.yearsClaimed = 'mechErrYears';
  if (d.serviceRadiusKm === null) e.serviceRadiusKm = 'mechErrRadius';
  if (!d.consent) e.consent = 'errConsent';
  return e;
}

/** The request body; only call after `mechanicErrors` is empty. */
export function mechanicBody(d: MechanicDraft): MechanicApplication {
  const note = d.note.trim();
  return {
    name: d.name.trim(),
    pincode: d.pincode,
    specialities: [...new Set(d.specialities)],
    yearsClaimed: Number(d.yearsClaimed),
    serviceRadiusKm: d.serviceRadiusKm ?? MECHANIC_SERVICE_RADII_KM[0],
    ...(note ? { note } : {}),
  };
}
