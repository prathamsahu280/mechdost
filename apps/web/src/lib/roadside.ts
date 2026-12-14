import type { RsaProblemType, RsaSettings } from '@mechdost/shared/rsa';
import type { RsaStatus } from '@mechdost/shared/state';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { adminApi, type AdminResult, type ResponseSchema } from './admin-api';

/**
 * Roadside assistance on the web (spec 22): the shapes the API sends and the calls the screens make. Real mode calls
 * the API (`adminApi` carries the Firebase token and returns the API's error code); the browser demo has its own store
 * (`@/demo/roadside`) with the same shapes, so the pages are the same in both. Nothing here holds a location after the
 * request page is left.
 */
export interface RoadsideAvailability {
  available: boolean;
  reason: 'RSA_NOT_AVAILABLE' | 'RSA_OUT_OF_AREA' | 'RSA_CLOSED' | 'RSA_NO_RESPONDER_NEARBY' | null;
  cityCode: string | null;
  centroid: { lat: number; lng: number } | null;
  vehicleTypes: VehicleType[];
  advancePaise: Partial<Record<VehicleType, number>>;
  problemTypes: RsaProblemType[];
  sosPhone: string | null;
}

export interface RoadsideBill {
  lines: {
    kind: string;
    description: string;
    quantity: number;
    unitPricePaise: number;
    totalPaise: number;
  }[];
  totalPaise: number;
  advancePaise: number;
  balancePaise: number;
  overpaidPaise: number;
  balanceMethod: string | null;
}

export interface RoadsideView {
  code: string;
  status: RsaStatus;
  version: number;
  vehicleType: VehicleType;
  problemType: RsaProblemType | null;
  pincode: string;
  advancePaise: number;
  advancePaid: boolean;
  cancelReason: string | null;
  responder: { workshopName: string; workshopNameHi: string | null } | null;
  arrivalCode: string | null;
  bill: RoadsideBill | null;
  /** A question about the bill is open with support; the balance stays payable. */
  disputeOpen: boolean;
  /** The city switched "Question this bill" on. */
  disputeAvailable: boolean;
  timeline: { status: RsaStatus; at: string }[];
  refunds: {
    amountPaise: number;
    stage: 'under_review' | 'processing' | 'refunded' | 'declined' | 'failed';
  }[];
}

export interface RoadsideQueueItem {
  code: string;
  status: RsaStatus;
  version: number;
  vehicleType: string;
  problemType: string | null;
  pincode: string;
  waitingSeconds: number;
  workshopName: string | null;
  responderKind?: 'workshop' | 'mechanic' | null;
  offerExpiresAt: string | null;
  attempts: number;
  disputed: boolean;
}

export interface RoadsideSuggestion {
  /** `workshopId` is the workshop id or, for a mechanic, the application id (also `mechanicId`). */
  kind?: 'workshop' | 'mechanic';
  mechanicId?: string | null;
  pincode?: string | null;
  samePin?: boolean;
  workshopId: string;
  name: string;
  nameHi: string | null;
  distanceM: number | null;
  acceptRate: number;
}

export interface RoadsideOffer {
  code: string;
  vehicleType: string;
  problemType: RsaProblemType | null;
  pincode: string;
  distanceM: number | null;
  expiresAt: string;
}

export interface RoadsideJob {
  code: string;
  status: RsaStatus;
  version: number;
  vehicleType: string;
  problemType: RsaProblemType | null;
  pincode: string;
  addressLine: string | null;
  lat: number;
  lng: number;
  advancePaise: number;
  totalPaise: number | null;
  balancePaise: number | null;
}

export interface RoadsideOptIn {
  workshopId: string;
  name: string;
  nameHi: string | null;
  enabled: boolean;
  radiusKm: number;
  vehicleTypes: VehicleType[];
  problemTypes: RsaProblemType[];
  towing: boolean;
  version: number;
}

export interface RoadsideWorkshopOverview {
  offers: RoadsideOffer[];
  jobs: RoadsideJob[];
  optIns: RoadsideOptIn[];
}

export interface MechanicRoadsideProfile {
  applicationId: string;
  name: string;
  pincode: string | null;
  switchedOn: boolean;
  standingOk: boolean;
  enabled: boolean;
  availableNow: boolean;
  vehicleTypes: VehicleType[];
  problemTypes: RsaProblemType[];
  version: number;
}

export interface RoadsideMechanicOverview {
  offers: RoadsideOffer[];
  jobs: RoadsideJob[];
  profiles: MechanicRoadsideProfile[];
}

