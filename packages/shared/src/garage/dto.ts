/**
 * My Garage request and response shapes (`/v1/me/garage/*`, workshop inspection), for the API and the website
 * (hard rule 4). Bodies are strict: no unknown field (no mass assignment). Names, sources, reasons and statuses are
 * codes (hard rule 16); the human text comes from the locale files by code. Money is integer paise, odometer km,
 * dates are ISO `YYYY-MM-DD` (IST) and instants are ISO UTC.
 */
import { VersionInt } from '../version';
import { z } from 'zod';
import { cleanLine } from '../text';
import { VEHICLE_FUELS } from '../account';
import { VEHICLE_TYPES } from '../vehicles';
import {
  BODY_STYLES,
  CONDITION_BUCKETS,
  FLAG_REASONS,
  FLAG_TARGETS,
  MEASURE_UNITS,
  ODOMETER_LOG_MAX_KM,
  ODOMETER_SOURCES,
  PAPER_KINDS,
  PAPER_STATUSES,
  PART_CONFIDENCE,
  PART_SOURCES,
  PART_STATUSES,
  PART_FRESHNESS,
  REMINDER_CHANNELS,
  REMINDER_KINDS,
  GARAGE_PAINTS,
  REMINDER_STATUSES,
  SNOOZE_DAYS_MAX,
} from './codes';
import { OwnVehiclePhotoDto, PICTURE_SOURCES } from './vehicle-photo';

/** A real calendar day: `2026-02-31` has the right shape but Postgres refuses it (22008), so check the day exists. */
const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
  }, 'Date does not exist');
const IsoInstant = z.iso.datetime();
const Id = z.uuid();
const Paise = z.number().int().min(0).max(100_000_000_000);
const Km = z.number().int().min(0).max(ODOMETER_LOG_MAX_KM);
const Note = z
  .string()
  .transform((v) => cleanLine(v, 600))
  .pipe(z.string().max(300))
  .nullish()
  .transform((v) => (v === undefined || v === null || v === '' ? null : v));
const emptyToNull = (v: string | null | undefined): string | null =>
  v === undefined || v === null || v === '' ? null : v;
const Last4 = z.string().regex(/^[0-9A-Za-z]{4}$/, 'Last four characters only');

// ── Read model ────────────────────────────────────────────────────────────────────────────────────────────────────

export const GarageVehicleDto = z.object({
  id: Id,
  type: z.enum(VEHICLE_TYPES),
  fuel: z.enum(VEHICLE_FUELS),
  make: z.string(),
  model: z.string(),
  variant: z.string().nullable(),
  year: z.number().int().nullable(),
  registrationLast4: z.string().nullable(),
  /** My Garage paint id (founder 2026-11-30: kept on the account); null = not chosen yet. */
  colour: z.enum(GARAGE_PAINTS).nullable(),
  /** The owner hid the one-time "Finish setting up" strip (kept on the account); missing = not hidden. */
  setupStripHidden: z.boolean().default(false),
  purchaseMonth: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .nullable(),
  bodyStyle: z.enum(BODY_STYLES).nullable(),
  segment: z.string(),
  odometerKm: z.number().int().nullable(),
  /** When the odometer was last recorded (newest log row, UTC instant); null when never recorded. */
  odometerAt: IsoInstant.nullable(),
  isPrimary: z.boolean(),
  version: z.number().int(),
  /** The owner's picture choice (founder 2026-12-08); `auto` = own cut-out, own photo, catalogue photo, drawing. */
  pictureSource: z.enum(PICTURE_SOURCES).default('auto'),
  /** The owner's own photo (signed 10-minute links), null when there is none or own photos are off. */
  ownPhoto: OwnVehiclePhotoDto.nullable().default(null),
});
export type GarageVehicleDto = z.infer<typeof GarageVehicleDto>;

