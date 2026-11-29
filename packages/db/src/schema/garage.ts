/**
 * My Garage v3 (design 2026-11-29, spec 01 "My Garage", spec 14). Part catalogue and paper rules (admin-editable),
 * the owner's papers, part checks (append-only, owner or workshop), owner-logged service visits, the odometer log
 * (append-only, monotonic per vehicle), owner flags on workshop rows, reminder preferences and state, and the reminder
 * send log (idempotency + weekly cap). Written only by `repo/garage*.ts`; reached by the API as the table owner, so RLS
 * has no policy (deny-all mirror, listed in `test/rls-inventory.ts`). Measurements are integers scaled by 100
 * (hard rule 16): 4.50 mm = 450, 12.40 V = 1240, 3.0 % = 300.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  CONDITION_BUCKETS,
  FLAG_REASONS,
  FLAG_TARGETS,
  GARAGE_SEGMENTS,
  MEASURE_UNITS,
  ODOMETER_REVIEW_DECISIONS,
  ODOMETER_REVIEW_REASONS,
  ODOMETER_SOURCES,
  PAPER_KINDS,
  PART_CONFIDENCE,
  PART_SOURCES,
  REMINDER_CHANNELS,
  REMINDER_KINDS,
} from '@mechdost/shared/garage';
import { createdAt, id, paise, ts, updatedAt, version } from './_common';
import { vehicles, users } from './identity';
import { mediaObjects } from './media';
import { serviceRequests, workshops } from './services';

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(','));

/**
 * The parts catalogue: one row per (segment, part code). Intervals, severe factor, thresholds and names are edited by
 * staff (hard rule 8); `confidence` says how the numbers were sourced (`md_default` shows as "MechDost estimate").
 * Severe factor is a percent (60 = 0.6x the interval). `*_x100` are in the unit's hundredths.
 */
export const garageParts = pgTable(
  'garage_parts',
  {
    id: id(),
    segment: text().notNull(),
    code: text().notNull(),
    nameEn: text().notNull(),
    nameHi: text().notNull(),
    kmInterval: integer(),
    monthInterval: smallint(),
    severeFactorPct: smallint().notNull().default(100),
    unit: text().notNull().default('bucket'),
    newX100: integer(),
    limitX100: integer(),
    warnX100: integer(),
    safetyCritical: boolean().notNull().default(false),
    confidence: text().notNull().default('md_default'),
    /** Where the numbers came from (admin-only note). */
    sourceNote: text(),
    sort: smallint().notNull().default(100),
    active: boolean().notNull().default(true),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    unique('garage_parts_segment_code_uq').on(t.segment, t.code),
    check('garage_parts_segment_valid', sql`${t.segment} in (${inList(GARAGE_SEGMENTS)})`),
    check('garage_parts_unit_valid', sql`${t.unit} in (${inList(MEASURE_UNITS)})`),
    check('garage_parts_confidence_valid', sql`${t.confidence} in (${inList(PART_CONFIDENCE)})`),
    check('garage_parts_code_shape', sql`${t.code} ~ '^[a-z0-9_]{2,40}$'`),
    check('garage_parts_km_pos', sql`${t.kmInterval} is null or ${t.kmInterval} > 0`),
    check('garage_parts_months_pos', sql`${t.monthInterval} is null or ${t.monthInterval} > 0`),
    check('garage_parts_severe_range', sql`${t.severeFactorPct} between 10 and 100`),
    check(
      'garage_parts_bucket_no_limits',
      sql`${t.unit} <> 'bucket' or (${t.newX100} is null and ${t.limitX100} is null and ${t.warnX100} is null)`,
    ),
    index('garage_parts_segment_idx')
      .on(t.segment, t.sort)
      .where(sql`${t.active}`),
  ],
);

/**
 * A maker's own service interval for one model (and optionally a range of model years): it replaces the segment
 * default of `garage_parts` for that part when the vehicle matches (`make_key` / `model_key` are `overrideKey` of the
 * spelling, so "Royal Enfield" and "royal-enfield" meet). A null interval keeps the catalogue's value. Seeded from
 * `seed/garage-part-overrides.json`; the admin editor comes later (spec 08), until then rows change by seed only.
 */
