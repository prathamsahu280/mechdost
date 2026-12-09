/**
 * Admin console shapes for My Garage (spec 08 "My Garage", spec 01, 2026-11-29): the parts catalogue, the paper
 * lead-day rules, the owner-flag review queue and the suspect-odometer queue. Strict bodies (no mass assignment);
 * every decision carries a reason code from the shared list and the version the screen read (hard rules 3, 4, 16).
 * Measurements are integers scaled by 100, as in the table.
 */
import { VersionInt } from '../version';
import { z } from 'zod';
import { cleanLine } from '../text';
import {
  FLAG_REASONS,
  FLAG_TARGETS,
  GARAGE_SEGMENTS,
  MEASURE_UNITS,
  ODOMETER_REVIEW_DECISIONS,
  ODOMETER_REVIEW_REASONS,
  ODOMETER_SOURCES,
  PAPER_KINDS,
  PART_CONFIDENCE,
} from './codes';

const Id = z.uuid();
const IsoInstant = z.iso.datetime();
const Version = VersionInt;
const X100 = z.number().int().min(0).max(100_000_000);

// ── Parts catalogue ─────────────────────────────────────────────────────────────────────────────────────────────

export const AdminGaragePart = z.object({
  id: Id,
  segment: z.enum(GARAGE_SEGMENTS),
  code: z.string(),
  nameEn: z.string(),
  nameHi: z.string(),
  kmInterval: z.number().int().nullable(),
  monthInterval: z.number().int().nullable(),
  severeFactorPct: z.number().int(),
  unit: z.enum(MEASURE_UNITS),
  newX100: z.number().int().nullable(),
  limitX100: z.number().int().nullable(),
  warnX100: z.number().int().nullable(),
  safetyCritical: z.boolean(),
  confidence: z.enum(PART_CONFIDENCE),
  sourceNote: z.string().nullable(),
  active: z.boolean(),
  /** An admin has saved this row: `db:seed:garage-parts --update` leaves it alone. */
  edited: z.boolean(),
  version: z.number().int(),
  updatedAt: IsoInstant,
});
export type AdminGaragePartDto = z.infer<typeof AdminGaragePart>;

export const AdminGaragePartList = z.object({ items: z.array(AdminGaragePart) });
export type AdminGaragePartListDto = z.infer<typeof AdminGaragePartList>;

export const AdminGaragePartQuery = z.object({ segment: z.enum(GARAGE_SEGMENTS) }).strict();

const Name = (max: number) =>
  z
    .string()
    .transform((v) => cleanLine(v, max * 2))
    .pipe(z.string().min(2).max(max));

/**
 * What staff may change on a catalogue row. The segment, the code and the unit are structural (a check stores its
 * unit; the code is what reminders and flags point at), so they are not editable. Whether the numbers fit the unit is
 * checked in the repository against the stored unit.
 */
export const AdminGaragePartInput = z
  .object({
    nameEn: Name(60),
    nameHi: Name(60),
    kmInterval: z.number().int().min(1).max(1_000_000).nullable(),
    monthInterval: z.number().int().min(1).max(240).nullable(),
    severeFactorPct: z.number().int().min(10).max(100),
    newX100: X100.nullable(),
    limitX100: X100.nullable(),
    warnX100: X100.nullable(),
    safetyCritical: z.boolean(),
    confidence: z.enum(PART_CONFIDENCE),
    active: z.boolean(),
    expectedVersion: Version,
  })
  .strict();
export type AdminGaragePartInput = z.infer<typeof AdminGaragePartInput>;

// ── Paper rules ─────────────────────────────────────────────────────────────────────────────────────────────────

export const AdminPaperRule = z.object({
  kind: z.enum(PAPER_KINDS),
  leadDays: z.array(z.number().int()),
  commercialOnly: z.boolean(),
  version: z.number().int(),
  updatedAt: IsoInstant,
});
export type AdminPaperRuleDto = z.infer<typeof AdminPaperRule>;
export const AdminPaperRuleList = z.object({ items: z.array(AdminPaperRule) });

/** One to four distinct lead times, largest first (the order the reminder sweep walks them). */
export const AdminPaperRuleInput = z
  .object({
    leadDays: z
      .array(z.number().int().min(1).max(365))
      .min(1)
      .max(4)
      .refine((d) => new Set(d).size === d.length, 'Each lead time must be different')
      .refine((d) => d.every((v, i) => i === 0 || (d[i - 1] ?? 0) > v), 'Largest first'),
    commercialOnly: z.boolean(),
    expectedVersion: Version,
  })
  .strict();
