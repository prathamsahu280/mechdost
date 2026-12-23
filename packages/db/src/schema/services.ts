/**
 * Workshops and service requests (docs/specs/06-workshops-service-requests.md). A request moves through
 * `serviceRequestMachine` (packages/shared/src/state) by conditional UPDATEs on (status, version); proposals and
 * estimates keep one active row per request (partial unique indexes); the bill is a snapshot of the approved lines;
 * `service_events` is the append-only timeline. Money is integer paise; rates basis points.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  MOVE_REASONS,
  MOVE_TRANSPORTS,
  SERVICE_ANY_CANCEL_REASONS,
  SERVICE_REJECT_REASONS,
  SERVICE_REQUEST_STATES,
} from '@mechdost/shared/state';
import { ESTIMATE_GST_RATES_BP } from '@mechdost/shared/service-bill';
import { createdAt, encryptedCheck, geographyPoint, id, paise, ts, updatedAt, version } from './_common';
import { cities, pincodes } from './geography';
import { addresses, users, vehicleMakes, vehicleModels, vehicles } from './identity';

const inList = (values: readonly (string | number)[]) =>
  sql.raw(values.map((v) => (typeof v === 'number' ? String(v) : `'${v}'`)).join(','));

const SLOTS = ['morning', 'afternoon', 'evening'] as const;

export const workshops = pgTable(
  'workshops',
  {
    id: id(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    slug: text().notNull().unique(),
    name: text().notNull(),
    /** Hindi (transliterated) name and street for /hi pages; null = English shown and flagged in admin (rule 10). */
    nameHi: text(),
    addressLine: text().notNull(),
    addressLineHi: text(),
    area: text().notNull(),
    areaHi: text(),
    pincode: text()
      .notNull()
      .references(() => pincodes.pincode, { onDelete: 'restrict' }),
    location: geographyPoint().notNull(),
    /** Business phone (E.164), shown to the customer once a visit is confirmed. */
    phone: text(),
    vehicleTypes: text().array().notNull(),
    evBasic: boolean().notNull().default(false),
    pickup: boolean().notNull().default(false),
    /** `{ open: 'HH:MM', close: 'HH:MM', days: [0-6] }` in IST, formatted per locale on screen. */
    hours: jsonb().notNull(),
    gstin: text(),
    /** Bills carry GST only when registered (0 % otherwise; `computeServiceBill`). */
    gstRegistered: boolean().notNull().default(false),
    locationVerified: boolean().notNull().default(false),
    /**
     * When MechDost staff verified the location ("Verified since {year}", decision 2026-12-03). Owned by the trigger
     * `workshops_stamp_verified_at` (0144): stamped when `location_verified` turns true, kept while it stays true
     * (writes are ignored), cleared when it turns false. Never earlier than the real moment.
     */
    verifiedAt: ts(),
    /**
     * True when `verified_at` was set by the 0144 backfill: the migration time, an upper bound ("verified no later
     * than"), since no earlier record of the moment survived. Data consumers must not read it as the exact moment.
     */
    verifiedAtBackfilled: boolean().notNull().default(false),
    published: boolean().notNull().default(false),
    /** Standing, set by staff only (decision 2026-11-01): approved ↔ paused → suspended, with a reason. */
    status: text().notNull().default('approved'),
    statusReason: text(),
    statusChangedBy: uuid().references(() => users.id, { onDelete: 'restrict' }),
    statusChangedAt: ts(),
    /** Availability: a busy workshop takes no new requests. */
    busy: boolean().notNull().default(false),
    /** Home servicing (spec 06): the workshop opts in with its own radius and visit fee; per menu line below. */
    homeService: boolean().notNull().default(false),
    homeRadiusKm: smallint().notNull().default(5),
    homeVisitFeePaise: integer().notNull().default(9900),
    /** Bookings one hourly slot takes (spec 06, workshops tier 1); the owner edits it, `workshop_slots` copies it per hour. */
    slotCapacity: smallint().notNull().default(2),
    ratingAvg: numeric({ precision: 3, scale: 2 }),
    ratingCount: integer().notNull().default(0),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'workshops_slug_format',
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${t.slug}) <= 80`,
    ),
    check(
      'workshops_vehicle_types_valid',
      sql`cardinality(${t.vehicleTypes}) > 0 and ${t.vehicleTypes} <@ array['2W','3W','4W']::text[]`,
    ),
    check('workshops_hours_object', sql`jsonb_typeof(${t.hours}) = 'object'`),
    check('workshops_status_valid', sql`${t.status} in ('approved','paused','suspended')`),
    check(
      'workshops_standing_has_reason',
      sql`${t.status} = 'approved' or (coalesce(char_length(${t.statusReason}), 0) >= 5 and ${t.statusChangedBy} is not null)`,
    ),
    check('workshops_published_needs_location', sql`not ${t.published} or ${t.locationVerified}`),
    check('workshops_verified_at_needs_location', sql`${t.locationVerified} or ${t.verifiedAt} is null`),
    check(
      'workshops_gstin_format',
      sql`${t.gstin} is null or ${t.gstin} ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'`,
    ),
    check('workshops_gst_registered_has_gstin', sql`${t.gstRegistered} = (${t.gstin} is not null)`),
    check('workshops_phone_format', sql`${t.phone} is null or ${t.phone} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check('workshops_rating_count_nonneg', sql`${t.ratingCount} >= 0`),
    check('workshops_home_radius_range', sql`${t.homeRadiusKm} between 1 and 25`),
    check('workshops_slot_capacity_range', sql`${t.slotCapacity} between 1 and 20`),
    check('workshops_home_fee_range', sql`${t.homeVisitFeePaise} between 0 and 50000`),
    index('workshops_location_gist').using('gist', t.location),
    // Home listing (ST_DWithin on the workshop pin, bounded by the 25 km maximum radius): only workshops that opted in.
    index('workshops_home_location_gist')
      .using('gist', t.location)
      .where(sql`${t.homeService}`),
    index().on(t.cityId, t.published),
    index().on(t.pincode),
    index().on(t.statusChangedBy),
    index().on(t.createdBy),
  ],
);

/** A workshop's service menu (title + Hindi, price range, duration range). Keyed by a stable `key`. */
export const workshopServices = pgTable(
  'workshop_services',
  {
    id: id(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id, { onDelete: 'cascade' }),
    key: text().notNull(),
    title: text().notNull(),
    titleHi: text(),
    included: text(),
    includedHi: text(),
    lowPaise: paise().notNull(),
    highPaise: paise().notNull(),
    minMinutes: integer().notNull(),
    maxMinutes: integer().notNull(),
    /** null: every vehicle type the workshop serves. */
    vehicleType: text(),
    active: boolean().notNull().default(true),
    /** The workshop can do this at the customer's home (off until the workshop ticks it). */
    homeAvailable: boolean().notNull().default(false),
    sortOrder: smallint().notNull().default(0),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('workshop_services_key_uq').on(t.workshopId, t.key),
    check('workshop_services_key_format', sql`${t.key} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`),
    check('workshop_services_range', sql`${t.lowPaise} >= 0 and ${t.highPaise} >= ${t.lowPaise}`),
    check(
      'workshop_services_minutes',
      sql`${t.minMinutes} between 5 and 10080 and ${t.maxMinutes} between ${t.minMinutes} and 10080`,
    ),
    check(
      'workshop_services_vehicle_type_valid',
      sql`${t.vehicleType} is null or ${t.vehicleType} in ('2W','3W','4W')`,
    ),
  ],
);

export const serviceRequests = pgTable(
  'service_requests',
  {
    id: id(),
    code: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    workshopId: uuid().references(() => workshops.id, { onDelete: 'restrict' }),
    routingMode: text().notNull(),
    vehicleId: uuid().references(() => vehicles.id, { onDelete: 'set null' }),
    vehicleType: text().notNull(),
    /** Snapshot of what the customer typed or picked ("Honda Activa 6G"). */
    vehicleText: text().notNull(),
    /** Catalogue pick (0139); null for "Other" (typed, `vehicle_custom`) and for requests before the picker. */
    vehicleMakeId: uuid().references(() => vehicleMakes.id, { onDelete: 'set null' }),
    vehicleModelId: uuid().references(() => vehicleModels.id, { onDelete: 'set null' }),
    vehicleCustom: boolean().notNull().default(false),
    /** Odometer history key: the saved vehicle id, or the normalised vehicle text. */
    vehicleKey: text().notNull(),
    /** Snapshot of the chosen menu lines: [{ key, title, titleHi, lowPaise, highPaise }]. */
    services: jsonb().notNull(),
    concern: text(),
    pincode: text()
      .notNull()
      .references(() => pincodes.pincode, { onDelete: 'restrict' }),
    location: geographyPoint(),
    preferredDate: date({ mode: 'string' }).notNull(),
    preferredSlot: text().notNull(),
    pickupRequested: boolean().notNull().default(false),
    status: text().notNull().default('requested'),
    /** Cancel or reject reason code, belonging to its status (like orders, 0034). */
    statusReasonCode: text(),
    customerMessage: text(),
    odometerKm: integer(),
    receivedAt: ts(),
    completedAt: ts(),
    idempotencyKey: text().notNull(),
    /** `workshop` (vehicle goes to the workshop) or `home` (a mechanic comes; a move offer can switch it, spec 06). */
    serviceMode: text().notNull().default('workshop'),
    /** The saved address a home visit goes to, and a snapshot of it (the address may be edited later). */
    addressId: uuid().references(() => addresses.id, { onDelete: 'set null' }),
    homeAddress: jsonb(),
    /** Visit fee the customer saw when booking (snapshot, paise); set for requests booked at home, kept after a move. */
    visitFeePaise: integer(),
    visitFeeWaivedReason: text(),
    /** First name of the visiting mechanic, named by the workshop when it proposes the visit. */
    visitingMechanic: text(),
    arrivalOverrideReason: text(),
    arrivalOverrideBy: uuid().references(() => users.id, { onDelete: 'restrict' }),
    /** Times the customer moved the booking (spec 06 reschedule); at most `MAX_RESCHEDULES`. */
    rescheduleCount: smallint().notNull().default(0),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('service_requests_idempotency_uq').on(t.userId, t.idempotencyKey),
    check('service_requests_mode_valid', sql`${t.serviceMode} in ('workshop','home')`),
    check('service_requests_home_no_pickup', sql`${t.serviceMode} <> 'home' or not ${t.pickupRequested}`),
    check(
      'service_requests_home_needs_pin',
      sql`${t.serviceMode} <> 'home' or (${t.location} is not null and ${t.homeAddress} is not null and ${t.visitFeePaise} is not null)`,
    ),
    check(
      'service_requests_visit_fee_range',
      sql`${t.visitFeePaise} is null or ${t.visitFeePaise} between 0 and 50000`,
    ),
    check(
      'service_requests_waive_reason_valid',
      sql`${t.visitFeeWaivedReason} is null or (${t.visitFeePaise} is not null and ${t.visitFeeWaivedReason} in ('goodwill','small_job','regular_customer','other'))`,
    ),
    check(
      'service_requests_mechanic_len',
      sql`${t.visitingMechanic} is null or char_length(${t.visitingMechanic}) between 2 and 30`,
    ),
    check(
      'service_requests_arrival_override_pair',
      sql`(${t.arrivalOverrideReason} is null) = (${t.arrivalOverrideBy} is null)`,
    ),
    check('service_requests_reschedule_range', sql`${t.rescheduleCount} between 0 and 2`),
    index().on(t.addressId),
    index().on(t.arrivalOverrideBy),
    index().on(t.vehicleMakeId),
    index().on(t.vehicleModelId),
    check('service_requests_code_format', sql`${t.code} ~ '^SR-[A-Z]{3}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{6}$'`),
    check('service_requests_status_valid', sql`${t.status} in (${inList(SERVICE_REQUEST_STATES)})`),
    check('service_requests_routing_valid', sql`${t.routingMode} in ('chosen','mechdost')`),
    check('service_requests_vehicle_type_valid', sql`${t.vehicleType} in ('2W','3W','4W')`),
    check('service_requests_vehicle_text_len', sql`char_length(${t.vehicleText}) between 2 and 80`),
    check('service_requests_slot_valid', sql`${t.preferredSlot} in (${inList(SLOTS)})`),
    check('service_requests_services_array', sql`jsonb_typeof(${t.services}) = 'array'`),
    check('service_requests_concern_len', sql`${t.concern} is null or char_length(${t.concern}) <= 500`),
    check(
      'service_requests_odometer_range',
      sql`${t.odometerKm} is null or ${t.odometerKm} between 0 and 2000000`,
    ),
    check('service_requests_idempotency_format', sql`${t.idempotencyKey} ~ '^[A-Za-z0-9_-]{16,64}$'`),
    // A workshop is attached from awaiting_workshop on; only routing states may be without one.
    check(
      'service_requests_workshop_when_assigned',
      sql`${t.status} in ('requested','needs_routing','cancelled','rejected') or ${t.workshopId} is not null`,
    ),
    check(
      'service_requests_odometer_when_received',
      sql`${t.status} in ('requested','needs_routing','awaiting_workshop','proposed','confirmed','cancelled','rejected') or ${t.odometerKm} is not null`,
    ),
    check(
      'service_requests_reason_code_valid',
      sql`case ${t.status}
        when 'rejected' then ${t.statusReasonCode} in (${inList(SERVICE_REJECT_REASONS)})
        when 'cancelled' then ${t.statusReasonCode} in (${inList(SERVICE_ANY_CANCEL_REASONS)})
        else ${t.statusReasonCode} is null end`,
    ),
    check(
      'service_requests_rejected_explained',
      sql`${t.status} <> 'rejected' or char_length(${t.customerMessage}) between 10 and 500`,
    ),
    index().on(t.userId, t.createdAt),
    index().on(t.workshopId, t.status),
    // Workshop analytics (0062): one workshop's requests in a date range, every status.
    index('service_requests_workshop_created_idx').on(t.workshopId, t.createdAt),
    index().on(t.status, t.cityId, t.createdAt),
    // Admin analytics (0050): requests of a city in a date range, every status; also serves the city_id FK
    // (replaces the single-column index).
    index('service_requests_city_created_idx').on(t.cityId, t.createdAt),
    index().on(t.vehicleId),
    index().on(t.pincode),
    index().on(t.userId, t.vehicleKey),
  ],
);

/** A workshop's slot + expected cost for a request. One pending proposal per request. */
export const serviceProposals = pgTable(
  'service_proposals',
  {
    id: id(),
    requestId: uuid()
      .notNull()
      .references(() => serviceRequests.id, { onDelete: 'restrict' }),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id, { onDelete: 'restrict' }),
    proposedDate: date({ mode: 'string' }).notNull(),
    slot: text().notNull(),
    lowPaise: paise().notNull(),
    highPaise: paise().notNull(),
    note: text(),
    /** The hourly slot (IST start hour) holding one unit of `workshop_slots` capacity; null on older proposals. */
    slotHour: smallint(),
    /** When that unit went back; set exactly once (`releaseRequestSlots`), never while the proposal is live. */
    slotReleasedAt: ts(),
    status: text().notNull().default('pending'),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('service_proposals_slot_valid', sql`${t.slot} in (${inList(SLOTS)})`),
    check('service_proposals_range', sql`${t.lowPaise} >= 0 and ${t.highPaise} >= ${t.lowPaise}`),
    check(
      'service_proposals_status_valid',
      sql`${t.status} in ('pending','accepted','declined','withdrawn')`,
    ),
    check('service_proposals_slot_hour_range', sql`${t.slotHour} is null or ${t.slotHour} between 0 and 23`),
    check(
      'service_proposals_release_needs_hour',
      sql`${t.slotReleasedAt} is null or ${t.slotHour} is not null`,
    ),
    check('service_proposals_note_len', sql`${t.note} is null or char_length(${t.note}) <= 300`),
    uniqueIndex('service_proposals_one_pending_uq')
      .on(t.requestId)
      .where(sql`${t.status} = 'pending'`),
    index().on(t.requestId),
    index().on(t.workshopId),
    index().on(t.createdBy),
  ],
);

/**
 * Itemised estimate `revision` n of a request. A new revision supersedes the previous one (every decision starts
 * pending again); one non-superseded estimate per request. `version` is the optimistic lock, not the revision.
 */
export const estimates = pgTable(
  'estimates',
  {
    id: id(),
    requestId: uuid()
      .notNull()
      .references(() => serviceRequests.id, { onDelete: 'restrict' }),
    revision: integer().notNull(),
    status: text().notNull().default('sent'),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('estimates_revision_uq').on(t.requestId, t.revision),
    check('estimates_revision_positive', sql`${t.revision} > 0`),
    check('estimates_status_valid', sql`${t.status} in ('sent','decided','superseded')`),
    check('estimates_decided_at', sql`${t.status} <> 'decided' or ${t.decidedAt} is not null`),
    uniqueIndex('estimates_one_active_uq')
      .on(t.requestId)
      .where(sql`${t.status} <> 'superseded'`),
    index().on(t.createdBy),
    index().on(t.decidedBy),
  ],
);

export const estimateItems = pgTable(
  'estimate_items',
  {
    id: id(),
    estimateId: uuid()
      .notNull()
      .references(() => estimates.id, { onDelete: 'cascade' }),
    lineNo: smallint().notNull(),
    description: text().notNull(),
    serviceKey: text(),
    qty: smallint().notNull(),
    unitPaise: paise().notNull(),
    gstRateBp: integer().notNull(),
    decision: text().notNull().default('pending'),
  },
  (t) => [
    unique('estimate_items_line_uq').on(t.estimateId, t.lineNo),
    check('estimate_items_line_no', sql`${t.lineNo} between 1 and 20`),
    check('estimate_items_description_len', sql`char_length(${t.description}) between 2 and 120`),
    check('estimate_items_qty_range', sql`${t.qty} between 1 and 99`),
    check('estimate_items_unit_range', sql`${t.unitPaise} between 1 and 10000000`),
    check('estimate_items_gst_slab', sql`${t.gstRateBp} in (${inList(ESTIMATE_GST_RATES_BP)})`),
    check('estimate_items_decision_valid', sql`${t.decision} in ('pending','approved','declined')`),
  ],
);

/** The bill: approved lines + GST (0 % when unregistered) + round-off, frozen when the workshop bills. */
export const serviceBills = pgTable(
  'service_bills',
  {
    id: id(),
    requestId: uuid()
      .notNull()
      .unique()
      .references(() => serviceRequests.id, { onDelete: 'restrict' }),
    /** null only for a visit-fee-only bill (a home job where no work was approved). */
    estimateId: uuid().references(() => estimates.id, { onDelete: 'restrict' }),
    lines: jsonb().notNull(),
    gstRegistered: boolean().notNull(),
    taxablePaise: paise().notNull(),
    cgstPaise: paise().notNull(),
    sgstPaise: paise().notNull(),
    roundOffPaise: integer().notNull(),
    totalPaise: paise().notNull(),
    /** Days of labour promise the bill carries (the setting at billing time); null = no promise (off, or older bill). */
    labourPromiseDays: integer(),
    billedAt: ts().notNull().defaultNow(),
    billedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    paidAt: ts(),
    method: text(),
    paidRecordedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'service_bills_amounts_nonneg',
      sql`${t.taxablePaise} >= 0 and ${t.cgstPaise} >= 0 and ${t.sgstPaise} >= 0 and ${t.totalPaise} >= 0`,
    ),
    check('service_bills_cgst_equals_sgst', sql`${t.cgstPaise} = ${t.sgstPaise}`),
    check('service_bills_round_off_range', sql`${t.roundOffPaise} between -50 and 50`),
    check(
      'service_bills_total_consistent',
      sql`${t.totalPaise} = ${t.taxablePaise} + ${t.cgstPaise} + ${t.sgstPaise} + ${t.roundOffPaise}`,
    ),
    check('service_bills_unregistered_no_gst', sql`${t.gstRegistered} or ${t.cgstPaise} = 0`),
    check(
      'service_bills_labour_promise_days_range',
      sql`${t.labourPromiseDays} is null or ${t.labourPromiseDays} between 7 and 90`,
    ),
    check('service_bills_lines_array', sql`jsonb_typeof(${t.lines}) = 'array'`),
    check(
      'service_bills_estimate_or_visit_only',
      sql`${t.estimateId} is not null or (jsonb_typeof(${t.lines}) = 'array' and jsonb_array_length(${t.lines}) = 1)`,
    ),
    check(
      'service_bills_method_valid',
      sql`${t.method} is null or ${t.method} in ('cash','upi','card','online')`,
    ),
    check('service_bills_paid_pair', sql`(${t.paidAt} is null) = (${t.method} is null)`),
    index().on(t.estimateId),
    index().on(t.billedBy),
    index().on(t.paidRecordedBy),
  ],
);

/** Append-only timeline (update/delete blocked by `forbid_update_delete`, migration 0044). */
export const serviceEvents = pgTable(
  'service_events',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    requestId: uuid()
      .notNull()
      .references(() => serviceRequests.id, { onDelete: 'restrict' }),
    fromStatus: text(),
    toStatus: text().notNull(),
    actorType: text().notNull(),
    actorId: uuid(),
    visibleToCustomer: boolean().notNull().default(true),
    payload: jsonb()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    check('service_events_actor_valid', sql`${t.actorType} in ('customer','workshop','admin','system')`),
    index().on(t.requestId, t.id),
    // Workshop analytics: acceptance timeouts per workshop (the request no longer names it once it is rerouted).
    index('service_events_expired_workshop_idx')
      .on(sql`(${t.payload} ->> 'expiredWorkshopId')`)
      .where(sql`${t.toStatus} = 'needs_routing'`),
  ],
);

/**
 * An offer to move a home job to the workshop (spec 06 home servicing). A side record, not a state: one proposed offer
 * per request (partial unique index); accepting switches `service_requests.service_mode` to workshop, declining
 * closes the job with the visit fee only.
 */
export const serviceMoves = pgTable(
  'service_moves',
  {
    id: id(),
    requestId: uuid()
      .notNull()
      .references(() => serviceRequests.id, { onDelete: 'restrict' }),
    reasonCode: text().notNull(),
    transport: text().notNull(),
    status: text().notNull().default('proposed'),
    proposedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('service_moves_reason_valid', sql`${t.reasonCode} in (${inList(MOVE_REASONS)})`),
    check('service_moves_transport_valid', sql`${t.transport} in (${inList(MOVE_TRANSPORTS)})`),
    check('service_moves_status_valid', sql`${t.status} in ('proposed','accepted','declined')`),
    check('service_moves_decided_pair', sql`(${t.status} = 'proposed') = (${t.decidedAt} is null)`),
    uniqueIndex('service_moves_one_proposed_uq')
      .on(t.requestId)
      .where(sql`${t.status} = 'proposed'`),
    index().on(t.requestId),
    index().on(t.proposedBy),
  ],
);

/**
 * The arrival code of a home visit, one row per request (own row, so guesses never bump the request's `version`):
 * encrypted like the delivery code, locked after 5 wrong tries. Written only by `repo/arrival-code.ts`.
 */
export const serviceArrivalCodes = pgTable(
  'service_arrival_codes',
  {
    requestId: uuid()
      .primaryKey()
      .references(() => serviceRequests.id, { onDelete: 'restrict' }),
    codeEnc: text().notNull(),
    attempts: smallint().notNull().default(0),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('service_arrival_codes_attempts', sql`${t.attempts} between 0 and 5`),
    check('service_arrival_codes_encrypted', encryptedCheck(t.codeEnc)),
  ],
);

/**
 * One hour of a workshop's day (IST start hour) with its capacity and bookings (spec 06 "capacity race"). Rows are made
 * on demand from the workshop's hours; a booking is the conditional UPDATE `booked = booked + 1 where booked < capacity`
 * and the CHECK keeps `0 <= booked <= capacity`, so two proposals can never share the last place.
 */
export const workshopSlots = pgTable(
  'workshop_slots',
  {
    id: id(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id, { onDelete: 'cascade' }),
    slotDate: date({ mode: 'string' }).notNull(),
    hour: smallint().notNull(),
    capacity: smallint().notNull(),
    booked: smallint().notNull().default(0),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('workshop_slots_hour_uq').on(t.workshopId, t.slotDate, t.hour),
    check('workshop_slots_hour_range', sql`${t.hour} between 0 and 23`),
    check('workshop_slots_capacity_range', sql`${t.capacity} between 0 and 20`),
    check('workshop_slots_booked_within_capacity', sql`${t.booked} >= 0 and ${t.booked} <= ${t.capacity}`),
  ],
);

/**
 * A workshop owner's request to change the pin or the GSTIN (spec 07 "verified" rule). The live values stay as they are
 * until staff approve; one pending request per workshop and kind (partial unique index); the decision is audited.
 */
export const workshopChangeRequests = pgTable(
  'workshop_change_requests',
  {
    id: id(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    /** `{ lat, lng, pincode? }` for a pin, `{ gstin }` (null = unregister) for GSTIN. */
    payload: jsonb().notNull(),
    status: text().notNull().default('pending'),
    requestedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: ts(),
    decisionNote: text(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('workshop_change_requests_kind_valid', sql`${t.kind} in ('location','gstin')`),
    check('workshop_change_requests_status_valid', sql`${t.status} in ('pending','approved','rejected')`),
    check('workshop_change_requests_decided_pair', sql`(${t.status} = 'pending') = (${t.decidedAt} is null)`),
    check(
      'workshop_change_requests_note_len',
      sql`${t.decisionNote} is null or char_length(${t.decisionNote}) <= 300`,
    ),
    uniqueIndex('workshop_change_requests_one_pending_uq')
      .on(t.workshopId, t.kind)
      .where(sql`${t.status} = 'pending'`),
    index().on(t.workshopId),
    index().on(t.requestedBy),
    index().on(t.decidedBy),
    index().on(t.status, t.createdAt),
  ],
);

/**
 * The canonical list of workshop services (founder 2026-12-20, option E): what the tiles on the Workshops tab and the
 * Home page show, and what a workshop's menu line (`workshop_services.key`) points at. Admin-managed (`content:write`),
 * English and Hindi on every text. Estimate ranges are typical figures per vehicle class, never a price; both bounds
 * or neither. Rows are switched off (`active = false`), never deleted: menus and requests keep the key.
 */
export const serviceTypes = pgTable(
  'service_types',
  {
    id: id(),
    key: text().notNull().unique(),
    /** care | fix | tyrebat | comfort: the chips under "All services". */
    grp: text().notNull(),
    vehicleTypes: text().array().notNull(),
    /** Lucide icon name from a fixed set (`SERVICE_TYPE_ICONS`) and a calm tone from the design system. */
    icon: text().notNull(),
    tone: text().notNull(),
    name: text().notNull(),
    nameHi: text().notNull(),
    description: text().notNull(),
    descriptionHi: text().notNull(),
    includedEn: text().array().notNull(),
    includedHi: text().array().notNull(),
    est2wMinPaise: bigint({ mode: 'number' }),
    est2wMaxPaise: bigint({ mode: 'number' }),
    est4wMinPaise: bigint({ mode: 'number' }),
    est4wMaxPaise: bigint({ mode: 'number' }),
    minutesLow: integer().notNull(),
    minutesHigh: integer().notNull(),
    /** 1..6 = a popular tile (Home row and the first block); null = only under "All services". */
    popularOrder: smallint(),
    sortOrder: smallint().notNull().default(0),
    active: boolean().notNull().default(true),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'service_types_key_format',
      sql`${t.key} ~ '^[a-z0-9]+(_[a-z0-9]+)*$' and char_length(${t.key}) <= 40`,
    ),
    check('service_types_group_valid', sql`${t.grp} in ('care','fix','tyrebat','comfort')`),
    check(
      'service_types_vehicle_types_valid',
      sql`cardinality(${t.vehicleTypes}) > 0 and ${t.vehicleTypes} <@ array['2W','4W']::text[]`,
    ),
    check(
      'service_types_hindi_present',
      sql`char_length(${t.nameHi}) > 0 and char_length(${t.descriptionHi}) > 0 and cardinality(${t.includedHi}) > 0 and cardinality(${t.includedEn}) > 0`,
    ),
    check(
      'service_types_est_2w',
      sql`(${t.est2wMinPaise} is null and ${t.est2wMaxPaise} is null) or (${t.est2wMinPaise} >= 0 and ${t.est2wMaxPaise} >= ${t.est2wMinPaise})`,
    ),
    check(
      'service_types_est_4w',
      sql`(${t.est4wMinPaise} is null and ${t.est4wMaxPaise} is null) or (${t.est4wMinPaise} >= 0 and ${t.est4wMaxPaise} >= ${t.est4wMinPaise})`,
    ),
    check(
      'service_types_minutes',
      sql`${t.minutesLow} between 5 and 10080 and ${t.minutesHigh} between ${t.minutesLow} and 10080`,
    ),
    check('service_types_popular_range', sql`${t.popularOrder} is null or ${t.popularOrder} between 1 and 6`),
    // One service per popular slot (only active ones compete; an inactive row frees its slot in the editor).
    uniqueIndex('service_types_popular_uq')
      .on(t.popularOrder)
      .where(sql`${t.popularOrder} is not null and ${t.active}`),
    index('service_types_list_idx').on(t.active, t.sortOrder),
    index('service_types_created_by_idx').on(t.createdBy),
  ],
);