export type RoadsideSettings = RsaSettings;

/** The API's answer is trusted for its shape only after this object check; the screens read named fields. */
export function shape<T>(): ResponseSchema<T> {
  return {
    safeParse: (v) =>
      typeof v === 'object' && v !== null ? { success: true, data: v as T } : { success: false },
  };
}

export function roadsideCall<T>(
  locale: string,
  path: string,
  init: Parameters<typeof adminApi>[3] = {},
): Promise<AdminResult<T>> {
  return adminApi<T>(locale, path, shape<T>(), init);
}

const KNOWN_ERRORS = [
  'RSA_NOT_AVAILABLE',
  'RSA_OUT_OF_AREA',
  'RSA_CLOSED',
  'RSA_NO_RESPONDER_NEARBY',
  'RSA_VEHICLE_NOT_OFFERED',
  'RSA_PROBLEM_NOT_OFFERED',
  'RSA_ALREADY_OPEN',
  'RSA_NOT_PAYABLE',
  'PINCODE_NOT_SERVED',
  'AUTH_REQUIRED',
  'STALE_REQUEST',
  'STALE_SETTINGS',
  'WRONG_STEP',
  'OFFER_EXPIRED',
  'WORKSHOP_NOT_ELIGIBLE',
  'RESPONDER_NOT_ELIGIBLE',
  'MECHANIC_NOT_ELIGIBLE',
  'ROADSIDE_MECHANICS_OFF',
  'ARRIVAL_CODE_WRONG',
  'ARRIVAL_CODE_LOCKED',
  'RSA_PINCODE_UNKNOWN',
  'BILL_TOO_LARGE',
  'RSA_NOT_BILLED',
  'RSA_DISPUTE_OPEN',
  'RSA_DISPUTE_OFF',
  'ARRIVAL_CODE_NOT_LOCKED',
  'RSA_LOCATION_OUTSIDE',
  'PAYMENT_METHOD_UNAVAILABLE',
  'NOTHING_TO_PAY',
  'UNAVAILABLE',
  'NETWORK',
  'VALIDATION',
] as const;

/** The `roadside.err_*` message key of an API error code (unknown codes get the generic one). */
export function roadsideErrorKey(code: string): string {
  return (KNOWN_ERRORS as readonly string[]).includes(code) ? `err_${code}` : 'err_generic';
}

/** Status steps the customer sees, in order (the side exits are shown as their own state). */
export const CUSTOMER_STEPS = [
  'requested',
  'accepted',
  'arrived',
  'in_progress',
  'billed',
  'completed',
] as const;

/** Where a status sits on the customer's steps (offered and en route belong to the step before them). */
export function stepIndex(status: RsaStatus): number {
  // Exhaustive (no `default`): a new roadside state fails the type check here instead of landing on a wrong step.
  switch (status) {
    case 'awaiting_payment':
      return -1;
    case 'requested':
    case 'offered':
    case 'cancelled':
      return 0;
    case 'accepted':
    case 'en_route':
      return 1;
    case 'arrived':
      return 2;
    case 'in_progress':
      return 3;
    case 'billed':
      return 4;
    case 'completed':
      return 5;
  }
}

/**
 * The line under the status title. A cancelled request that never had its advance paid (the customer dropped it
 * before paying) must not promise a refund, so it has its own wording.
 */
export function rsaStatusHintKey(
  status: RsaStatus,
  advancePaid: boolean,
): `statusHint_${RsaStatus}` | 'statusHint_cancelled_unpaid' {
  return status === 'cancelled' && !advancePaid ? 'statusHint_cancelled_unpaid' : `statusHint_${status}`;
}

/**
 * Why a workshop's roadside opt-in cannot be saved yet (the API needs 1-3 vehicle types, at least one problem type and a
 * radius of 1-50 km; switching off is the "Take roadside jobs" switch, never an emptied list). `roadside.*` key or null.
 */
export function optInProblem(s: {
  radiusKm: number;
  vehicleTypes: readonly string[];
  problemTypes: readonly string[];
}): 'err_optInVehicles' | 'err_optInProblems' | 'err_optInRadius' | null {
  if (s.vehicleTypes.length === 0) return 'err_optInVehicles';
  if (s.problemTypes.length === 0) return 'err_optInProblems';
  if (!Number.isInteger(s.radiusKm) || s.radiusKm < 1 || s.radiusKm > 50) return 'err_optInRadius';
  return null;
}