export const PartHealthDto = z.object({
  code: z.string(),
  /** Locale key of the part name (`garage.part.<code>`); Hindi comes from the locale file. */
  nameKey: z.string(),
  nameEn: z.string(),
  nameHi: z.string(),
  safetyCritical: z.boolean(),
  confidence: z.enum(PART_CONFIDENCE),
  unit: z.enum(MEASURE_UNITS),
  status: z.enum(PART_STATUSES),
  freshness: z.enum(PART_FRESHNESS).nullable(),
  /** Null when never checked: the page shows "Not checked yet", never a made-up number. */
  lifeLeftPct: z.number().int().min(0).max(100).nullable(),
  /** `limit` = the replace-at value in the same unit (e.g. 1.6 mm), null when the part has none. */
  measurement: z
    .object({ value: z.number(), unit: z.enum(MEASURE_UNITS), limit: z.number().nullable() })
    .nullable(),
  bucket: z.enum(CONDITION_BUCKETS).nullable(),
  replaceBy: z.object({ km: z.number().int().nullable(), date: IsoDate.nullable() }),
  lastCheckedAt: IsoInstant.nullable(),
  source: z.enum(PART_SOURCES).nullable(),
  workshopName: z.string().nullable(),
  /** The checking workshop's Hindi name for /hi (rule 10); absent in older answers, null when it has none. */
  workshopNameHi: z.string().nullable().optional(),
  checkId: Id.nullable(),
});
export type PartHealthDto = z.infer<typeof PartHealthDto>;

export const PaperDto = z.object({
  id: Id.nullable(),
  kind: z.enum(PAPER_KINDS),
  status: z.enum(PAPER_STATUSES),
  validUntil: IsoDate.nullable(),
  daysLeft: z.number().int().nullable(),
  issuer: z.string().nullable(),
  last4: z.string().nullable(),
  facts: z.object({
    insuredValuePaise: Paise.nullable(),
    ncbPercent: z.number().int().min(0).max(100).nullable(),
    premiumPaise: Paise.nullable(),
  }),
  hasCopy: z.boolean(),
  notNeeded: z.boolean(),
  source: z.literal('owner'),
  version: z.number().int().nullable(),
});
export type PaperDto = z.infer<typeof PaperDto>;

export const ServiceLogItemDto = z.object({ name: z.string(), qty: z.number().int().min(1).nullable() });

export const ServiceLogDto = z.object({
  /** `sr:<requestId>` for a MechDost job, `log:<id>` for an owner entry. */
  id: z.string(),
  date: IsoDate,
  km: z.number().int().nullable(),
  title: z.string(),
  /** Hindi title of a MechDost job (from the service menu); null for owner entries (their own words). */
  titleHi: z.string().nullable(),
  items: z.array(ServiceLogItemDto),
  labourPaise: Paise.nullable(),
  partsPaise: Paise.nullable(),
  totalPaise: Paise.nullable(),
  workshop: z.string().nullable(),
  /** A MechDost job's workshop name in Hindi for /hi (rule 10); null for owner entries; absent in older answers. */
  workshopHi: z.string().nullable().optional(),
  source: z.enum(PART_SOURCES),
  /** Set for a MechDost job (opens /service/<code>); null for an owner entry. */
  requestCode: z.string().nullable(),
  /** Row version an owner entry is deleted with (`?version=`); null for a MechDost job (never deletable). */
  version: z.number().int().nullable(),
});
export type ServiceLogDto = z.infer<typeof ServiceLogDto>;

export const ReminderDto = z.object({
  key: z.string(),
  kind: z.enum(REMINDER_KINDS),
  refCode: z.string(),
  titleKey: z.string(),
  why: z.record(z.string(), z.union([z.string(), z.number()])),
  dueDate: IsoDate.nullable(),
  status: z.enum(REMINDER_STATUSES),
  lead: z.number().int().nullable(),
  snoozedUntil: IsoDate.nullable(),
  doneAt: IsoInstant.nullable(),
});
export type ReminderDto = z.infer<typeof ReminderDto>;

const ScoreComponentDto = z.object({
  value: z.number().min(0).max(100).nullable(),
  reason: z.enum(['not_checked', 'not_enough_checked', 'no_papers', 'no_history']).nullable(),
  weight: z.number(),
});

export const HealthScoreDto = z.object({
  total: z.number().int().min(0).max(100).nullable(),
  reason: z.literal('add_more').nullable(),
  parts: ScoreComponentDto,
  papers: ScoreComponentDto,
  servicing: ScoreComponentDto,
  capped: z.boolean(),
  capReason: z.literal('safety_part').nullable(),
  basis: z.object({
    partsChecked: z.number().int(),
    partsTotal: z.number().int(),
    papersRecorded: z.number().int(),
    papersTotal: z.number().int(),
  }),
});
export type HealthScoreDto = z.infer<typeof HealthScoreDto>;

