/**
 * Workshop inspection (My Garage v3; spec 07, design 2026-11-29): the parts a workshop checks on a vehicle it
 * holds, the body it sends, and the words for the API's answers.
 *
 * The part codes below are a subset of the catalogue the API tracks (`packages/db/seed/garage-parts.json`; a test
 * keeps them in step); the buckets are the shared condition codes. The form keeps a measurement as value and unit
 * word; `toApiBody` turns it into the endpoint's body (`measurementValue`, in mm, volts or percent).
 */
import { adminApi } from '@/lib/admin-api';
import { parseOdometerKm } from '@/lib/service-views';
import { CONDITION_BUCKETS, type ConditionBucket } from '@mechdost/shared/garage/codes';
import type { ServiceRequestStatus } from '@mechdost/shared/state';
import type { VehicleType } from '@mechdost/shared/vehicles';

export const INSPECTION_NOTE_MAX = 200;

export const INSPECTION_BUCKETS = CONDITION_BUCKETS;
export type InspectionBucket = ConditionBucket;
export type MeasureUnit = 'mm' | 'percent' | 'volt';

export interface InspectionCheck {
  partCode: string;
  measurement?: { value: number; unit: MeasureUnit };
  bucket?: InspectionBucket;
  note?: string;
}
export interface InspectionBody {
  odometerKm: number;
  checks: InspectionCheck[];
}

export interface InspectionPart {
  code: string;
  en: string;
  hi: string;
  /** Present when the part can be measured in two minutes; the 4 buckets are always possible. */
  unit?: MeasureUnit;
  /** Largest value accepted for the measurement (a typing slip, not the part's spec). */
  max?: number;
}

const mm = (max: number) => ({ unit: 'mm' as const, max });
const P = {
  engine_oil: { code: 'engine_oil', en: 'Engine oil', hi: 'इंजन ऑयल' },
  oil_filter: { code: 'oil_filter', en: 'Oil filter', hi: 'ऑयल फ़िल्टर' },
  air_filter: { code: 'air_filter', en: 'Air filter', hi: 'एयर फ़िल्टर' },
  cabin_filter: { code: 'cabin_filter', en: 'Cabin (AC) filter', hi: 'केबिन (एसी) फ़िल्टर' },
  spark_plug: { code: 'spark_plug', en: 'Spark plug', hi: 'स्पार्क प्लग' },
  brake_pads2: { code: 'brake_pads', en: 'Brake pads (disc)', hi: 'ब्रेक पैड (डिस्क)', ...mm(20) },
  brake_pads4: { code: 'brake_pads', en: 'Brake pads', hi: 'ब्रेक पैड', ...mm(20) },
  brake_shoes: { code: 'brake_shoes', en: 'Brake shoes (drum)', hi: 'ब्रेक शू (ड्रम)', ...mm(20) },
  brake_discs: { code: 'brake_discs', en: 'Brake discs', hi: 'ब्रेक डिस्क' },
  brake_fluid: {
    code: 'brake_fluid',
    en: 'Brake fluid',
    hi: 'ब्रेक फ़्लूइड',
    unit: 'percent' as const,
    max: 100,
  },
  clutch_cable: { code: 'clutch_cable', en: 'Clutch cable / plates', hi: 'क्लच केबल / प्लेट' },
  clutch: { code: 'clutch', en: 'Clutch', hi: 'क्लच' },
  drive_chain: {
    code: 'drive_chain',
    en: 'Drive chain and sprockets',
    hi: 'ड्राइव चेन और स्प्रॉकेट',
    ...mm(100),
  },
  cvt_belt: { code: 'cvt_belt', en: 'CVT belt', hi: 'सीवीटी बेल्ट' },
  tyre: { code: 'tyre', en: 'Tyre (tread and age)', hi: 'टायर (ट्रेड और उम्र)', ...mm(20) },
  battery_12v: { code: 'battery_12v', en: 'Battery', hi: 'बैटरी', unit: 'volt' as const, max: 20 },
  coolant: { code: 'coolant', en: 'Coolant', hi: 'कूलेंट' },
  wipers: { code: 'wipers', en: 'Wiper blades', hi: 'वाइपर ब्लेड' },
  suspension: { code: 'suspension', en: 'Suspension and bushes', hi: 'सस्पेंशन और बुश' },
  lights: { code: 'lights', en: 'Lights and indicators', hi: 'लाइट और इंडिकेटर' },
  timing_belt: {
    code: 'timing_belt',
    en: 'Timing belt (belt engines only)',
    hi: 'टाइमिंग बेल्ट (केवल बेल्ट वाले इंजन)',
  },
  ac_system: { code: 'ac_system', en: 'AC gas and compressor', hi: 'एसी गैस और कंप्रेसर' },
} satisfies Record<string, InspectionPart>;

/** 2W is the union of the motorcycle and scooter lists (a part that does not apply is simply skipped). */
const PARTS: Record<VehicleType, readonly InspectionPart[]> = {
  '2W': [
    P.engine_oil,
    P.oil_filter,
    P.air_filter,
    P.spark_plug,
    P.brake_pads2,
    P.brake_shoes,
    P.brake_fluid,
    P.clutch_cable,
    P.drive_chain,
    P.cvt_belt,
    P.tyre,
    P.battery_12v,
    P.suspension,
    P.lights,
  ],
  '3W': [
    P.engine_oil,
    P.oil_filter,
    P.air_filter,
    P.spark_plug,
    P.brake_shoes,
    P.brake_fluid,
    P.tyre,
    P.battery_12v,
    P.coolant,
    P.suspension,
    P.lights,
  ],
  '4W': [
    P.engine_oil,
    P.oil_filter,
    P.air_filter,
    P.cabin_filter,
    P.spark_plug,
    P.brake_pads4,
    P.brake_discs,
    P.brake_fluid,
    P.clutch,
    P.tyre,
    P.battery_12v,
    P.coolant,
    P.wipers,
    P.suspension,
    P.lights,
    P.timing_belt,
    P.ac_system,
  ],
};