export const garagePartOverrides = pgTable(
  'garage_part_overrides',
  {
    id: id(),
    make: text().notNull(),
    model: text().notNull(),
    makeKey: text().notNull(),
    modelKey: text().notNull(),
    yearFrom: smallint(),
    yearTo: smallint(),
    code: text().notNull(),
    kmInterval: integer(),
    monthInterval: smallint(),
    confidence: text().notNull().default('md_default'),
    /** Where the numbers came from (admin-only note). */
    sourceNote: text(),
    active: boolean().notNull().default(true),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    check('garage_part_overrides_confidence_valid', sql`${t.confidence} in (${inList(PART_CONFIDENCE)})`),
    check('garage_part_overrides_code_shape', sql`${t.code} ~ '^[a-z0-9_]{2,40}$'`),
    check('garage_part_overrides_keys', sql`${t.makeKey} ~ '^[a-z0-9]+$' and ${t.modelKey} ~ '^[a-z0-9]+$'`),
    check('garage_part_overrides_km_pos', sql`${t.kmInterval} is null or ${t.kmInterval} > 0`),
    check('garage_part_overrides_months_pos', sql`${t.monthInterval} is null or ${t.monthInterval} > 0`),
    check(
      'garage_part_overrides_has_interval',
      sql`${t.kmInterval} is not null or ${t.monthInterval} is not null`,
    ),
    check(
      'garage_part_overrides_years',
      sql`(${t.yearFrom} is null or ${t.yearFrom} between 1950 and 2100) and (${t.yearTo} is null or ${t.yearTo} between 1950 and 2100) and (${t.yearFrom} is null or ${t.yearTo} is null or ${t.yearFrom} <= ${t.yearTo})`,
    ),
    // One row per model, year range and part; read by (make, model) on every garage page.
    uniqueIndex('garage_part_overrides_uq').on(
      t.makeKey,
      t.modelKey,
      sql`coalesce(${t.yearFrom}, 0)`,
      sql`coalesce(${t.yearTo}, 9999)`,
      t.code,
    ),
    index().on(t.updatedBy),
  ],
);

/** Lead days (largest first) before a paper's valid-until date, per kind; staff edit them. */
export const garagePaperRules = pgTable(
  'garage_paper_rules',
  {
    kind: text().primaryKey(),
    leadDays: smallint().array().notNull(),
    /** Fitness and permit: only commercial vehicles (3W) need them by default. */
    commercialOnly: boolean().notNull().default(false),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    check('garage_paper_rules_kind_valid', sql`${t.kind} in (${inList(PAPER_KINDS)})`),
    check(
      'garage_paper_rules_lead_days',
      sql`cardinality(${t.leadDays}) between 1 and 4 and 0 < all(${t.leadDays}) and 365 >= all(${t.leadDays})`,
    ),
  ],
);

/**
 * One paper of a vehicle. The printed valid-until date is stored as printed (no computed validity); only the last
 * four characters of any number (hard rule 3/13: privacy). Optional private photo through `media_objects`.
 */