export const GarageDto = z.object({
  vehicle: GarageVehicleDto,
  score: HealthScoreDto,
  parts: z.array(PartHealthDto),
  papers: z.array(PaperDto),
  history: z.array(ServiceLogDto),
  reminders: z.array(ReminderDto),
  odometerTrendKmPerMonth: z.number().int().nullable(),
  /**
   * The next service from the last one on record (a MechDost job or the owner's own entry) and the segment interval,
   * whatever its status: the reminders list carries it only once it is due, so the page read "not set" right after a
   * logged service (simulation B1, 2026-11-29). Null when no service is on record.
   */
  nextService: z
    .object({
      dueKm: z.number().int().nullable(),
      dueDate: IsoDate.nullable(),
      status: z.enum(REMINDER_STATUSES),
    })
    .nullable(),
  /** Spend on services in the last 12 months (MechDost bills plus owner entries), paise. */
  cost12mPaise: Paise,
});
export type GarageDto = z.infer<typeof GarageDto>;

export const GarageSummaryDto = z.object({
  vehicle: GarageVehicleDto,
  scoreTotal: z.number().int().nullable(),
  nextReminder: ReminderDto.nullable(),
  reminderCount: z.number().int(),
});
export type GarageSummaryDto = z.infer<typeof GarageSummaryDto>;
export const GarageListDto = z.object({ vehicles: z.array(GarageSummaryDto) });
/** Every vehicle's full garage in one answer (`GET /v1/me/garage/full`), primary vehicle first. */
export const GarageFullDto = z.object({
  vehicles: z.array(GarageDto),
  /** Admin switch `garage.vehicle_photos_enabled` (2026-12-02); missing in an older answer = on. */
  vehiclePhotos: z.boolean().default(true),
  /** Admin switch `garage.bay_light_cord` (2026-12-04, pull cord 8A); missing in an older answer = on. */
  bayLightCord: z.boolean().default(true),
  /** Admin switch `garage.own_photos_enabled` (2026-12-08): owners may add their own vehicle photo. Missing = off. */
  ownPhotos: z.boolean().default(false),
});
export type GarageFullDto = z.infer<typeof GarageFullDto>;

/**
 * The separate "use AI on my vehicle records" consent (DPDP, purpose `garage_ai`): one append-only `consents` row per
 * grant or withdrawal. `granted` is false until the owner opts in; `at` is when the latest answer was given.
 */
export const GarageAiConsentDto = z.object({
  granted: z.boolean(),
  at: IsoInstant.nullable(),
  noticeVersion: z.string().nullable(),
});
export type GarageAiConsentDto = z.infer<typeof GarageAiConsentDto>;
export const GarageAiConsentInput = z.object({ granted: z.boolean() }).strict();
export type GarageAiConsentInput = z.infer<typeof GarageAiConsentInput>;

// ── Writes ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const PaperInput = z
  .object({
    kind: z.enum(PAPER_KINDS),
    validUntil: IsoDate.nullable(),
    issuer: z
      .string()
      .transform((v) => cleanLine(v, 200))
      .pipe(z.string().max(80))
      .nullish()
      .transform(emptyToNull),
    last4: Last4.nullish().transform((v) => v ?? null),
    insuredValuePaise: Paise.nullish().transform((v) => v ?? null),
    ncbPercent: z
      .number()
      .int()
      .min(0)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
    premiumPaise: Paise.nullish().transform((v) => v ?? null),
    notNeeded: z.boolean().default(false),
  })
  .strict()
  .refine((v) => !(v.notNeeded && v.validUntil !== null), {
    error: 'A paper marked not needed has no date',
    path: ['validUntil'],
  });
export type PaperInput = z.infer<typeof PaperInput>;

export const PaperPatch = z
  .object({
    version: VersionInt,
    validUntil: IsoDate.nullable().optional(),
    issuer: z
      .string()
      .transform((v) => cleanLine(v, 200))
      .pipe(z.string().max(80))
      .nullable()
      .transform(emptyToNull)
      .optional(),
    last4: Last4.nullable().optional(),
    insuredValuePaise: Paise.nullable().optional(),
    ncbPercent: z.number().int().min(0).max(100).nullable().optional(),
    premiumPaise: Paise.nullable().optional(),
    notNeeded: z.boolean().optional(),
  })
  .strict()
  .refine((v) => !(v.notNeeded === true && typeof v.validUntil === 'string'), {
    error: 'A paper marked not needed has no date',
    path: ['validUntil'],
  });
export type PaperPatch = z.infer<typeof PaperPatch>;