export type AdminPaperRuleInput = z.infer<typeof AdminPaperRuleInput>;

export const AdminPaperKindParam = z.object({ kind: z.enum(PAPER_KINDS) });

// ── Flags review ────────────────────────────────────────────────────────────────────────────────────────────────

export const FLAG_STATUS_FILTERS = ['open', 'resolved'] as const;
export const FLAG_ACTIONS = ['keep', 'void'] as const;
export type FlagAction = (typeof FLAG_ACTIONS)[number];

export const AdminFlag = z.object({
  id: Id,
  status: z.enum(['open', 'reviewed', 'dismissed']),
  target: z.enum(FLAG_TARGETS),
  targetId: Id,
  reason: z.enum(FLAG_REASONS),
  /** The owner's own words (an extra note beside the reason code); shown to staff only. */
  note: z.string().nullable(),
  /** The vehicle without its plate: make, model, and the last four characters of the registration. */
  vehicle: z.object({ id: Id, name: z.string(), registrationLast4: z.string().nullable() }),
  workshop: z.object({ id: Id, name: z.string() }).nullable(),
  /** What the flagged entry says (code and numbers only): part code, km, or the request code. */
  entry: z.object({
    kind: z.enum(FLAG_TARGETS),
    partCode: z.string().nullable(),
    partNameEn: z.string().nullable(),
    partNameHi: z.string().nullable(),
    km: z.number().int().nullable(),
    requestCode: z.string().nullable(),
    on: z.string().nullable(),
  }),
  resolution: z.enum(['kept', 'voided']).nullable(),
  resolutionReason: z.enum(ODOMETER_REVIEW_REASONS).nullable(),
  /** `service_request` rows cannot be voided (the job is a financial record): only kept or dismissed. */
  canVoid: z.boolean(),
  version: z.number().int(),
  createdAt: IsoInstant,
});
export type AdminFlagDto = z.infer<typeof AdminFlag>;

export const AdminFlagQuery = z
  .object({
    status: z.enum(FLAG_STATUS_FILTERS).default('open'),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();
export const AdminFlagPage = z.object({ items: z.array(AdminFlag), nextCursor: z.string().nullable() });
export type AdminFlagPageDto = z.infer<typeof AdminFlagPage>;

export const AdminFlagResolveInput = z
  .object({
    action: z.enum(FLAG_ACTIONS),
    reason: z.enum(ODOMETER_REVIEW_REASONS),
    expectedVersion: Version,
  })
  .strict();
export type AdminFlagResolveInput = z.infer<typeof AdminFlagResolveInput>;

// ── Odometer review ─────────────────────────────────────────────────────────────────────────────────────────────

export const AdminOdometerReading = z.object({
  id: Id,
  km: z.number().int(),
  readOn: z.string(),
  source: z.enum(ODOMETER_SOURCES),
  /** The previous trusted reading and the pace of the last 30 days, so staff can judge the jump. */
  previousKm: z.number().int().nullable(),
  previousOn: z.string().nullable(),
  paceKmPer30Days: z.number().int(),
  vehicle: z.object({ id: Id, name: z.string(), registrationLast4: z.string().nullable() }),
  workshop: z.object({ id: Id, name: z.string() }).nullable(),
  requestCode: z.string().nullable(),
  decision: z.enum(ODOMETER_REVIEW_DECISIONS).nullable(),
  createdAt: IsoInstant,
});
export type AdminOdometerReadingDto = z.infer<typeof AdminOdometerReading>;

export const AdminOdometerQuery = z
  .object({
    status: z.enum(FLAG_STATUS_FILTERS).default('open'),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();
export const AdminOdometerPage = z.object({
  items: z.array(AdminOdometerReading),
  nextCursor: z.string().nullable(),
});
export type AdminOdometerPageDto = z.infer<typeof AdminOdometerPage>;

export const AdminOdometerDecisionInput = z
  .object({
    decision: z.enum(ODOMETER_REVIEW_DECISIONS),
    reason: z.enum(ODOMETER_REVIEW_REASONS),
  })
  .strict();
export type AdminOdometerDecisionInput = z.infer<typeof AdminOdometerDecisionInput>;

export const AdminIdParam = z.object({ id: Id });

/** The written answer of a save: the new version (the screen reloads the row). */
export const AdminGarageSaved = z.object({ version: z.number().int() });
export const AdminGarageDecided = z.object({ ok: z.literal(true) });