export const vehiclePapers = pgTable(
  'vehicle_papers',
  {
    id: id(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    validUntil: date({ mode: 'string' }),
    issuer: text(),
    last4: text(),
    insuredValuePaise: paise(),
    ncbPercent: smallint(),
    premiumPaise: paise(),
    notNeeded: boolean().notNull().default(false),
    mediaId: uuid().references(() => mediaObjects.id, { onDelete: 'set null' }),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts(),
  },
  (t) => [
    check('vehicle_papers_kind_valid', sql`${t.kind} in (${inList(PAPER_KINDS)})`),
    check('vehicle_papers_last4', sql`${t.last4} is null or ${t.last4} ~ '^[0-9A-Za-z]{4}$'`),
    check('vehicle_papers_issuer_len', sql`${t.issuer} is null or char_length(${t.issuer}) between 1 and 80`),
    check('vehicle_papers_ncb', sql`${t.ncbPercent} is null or ${t.ncbPercent} between 0 and 100`),
    check(
      'vehicle_papers_paise_nonneg',
      sql`(${t.insuredValuePaise} is null or ${t.insuredValuePaise} >= 0) and (${t.premiumPaise} is null or ${t.premiumPaise} >= 0)`,
    ),
    check('vehicle_papers_not_needed_empty', sql`not ${t.notNeeded} or ${t.validUntil} is null`),
    uniqueIndex('vehicle_papers_vehicle_kind_uq')
      .on(t.vehicleId, t.kind)
      .where(sql`${t.deletedAt} is null`),
    index('vehicle_papers_expiry_idx')
      .on(t.validUntil)
      .where(sql`${t.deletedAt} is null and ${t.validUntil} is not null`),
    index().on(t.mediaId),
    index().on(t.createdBy),
  ],
);

/**
 * A part check: append-only (update refused by trigger; delete only by the vehicle's cascade). `source = owner` rows
 * carry no workshop; `source = workshop` rows carry the workshop and the service request that gave consent for the
 * visit. `life_left_pct` is the life at the moment of the check (from the measurement or the bucket).
 */
export const vehiclePartChecks = pgTable(
  'vehicle_part_checks',
  {
    id: id(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    partCode: text().notNull(),
    source: text().notNull(),
    recordedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    workshopId: uuid().references(() => workshops.id, { onDelete: 'restrict' }),
    requestId: uuid().references(() => serviceRequests.id, { onDelete: 'restrict' }),
    unit: text().notNull(),
    measurementX100: integer(),
    bucket: text(),
    lifeLeftPct: smallint().notNull(),
    odometerKm: integer(),
    checkedOn: date({ mode: 'string' }).notNull(),
    note: text(),
    createdAt: createdAt(),
  },
  (t) => [
    check('vehicle_part_checks_source_valid', sql`${t.source} in (${inList(PART_SOURCES)})`),
    check('vehicle_part_checks_unit_valid', sql`${t.unit} in (${inList(MEASURE_UNITS)})`),
    check(
      'vehicle_part_checks_bucket_valid',
      sql`${t.bucket} is null or ${t.bucket} in (${inList(CONDITION_BUCKETS)})`,
    ),
    check(
      'vehicle_part_checks_has_reading',
      sql`${t.measurementX100} is not null or ${t.bucket} is not null`,
    ),
    check('vehicle_part_checks_life', sql`${t.lifeLeftPct} between 0 and 100`),
    check('vehicle_part_checks_km', sql`${t.odometerKm} is null or ${t.odometerKm} >= 0`),
    check('vehicle_part_checks_note_len', sql`${t.note} is null or char_length(${t.note}) <= 300`),
    check(
      'vehicle_part_checks_workshop_rows',
      sql`(${t.source} = 'workshop' and ${t.workshopId} is not null and ${t.requestId} is not null)
        or (${t.source} = 'owner' and ${t.workshopId} is null and ${t.requestId} is null)`,
    ),
    index('vehicle_part_checks_latest_idx').on(
      t.vehicleId,
      t.partCode,
      t.checkedOn.desc(),
      t.createdAt.desc(),
    ),
    index().on(t.workshopId),
    index().on(t.requestId),
    index().on(t.recordedBy),
  ],
);

/** A visit the owner logs that happened outside MechDost ("Added by you"). */
export const vehicleServiceLogs = pgTable(
  'vehicle_service_logs',
  {
    id: id(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    servicedOn: date({ mode: 'string' }).notNull(),
    km: integer(),
    title: text().notNull(),
    items: jsonb()
      .notNull()
      .default(sql`'[]'::jsonb`),
    labourPaise: paise(),
    partsPaise: paise(),
    workshopName: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts(),
  },
  (t) => [
    check('vehicle_service_logs_title_len', sql`char_length(${t.title}) between 2 and 120`),
    check('vehicle_service_logs_km', sql`${t.km} is null or ${t.km} >= 0`),
    check(
      'vehicle_service_logs_paise',
      sql`(${t.labourPaise} is null or ${t.labourPaise} >= 0) and (${t.partsPaise} is null or ${t.partsPaise} >= 0)`,
    ),
    check(
      'vehicle_service_logs_items_array',
      sql`jsonb_typeof(${t.items}) = 'array' and jsonb_array_length(${t.items}) <= 20`,
    ),
    check(
      'vehicle_service_logs_workshop_len',
      sql`${t.workshopName} is null or char_length(${t.workshopName}) between 1 and 100`,
    ),
    index('vehicle_service_logs_vehicle_idx')
      .on(t.vehicleId, t.servicedOn.desc())
      .where(sql`${t.deletedAt} is null`),
    index().on(t.createdBy),
  ],
);

/**
 * Odometer readings: append-only, never going down for a vehicle (the repository inserts conditionally on the current
 * maximum, under the vehicle row lock). `source = workshop` rows come from "vehicle received" and inspections.
 */
export const vehicleOdometerLog = pgTable(
  'vehicle_odometer_log',
  {
    id: id(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    km: integer().notNull(),
    source: text().notNull(),
    readOn: date({ mode: 'string' }).notNull(),
    /** A workshop reading far above the trend: stored, but not trusted until staff confirm it (see shared codes). */
    suspect: boolean().notNull().default(false),
    /** The vehicle's odometer before this reading raised it: what it falls back to if the reading is flagged or voided. */
    priorKm: integer(),
    requestId: uuid().references(() => serviceRequests.id, { onDelete: 'restrict' }),
    recordedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    check('vehicle_odometer_log_source_valid', sql`${t.source} in (${inList(ODOMETER_SOURCES)})`),
    check('vehicle_odometer_log_km', sql`${t.km} between 0 and 2000000`),
    check('vehicle_odometer_log_workshop_request', sql`${t.source} = 'owner' or ${t.requestId} is not null`),
    index('vehicle_odometer_log_vehicle_idx').on(t.vehicleId, t.readOn.desc(), t.km.desc()),
    // A workshop reading is written once per request (vehicle-received and inspection share the key).
    uniqueIndex('vehicle_odometer_log_request_uq')
      .on(t.vehicleId, t.requestId, t.km)
      .where(sql`${t.requestId} is not null`),
    index().on(t.requestId),
    index().on(t.recordedBy),
  ],
);

/**
 * Staff decision on one odometer reading (append-only; the log itself is never edited): `void` removes it from every
 * calculation, `confirm` makes a suspect reading count. Written by `voidOdometerReading` only.
 */
export const vehicleOdometerReviews = pgTable(
  'vehicle_odometer_reviews',
  {
    id: id(),
    readingId: uuid()
      .notNull()
      .references(() => vehicleOdometerLog.id, { onDelete: 'cascade' }),
    decision: text().notNull(),
    reason: text().notNull(),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'vehicle_odometer_reviews_decision_valid',
      sql`${t.decision} in (${inList(ODOMETER_REVIEW_DECISIONS)})`,
    ),
    check('vehicle_odometer_reviews_reason_valid', sql`${t.reason} in (${inList(ODOMETER_REVIEW_REASONS)})`),
    uniqueIndex('vehicle_odometer_reviews_reading_uq').on(t.readingId),
    index().on(t.reviewedBy),
  ],
);

/**
 * Staff void one workshop part check (append-only like the check itself: the check is never edited or deleted; every
 * reader skips a voided one). Written by `resolveFlag` only; one decision per check.
 */
export const vehiclePartCheckReviews = pgTable(
  'vehicle_part_check_reviews',
  {
    id: id(),
    partCheckId: uuid()
      .notNull()
      .references(() => vehiclePartChecks.id, { onDelete: 'cascade' }),
    reason: text().notNull(),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'vehicle_part_check_reviews_reason_valid',
      sql`${t.reason} in (${inList(ODOMETER_REVIEW_REASONS)})`,
    ),
    uniqueIndex('vehicle_part_check_reviews_check_uq').on(t.partCheckId),
    index().on(t.reviewedBy),
  ],
);

/** The owner disputes a workshop row (reason code + note). Staff review it later; nobody edits the workshop row. */
export const vehicleRecordFlags = pgTable(
  'vehicle_record_flags',
  {
    id: id(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    target: text().notNull(),
    targetId: uuid().notNull(),
    reason: text().notNull(),
    note: text(),
    status: text().notNull().default('open'),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: ts(),
    /** What staff decided: `kept` (the entry stands, status dismissed) or `voided` (status reviewed). */
    resolution: text(),
    resolutionReason: text(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'vehicle_record_flags_resolution_valid',
      sql`${t.resolution} is null or ${t.resolution} in ('kept','voided')`,
    ),
    check(
      'vehicle_record_flags_resolution_reason_valid',
      sql`${t.resolutionReason} is null or ${t.resolutionReason} in (${inList(ODOMETER_REVIEW_REASONS)})`,
    ),
    check('vehicle_record_flags_target_valid', sql`${t.target} in (${inList(FLAG_TARGETS)})`),
    check('vehicle_record_flags_reason_valid', sql`${t.reason} in (${inList(FLAG_REASONS)})`),
    check('vehicle_record_flags_status_valid', sql`${t.status} in ('open','reviewed','dismissed')`),
    check('vehicle_record_flags_note_len', sql`${t.note} is null or char_length(${t.note}) <= 300`),
    unique('vehicle_record_flags_once_uq').on(t.userId, t.target, t.targetId),
    index('vehicle_record_flags_open_idx')
      .on(t.createdAt)
      .where(sql`${t.status} = 'open'`),
    index('vehicle_record_flags_target_idx').on(t.target, t.targetId),
    index().on(t.vehicleId),
    index().on(t.reviewedBy),
  ],
);

/** Per-user reminder settings: channels opted in (WhatsApp and SMS only on explicit opt-in) and lead-day override. */
export const garageReminderPrefs = pgTable(
  'garage_reminder_prefs',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    channels: text().array().notNull(),
    leadDaysOverride: smallint().array(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'garage_reminder_prefs_channels_valid',
      sql`${t.channels} <@ array[${inList(REMINDER_CHANNELS)}]::text[]`,
    ),
    check(
      'garage_reminder_prefs_lead_days',
      sql`${t.leadDaysOverride} is null or (cardinality(${t.leadDaysOverride}) between 1 and 4 and 0 < all(${t.leadDaysOverride}) and 365 >= all(${t.leadDaysOverride}))`,
    ),
  ],
);

/** Owner's tick-off / snooze per reminder key on a vehicle. `done_for` = `<refCode>:<lead>` it was ticked at. */
export const garageReminderState = pgTable(
  'garage_reminder_state',
  {
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    reminderKey: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    snoozedUntil: date({ mode: 'string' }),
    doneAt: ts(),
    doneFor: text(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.vehicleId, t.reminderKey] }),
    check(
      'garage_reminder_state_key_shape',
      sql`${t.reminderKey} ~ '^(paper|part|service):[a-z0-9_]{2,40}$'`,
    ),
    index().on(t.userId),
  ],
);