export const PartCheckInput = z
  .object({
    partCode: z.string().regex(/^[a-z0-9_]{2,40}$/),
    /** Either a measured number in the part's unit (mm, volts, percent) or a condition bucket. */
    measurementValue: z
      .number()
      .min(0)
      .max(100_000)
      .nullish()
      .transform((v) => v ?? null),
    bucket: z
      .enum(CONDITION_BUCKETS)
      .nullish()
      .transform((v) => v ?? null),
    odometerKm: Km.nullish().transform((v) => v ?? null),
    checkedOn: IsoDate.nullish().transform((v) => v ?? null),
    note: Note,
  })
  .strict()
  .refine((v) => v.measurementValue !== null || v.bucket !== null, {
    error: 'Give a measurement or a condition',
    path: ['bucket'],
  });
export type PartCheckInput = z.infer<typeof PartCheckInput>;

export const ServiceLogInput = z
  .object({
    date: IsoDate,
    km: Km.nullish().transform((v) => v ?? null),
    title: z
      .string()
      .transform((v) => cleanLine(v, 300))
      .pipe(z.string().min(2).max(120)),
    items: z
      .array(
        z.object({
          name: z
            .string()
            .transform((v) => cleanLine(v, 300))
            .pipe(z.string().min(1).max(80)),
          qty: z
            .number()
            .int()
            .min(1)
            .max(99)
            .nullish()
            .transform((v) => v ?? null),
        }),
      )
      .max(20)
      .default([]),
    /**
     * Parts the owner says were done at this visit (simulation I1, 2026-11-29): each becomes an owner part check
     * ("Added by you", condition good) dated the service day, so the part's health resets. Codes once each.
     */
    partsDone: z
      .array(z.string().regex(/^[a-z0-9_]{2,40}$/))
      .max(20)
      .default([])
      .transform((codes) => [...new Set(codes)]),
    labourPaise: Paise.nullish().transform((v) => v ?? null),
    partsPaise: Paise.nullish().transform((v) => v ?? null),
    workshopName: z
      .string()
      .transform((v) => cleanLine(v, 300))
      .pipe(z.string().max(100))
      .nullish()
      .transform(emptyToNull),
  })
  .strict();
export type ServiceLogInput = z.infer<typeof ServiceLogInput>;

export const OdometerInput = z
  .object({ km: Km, readOn: IsoDate.nullish().transform((v) => v ?? null) })
  .strict();
export type OdometerInput = z.infer<typeof OdometerInput>;

export const FlagInput = z
  .object({
    target: z.enum(FLAG_TARGETS),
    targetId: Id,
    reason: z.enum(FLAG_REASONS),
    note: Note,
  })
  .strict();
export type FlagInput = z.infer<typeof FlagInput>;

export const ReminderPrefsDto = z.object({
  channels: z.array(z.enum(REMINDER_CHANNELS)).max(REMINDER_CHANNELS.length),
  /** Extra lead days that replace the defaults for papers; null = the defaults. */
  leadDaysOverride: z.array(z.number().int().min(1).max(365)).max(4).nullable(),
  version: z.number().int(),
});
export type ReminderPrefsDto = z.infer<typeof ReminderPrefsDto>;

export const ReminderPrefsInput = z
  .object({
    channels: z.array(z.enum(REMINDER_CHANNELS)).max(REMINDER_CHANNELS.length),
    leadDaysOverride: z.array(z.number().int().min(1).max(365)).max(4).nullable(),
  })
  .strict();
export type ReminderPrefsInput = z.infer<typeof ReminderPrefsInput>;

export const ReminderSnoozeInput = z.object({ days: z.number().int().min(1).max(SNOOZE_DAYS_MAX) }).strict();

/** Workshop inspection on a service request it holds: part checks plus the odometer reading. */
export const InspectionInput = z
  .object({
    odometerKm: Km.nullish().transform((v) => v ?? null),
    checks: z
      .array(
        z
          .object({
            partCode: z.string().regex(/^[a-z0-9_]{2,40}$/),
            measurementValue: z
              .number()
              .min(0)
              .max(100_000)
              .nullish()
              .transform((v) => v ?? null),
            bucket: z
              .enum(CONDITION_BUCKETS)
              .nullish()
              .transform((v) => v ?? null),
            note: Note,
          })
          .strict()
          .refine((v) => v.measurementValue !== null || v.bucket !== null, {
            error: 'Give a measurement or a condition',
            path: ['bucket'],
          }),
      )
      .min(0)
      .max(40),
  })
  .strict()
  .refine((v) => v.odometerKm !== null || v.checks.length > 0, { error: 'Nothing to record' });
export type InspectionInput = z.infer<typeof InspectionInput>;

export const GarageOdometerSource = z.enum(ODOMETER_SOURCES);
