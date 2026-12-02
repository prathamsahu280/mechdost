/**
 * My Garage codes (design 2026-11-29, spec 01 "My Garage"). Every status, source, reason and kind is a closed code
 * list here (hard rule 16); the database CHECKs are generated from these arrays, never retyped. No Zod in this
 * file: browser code imports it and must stay small (spec 16).
 */
import { ODOMETER_MAX_KM } from '../service-limits';

/** Papers a vehicle can carry. Insurance keeps third-party and own-damage dates apart (they differ). */
export const PAPER_KINDS = [
  'insurance_tp',
  'insurance_od',
  'puc',
  'rc',
  'road_tax',
  'licence',
  'fitness',
  'permit',
] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];

/** Who wrote a row. The two sides never edit each other's rows. */
export const PART_SOURCES = ['owner', 'workshop'] as const;
export type PartSource = (typeof PART_SOURCES)[number];

export const PART_STATUSES = ['good', 'watch', 'due', 'not_checked'] as const;
export type PartStatus = (typeof PART_STATUSES)[number];

export const PAPER_STATUSES = ['due', 'watch', 'good', 'add', 'not_needed'] as const;
export type PaperStatus = (typeof PAPER_STATUSES)[number];

/** How freshly a part was checked: shown as text next to the number. */
export const PART_FRESHNESS = ['checked', 'estimated', 'needs_check'] as const;
export type PartFreshness = (typeof PART_FRESHNESS)[number];

/** Why an owner flags a workshop entry. Free text is only an extra note. */
export const FLAG_REASONS = [
  'wrong_part',
  'wrong_reading',
  'wrong_date',
  'wrong_vehicle',
  'not_my_visit',
  'other',
] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];

/** What a flag points at. */
export const FLAG_TARGETS = ['part_check', 'odometer', 'service_request'] as const;
export type FlagTarget = (typeof FLAG_TARGETS)[number];

/** Condition buckets for parts that cannot be measured as a number, with their default life (MechDost estimate). */
export const CONDITION_BUCKETS = ['good', 'fair', 'worn', 'replace_now'] as const;
export type ConditionBucket = (typeof CONDITION_BUCKETS)[number];
export const BUCKET_LIFE_PCT: Record<ConditionBucket, number> = {
  good: 85,
  fair: 55,
  worn: 25,
  replace_now: 5,
};

/** How a part is measured. `bucket` = no number, a condition bucket only. */
export const MEASURE_UNITS = [
  'bucket',
  'mm',
  'mm_slack',
  'volt_cca',
  'percent_water',
  'percent_soh',
] as const;
export type MeasureUnit = (typeof MEASURE_UNITS)[number];

/** Catalogue segments: derived from the vehicle's type, fuel and body style. */
export const GARAGE_SEGMENTS = ['2w_motorcycle', '2w_scooter', 'car', '3w', 'ev_2w', 'ev_4w'] as const;
export type GarageSegment = (typeof GARAGE_SEGMENTS)[number];

/** `verified` = maker page; `verified_secondary` = third-party agreement; `md_default` = "MechDost estimate". */
export const PART_CONFIDENCE = ['verified', 'verified_secondary', 'md_default'] as const;
export type PartConfidence = (typeof PART_CONFIDENCE)[number];

/** Body styles a 2-wheeler can have (picks the scooter or the motorcycle catalogue). */
export const BODY_STYLES = ['motorcycle', 'scooter'] as const;
export type BodyStyle = (typeof BODY_STYLES)[number];

/** Scooter model names sold in India (gearless, belt drive): used when the owner has not said scooter or motorcycle. */
const SCOOTER_MODELS =
  /activa|jupiter|access|pleasure|dio|maestro|fascino|ntorq|burgman|destini|aviator|chetak|iqube|vespa|zest|scooty|grazia|ray ?zr|avenis|ola|ather|rizta|871|s1 |gen ?1/i;

/** Scooter or motorcycle from a model name (the owner's own choice, when given, always wins). */
export function guessBodyStyle(model: string): BodyStyle {
  return SCOOTER_MODELS.test(model) ? 'scooter' : 'motorcycle';
}

/**
 * Reminder kinds. `km`: the monthly "update your km" nudge (founder 2026-11-30): once a month per vehicle when the last
 * odometer reading is {@link KM_UPDATE_DAYS} days old or older; its `refCode` is the IST month (`YYYY-MM`), so it is
 * sent at most once a month and a tick-off lasts that month.
 */
export const REMINDER_KINDS = ['paper', 'part', 'service', 'km'] as const;

/** Days since the last odometer reading after which the monthly km reminder is due. */
export const KM_UPDATE_DAYS = 30;

/**
 * Vehicle paints of My Garage (founder 2026-11-30: saved to the account, not the device). Stored in `vehicles.colour`;
 * the web maps each id to its two drawing colours (same order as `PAINTS` in the web page model).
 */