/**
 * Every reminder the sweep sent (or skipped as a duplicate): the unique `dedupe_key`
 * (`garage:<vehicle>:<kind>:<ref>:<lead>`) makes a step send once; the weekly cap reads `sent_at` per vehicle.
 */
export const garageReminderSends = pgTable(
  'garage_reminder_sends',
  {
    id: id(),
    dedupeKey: text().notNull(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    refCode: text().notNull(),
    lead: smallint(),
    /** True on the expiry day and after (exempt from the weekly cap). */
    expiryDay: boolean().notNull().default(false),
    sentAt: createdAt(),
  },
  (t) => [
    check('garage_reminder_sends_kind_valid', sql`${t.kind} in (${inList(REMINDER_KINDS)})`),
    uniqueIndex('garage_reminder_sends_dedupe_uq').on(t.dedupeKey),
    index('garage_reminder_sends_vehicle_idx').on(t.vehicleId, t.sentAt.desc()),
    index().on(t.userId),
  ],
);

/**
 * A photo part check (My Garage AI, founder 2026-11-29): an ESTIMATE from one photo, never a measurement. Append-only,
 * stored beside (never inside) `vehicle_part_checks`, so it can never raise a part's status, the score or a reminder.
 * The photo is not kept; only the codes below are.
 */
export const vehiclePhotoSignals = pgTable(
  'vehicle_photo_signals',
  {
    id: id(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    requestId: uuid().references(() => serviceRequests.id, { onDelete: 'set null' }),
    workshopId: uuid().references(() => workshops.id, { onDelete: 'set null' }),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    source: text().notNull(),
    family: text().notNull(),
    verdict: text().notNull(),
    observations: jsonb()
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    model: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('vehicle_photo_signals_source_valid', sql`${t.source} in ('owner','workshop')`),
    check('vehicle_photo_signals_family_valid', sql`${t.family} in ('tyre','brake','battery_terminal')`),
    check(
      'vehicle_photo_signals_verdict_valid',
      sql`${t.verdict} in ('looks_worn','looks_fine','cannot_tell')`,
    ),
    index().on(t.vehicleId, t.createdAt),
    index().on(t.requestId),
    index().on(t.workshopId),
    index().on(t.createdBy),
  ],
);
