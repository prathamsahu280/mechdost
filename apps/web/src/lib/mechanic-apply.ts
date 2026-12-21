import { isChhattisgarhPin } from './service-pincodes';
import { MECHANIC_SERVICE_RADII_KM, type MechanicServiceRadiusKm } from '@mechdost/shared/partner-codes';
import type { MechanicApplication } from '@mechdost/shared/partners';
import {
  USTAAD_MAX_SPECIALITIES,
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
  /** The "areas you serve" PINs besides the base PIN (founder 2026-12-21). */
  servicePincodes: string[];
  note: string;
  consent: boolean;
}

export type MechanicField =
  'name' | 'pincode' | 'specialities' | 'yearsClaimed' | 'serviceRadiusKm' | 'consent';
export type MechanicErrorKey =
  | 'errName'
  | 'errPincode'
  | 'mechErrPincodeOutside'
  | 'mechErrSkills'
  | 'mechErrSkillsMax'
  | 'mechErrYears'
  | 'mechErrRadius'
  | 'errConsent';

export const MECHANIC_RADII = MECHANIC_SERVICE_RADII_KM;
export const MECHANIC_YEARS = Array.from({ length: 61 }, (_, i) => i);

export function emptyMechanicDraft(): MechanicDraft {
  return {
    name: '',
    pincode: '',
    specialities: [],
    yearsClaimed: '',
    serviceRadiusKm: null,
    servicePincodes: [],
    note: '',
    consent: false,
  };
}

/** Errors in field order (the form focuses the first). Vehicle type and work are both required. */
export function mechanicErrors(d: MechanicDraft): Partial<Record<MechanicField, MechanicErrorKey>> {
  const e: Partial<Record<MechanicField, MechanicErrorKey>> = {};
  if (d.name.trim().length < 2) e.name = 'errName';
  if (!/^[1-9]\d{5}$/.test(d.pincode)) e.pincode = 'errPincode';
  else if (!isChhattisgarhPin(d.pincode)) e.pincode = 'mechErrPincodeOutside';
  const has = (codes: readonly UstaadSpecialityCode[]) => codes.some((c) => d.specialities.includes(c));
  if (!has(USTAAD_SEGMENT_CODES) || !has(USTAAD_WORK_CODES)) e.specialities = 'mechErrSkills';
  else if (d.specialities.length > USTAAD_MAX_SPECIALITIES) e.specialities = 'mechErrSkillsMax';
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
    ...(d.servicePincodes.length > 0 ? { servicePincodes: d.servicePincodes } : {}),
    ...(note ? { note } : {}),
  };
}

/** The message to show for a failed submit: a locale key plus its values (codes come from the API, never its text). */
export interface MechanicSubmitError {
  key:
    | 'mechErrPincodeOutside'
    | 'mechErrPhone'
    | 'mechErrOpen'
    | 'mechErrRateMinutes'
    | 'mechErrRateHours'
    | 'mechErrInvalid'
    | 'mechErrGeneric';
  values?: { minutes: number } | { hours: number };
}

export function mechanicSubmitError(failure: {
  status: number;
  code: string;
  retryAfterSeconds?: number;
}): MechanicSubmitError {
  if (failure.code === 'PINCODE_OUTSIDE_REGION') return { key: 'mechErrPincodeOutside' };
  if (failure.code === 'VERIFICATION_REQUIRED') return { key: 'mechErrPhone' };
  if (failure.code === 'APPLICATION_OPEN') return { key: 'mechErrOpen' };
  if (failure.code === 'VALIDATION') return { key: 'mechErrInvalid' };
  if (failure.status === 429 || failure.code === 'RATE_LIMITED') {
    const minutes = Math.max(1, Math.ceil((failure.retryAfterSeconds ?? 3600) / 60));
    return minutes >= 120
      ? { key: 'mechErrRateHours', values: { hours: Math.ceil(minutes / 60) } }
      : { key: 'mechErrRateMinutes', values: { minutes } };
  }
  return { key: 'mechErrGeneric' };
}