export const GARAGE_PAINTS = ['orange', 'blue', 'white', 'black', 'red'] as const;
export type GaragePaint = (typeof GARAGE_PAINTS)[number];
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const REMINDER_STATUSES = ['upcoming', 'due', 'overdue'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const REMINDER_CHANNELS = ['in_app', 'push', 'email', 'whatsapp', 'sms'] as const;
export type ReminderChannel = (typeof REMINDER_CHANNELS)[number];
/**
 * Channels on before the owner chooses: none (simulation B6, 2026-11-29, and the approved demo: reminders start off).
 * The screen says "Nothing is sent unless you switch the channel on"; every channel is an explicit opt-in.
 */
export const REMINDER_DEFAULT_CHANNELS: readonly ReminderChannel[] = [];

/** What an owner did with a reminder. */
export const REMINDER_ACTIONS = ['done', 'snooze'] as const;
export type ReminderAction = (typeof REMINDER_ACTIONS)[number];

export const ODOMETER_SOURCES = ['owner', 'workshop'] as const;
export type OdometerSource = (typeof ODOMETER_SOURCES)[number];

/** Default lead days (largest first) before a paper's printed valid-until date. Admin can override per paper kind. */
export const PAPER_LEAD_DAYS: Record<PaperKind, readonly number[]> = {
  insurance_tp: [30, 7, 1],
  insurance_od: [30, 7, 1],
  puc: [15, 5, 1],
  rc: [90, 30, 7],
  licence: [90, 30, 7],
  fitness: [30, 15, 3],
  permit: [60, 30, 7],
  road_tax: [15, 7, 1],
};

/** Papers every private vehicle needs; commercial ones add fitness, permit and road tax. */
export const CORE_PAPER_KINDS: readonly PaperKind[] = ['insurance_tp', 'puc', 'rc', 'road_tax'];
export const COMMERCIAL_PAPER_KINDS: readonly PaperKind[] = ['fitness', 'permit'];

/** Score weights and rules (founder 2026-11-29: parts 50, papers 25, servicing 25). */
export const SCORE_WEIGHTS = { parts: 50, papers: 25, servicing: 25 } as const;
export const SCORE_MIN_COMPONENTS = 2;
export const SCORE_PARTS_MIN_COVERAGE = 0.5;
export const SCORE_SAFETY_CAP = 60;
export const SCORE_SAFETY_CAP_LIFE_PCT = 10;
export const PART_STATUS_GOOD_MIN = 60;
export const PART_STATUS_WATCH_MIN = 30;
export const PART_WEIGHTS = { safety: 3, important: 1.5, other: 1 } as const;
/** A check older than this is "needs a check": the number stays, never a green Good for safety parts. */
export const FRESH_DAYS = 45;
export const STALE_DAYS = 180;
/** A part is a reminder when Due or within this many km / days of replace-by. */
export const PART_REMINDER_KM = 500;
export const PART_REMINDER_DAYS = 30;
/** Service-due reminder lead (km / days) and the on-time window of a service. */
export const SERVICE_REMINDER_KM = 500;
export const SERVICE_REMINDER_DAYS = 14;
export const SERVICE_ON_TIME_KM = 500;
export const SERVICE_ON_TIME_DAYS = 30;
/**
 * DPDP consent purpose for "use AI on my vehicle records" (decision 2026-11-29): its own purpose in the append-only
 * `consents` log, apart from Account -> Privacy's three. `GARAGE_AI_NOTICE_VERSION` changes when the notice text
 * (`garageAi.consentBody`) changes, so an old grant can be told from a grant of the current text.
 */
export const GARAGE_AI_CONSENT_PURPOSE = 'garage_ai';
export const GARAGE_AI_NOTICE_VERSION = '2026-11-29';
/** Message cap: one reminder message per vehicle per week, except on the expiry day. */
export const REMINDER_WEEKLY_CAP = 1;
export const SNOOZE_DAYS_MAX = 60;

/**
 * A workshop odometer reading further above the last trusted reading than this is stored but marked `suspect` and
 * ignored for the vehicle's odometer until staff confirm it (one wrong or malicious reading must not lock an owner
 * out). The allowed jump is the larger of the minimum and the factor times the 30-day pace.
 */
export const ODOMETER_SUSPECT_MIN_JUMP_KM = 5000;
export const ODOMETER_SUSPECT_PACE_FACTOR = 3;
/** Why staff void or confirm a reading (codes; free text only as a note). */
export const ODOMETER_REVIEW_DECISIONS = ['void', 'confirm'] as const;
export type OdometerReviewDecision = (typeof ODOMETER_REVIEW_DECISIONS)[number];
export const ODOMETER_REVIEW_REASONS = [
  'wrong_reading',
  'wrong_vehicle',
  'test_entry',
  'verified',
  'other',
] as const;
export type OdometerReviewReason = (typeof ODOMETER_REVIEW_REASONS)[number];

/** Limits of owner-entered numbers. */
/** One odometer limit everywhere (founder 2026-12-03, Q-ADM-B3). */
export const ODOMETER_LOG_MAX_KM = ODOMETER_MAX_KM;
export const MEASURE_SCALE = 100;