export function partsFor(type: VehicleType): readonly InspectionPart[] {
  return PARTS[type];
}

/** What the mechanic typed or tapped for one part; nothing touched means the part is not sent. */
export interface PartDraft {
  value: string;
  bucket: InspectionBucket | null;
  note: string;
}

export interface InspectionErrors {
  odometer?: true;
  checks?: true;
  parts?: Record<string, 'value' | 'note'>;
}
export type BuildResult = { ok: true; body: InspectionBody } | { ok: false; errors: InspectionErrors };

function parseMeasure(text: string, max: number): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Math.round(Number(t) * 10) / 10;
  return n >= 0 && n <= max ? n : null;
}

/** The request body from the form: only touched parts, a measurement and/or a bucket, a trimmed note. */
export function buildInspectionBody(
  odometerText: string,
  parts: readonly InspectionPart[],
  drafts: Readonly<Record<string, PartDraft | undefined>>,
): BuildResult {
  const errors: InspectionErrors = {};
  const km = parseOdometerKm(odometerText);
  if (km === null) errors.odometer = true;
  const bad: Record<string, 'value' | 'note'> = {};
  const checks: InspectionCheck[] = [];
  for (const part of parts) {
    const d = drafts[part.code];
    if (!d) continue;
    const text = d.value.trim();
    if (text === '' && d.bucket === null) continue;
    const note = d.note.trim();
    if (note.length > INSPECTION_NOTE_MAX) {
      bad[part.code] = 'note';
      continue;
    }
    const check: InspectionCheck = { partCode: part.code };
    if (text !== '') {
      const v = part.unit ? parseMeasure(text, part.max ?? 100) : null;
      if (v === null || !part.unit) {
        bad[part.code] = 'value';
        continue;
      }
      check.measurement = { value: v, unit: part.unit };
    }
    if (d.bucket !== null) check.bucket = d.bucket;
    if (note !== '') check.note = note;
    checks.push(check);
  }
  if (Object.keys(bad).length > 0) errors.parts = bad;
  if (checks.length === 0 && !errors.parts) errors.checks = true;
  if (km === null || errors.parts || errors.checks) return { ok: false, errors };
  return { ok: true, body: { odometerKm: km, checks } };
}

export function inspectionSummary(checks: readonly InspectionCheck[]): {
  checked: number;
  replaceNow: number;
} {
  return { checked: checks.length, replaceNow: checks.filter((c) => c.bucket === 'replace_now').length };
}

/** From "vehicle received" until the bill: the workshop holds the vehicle (consent for this visit). */
const OPEN_STATUSES: readonly ServiceRequestStatus[] = [
  'vehicle_received',
  'estimate_sent',
  'approved',
  'no_work_approved',
  'in_progress',
  'ready',
];
export function inspectionAllowedFor(status: ServiceRequestStatus): boolean {
  return OPEN_STATUSES.includes(status);
}

export type InspectionErrorKey =
  | 'err_notFound'
  | 'err_forbidden'
  | 'err_stale'
  | 'err_closed'
  | 'err_state'
  | 'err_odometerSet'
  | 'err_odometerLow'
  | 'err_part'
  | 'err_network'
  | 'err_generic';

/** The API's answers in words: 404/403/409 and the codes of its business rules (JOB_CLOSED, ODOMETER_ALREADY_SET...). */
export function inspectionErrorKey(status: number, code: string): InspectionErrorKey {
  if (code === 'NETWORK' || code === 'UNAVAILABLE') return 'err_network';
  switch (code) {
    case 'JOB_CLOSED':
      return 'err_closed';
    case 'INSPECTION_STATE':
      return 'err_state';
    case 'ODOMETER_ALREADY_SET':
      return 'err_odometerSet';
    case 'ODOMETER_BELOW_LAST':
      return 'err_odometerLow';
    case 'UNKNOWN_PART':
    case 'PART_NEEDS_BUCKET':
    case 'CHECK_EMPTY':
    case 'DUPLICATE_PART':
      return 'err_part';
    default:
      break;
  }
  if (status === 404) return 'err_notFound';
  if (status === 403) return 'err_forbidden';
  if (status === 409) return 'err_stale';
  return 'err_generic';
}

/** The endpoint's body (`InspectionInput` in `@mechdost/shared/garage`): a measurement is just its number. */
export function toApiBody(body: InspectionBody) {
  return {
    odometerKm: body.odometerKm,
    checks: body.checks.map((c) => ({
      partCode: c.partCode,
      measurementValue: c.measurement?.value ?? null,
      bucket: c.bucket ?? null,
      note: c.note ?? null,
    })),
  };
}

/** The answer says how many checks were saved; anything else is not this endpoint. */
const SavedDto = {
  safeParse(value: unknown) {
    const ok =
      typeof value === 'object' && value !== null && typeof Reflect.get(value, 'checks') === 'number';
    return ok ? { success: true as const, data: value } : { success: false as const };
  },
};

/** POST the inspection; the caller maps a failure with `inspectionErrorKey`. */
export function postInspection(locale: string, requestCode: string, body: InspectionBody) {
  return adminApi(locale, `/workshop/requests/${encodeURIComponent(requestCode)}/inspection`, SavedDto, {
    method: 'POST',
    body: toApiBody(body),
  });
}
