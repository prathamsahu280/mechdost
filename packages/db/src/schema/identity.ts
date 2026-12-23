import { sql } from 'drizzle-orm';
import { GARAGE_AI_CONSENT_PURPOSE, GARAGE_PAINTS } from '@mechdost/shared/garage/codes';
import { PRICE_ALERTS_CONSENT_PURPOSE } from '@mechdost/shared/engagement';
import { PICTURE_SOURCES } from '@mechdost/shared/garage';
import { USTAAD_CONSENT_PURPOSES } from '@mechdost/shared/ustaad/codes';
import {
  boolean,
  check,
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
import { citext, createdAt, encryptedCheck, geographyPoint, id, ts, updatedAt, version } from './_common';
import { inList } from './ustaad-common';
import {
  VEHICLE_CUSTOM_STATUSES,
  VEHICLE_PICK_SURFACES,
  VEHICLE_ROW_SOURCES,
  VEHICLE_BODIES,
} from '@mechdost/shared/vehicle-catalogue';
import { cities, pincodes, states } from './geography';
import { workshops } from './services';

/** docs/specs/01-auth-accounts.md. Identity comes from Firebase; this row is our profile. */
export const users = pgTable(
  'users',
  {
    id: id(),
    firebaseUid: text().notNull().unique(),
    name: text(),
    phone: text(), // E.164
    phoneVerifiedAt: ts(),
    email: citext(),
    emailVerifiedAt: ts(),
    language: text().notNull().default('en'),
    status: text().notNull().default('active'),
    /**
     * Staff only (2026-12-10): receive the team's WhatsApp alerts (new application, order to route, shop gave the order
     * back) with one-tap actions. On by default; the person turns it off in Admin -> Notifications. Ignored for other roles.
     */
    staffWaAlerts: boolean().notNull().default(true),
    deactivatedAt: ts(),
    deletionRequestedAt: ts(),
    deletedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('users_phone_e164', sql`${t.phone} is null or ${t.phone} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check('users_language_valid', sql`${t.language} in ('en','hi')`),
    check('users_status_valid', sql`${t.status} in ('active','deactivated','deleted')`),
    // Soft-deleted accounts release their phone/email for reuse.
    uniqueIndex('users_phone_active_uq')
      .on(t.phone)
      .where(sql`${t.deletedAt} is null`),
    uniqueIndex('users_email_active_uq')
      .on(t.email)
      .where(sql`${t.deletedAt} is null`),
    // Admin customer search (design 2026-11-15): phone by its last 10 digits, name by prefix (`lower(name) like 'ab%'`).
    index('users_phone_last10_idx')
      .on(sql`right(${t.phone}, 10)`)
      .where(sql`${t.deletedAt} is null`),
    index('users_name_prefix_idx')
      .on(sql`lower(${t.name}) text_pattern_ops`)
      .where(sql`${t.deletedAt} is null`),
    // CSV exports of accounts (design 2026-11-15): created in an IST window, keyset-paged on (created_at, id).
    index('users_created_id_idx')
      .on(t.createdAt, t.id)
      .where(sql`${t.deletedAt} is null`),
  ],
);

/** RBAC: permissions are `resource:action` strings grouped into roles (docs/specs/13-rbac-security-abuse.md). */
export const permissions = pgTable(
  'permissions',
  {
    key: text().primaryKey(),
    description: text().notNull(),
  },
  (t) => [check('permissions_key_format', sql`${t.key} ~ '^[a-z_]+:[a-z_]+$'`)],
);

export const roles = pgTable('roles', {
  id: id(),
  key: text().notNull().unique(),
  name: text().notNull(),
  description: text(),
  isSystem: boolean().notNull().default(true),
  createdAt: createdAt(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid()
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionKey: text()
      .notNull()
      .references(() => permissions.key, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionKey] }), index().on(t.permissionKey)],
);

/** A role granted to a user, optionally scoped to a city and/or a partner (shop/workshop). */
export const userRoles = pgTable(
  'user_roles',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid()
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    cityId: uuid().references(() => cities.id, { onDelete: 'cascade' }),
    shopId: uuid(),
    // Lazy reference: services.ts imports users from this file (the ESM cycle resolves at build time).
    workshopId: uuid().references(() => workshops.id, { onDelete: 'cascade' }),
    grantedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    unique('user_roles_scope_uq').on(t.userId, t.roleId, t.cityId, t.shopId, t.workshopId).nullsNotDistinct(),
    index().on(t.roleId),
    index().on(t.cityId),
    index().on(t.shopId),
    index().on(t.workshopId),
    index().on(t.grantedBy),
  ],
);

/** Staff second factor (TOTP) — enforced automatically once staff beyond founders exist. */
export const staffSecurity = pgTable(
  'staff_security',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** TOTP secret, encrypted (`encryptField(…, 'staff_security.totp_secret_enc')`). */
    totpSecretEnc: text(),
    totpEnabledAt: ts(),
    updatedAt: updatedAt(),
  },
  (t) => [check('staff_security_totp_encrypted', encryptedCheck(t.totpSecretEnc))],
);

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    device: text(),
    ipTruncated: text(),
    city: text(),
    lastSeenAt: ts().notNull().defaultNow(),
    revokedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

/** Append-only consent log (DPDP): one row per grant/withdrawal. */
export const consents = pgTable(
  'consents',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: text().notNull(),
    granted: boolean().notNull(),
    noticeVersion: text().notNull(),
    source: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'consents_purpose_valid',
      // Ustaad Network purposes (spec 23 § 13) added by migration ustaad_foundations; the list is the shared one.
      sql`${t.purpose} in ('account','marketing','analytics','personalisation','location','share_with_partner','whatsapp','${sql.raw(PRICE_ALERTS_CONSENT_PURPOSE)}','${sql.raw(GARAGE_AI_CONSENT_PURPOSE)}',${sql.raw(USTAAD_CONSENT_PURPOSES.map((p) => `'${p}'`).join(','))})`,
    ),
    index().on(t.userId, t.purpose, t.createdAt),
  ],
);

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channel: text().notNull(),
    category: text().notNull(),
    enabled: boolean().notNull(),
    /**
     * When the choice was made (WhatsApp updates only, migration 0165): Meta's message time for a WhatsApp message (never later
     * than the server clock), the server time for the website. A choice is applied only if it is newer than this (equal: off
     * wins), in one conditional UPDATE, so a redelivered or late message can never undo a newer choice. Null = older than any.
     */
    decidedAt: ts(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.channel, t.category] }),
    check('notif_pref_channel_valid', sql`${t.channel} in ('inapp','email','sms','whatsapp','push')`),
    check(
      'notif_pref_category_valid',
      sql`${t.category} in ('transactional','promotional','reminders','price_alerts','cart_reminders','review_requests')`,
    ),
  ],
);

/**
 * Where each person stands with the occasional "get WhatsApp updates / offers" card (founder 2026-12-20; spec 10 "WhatsApp opt-in
 * prompts"). One row per person and kind (`updates` = order and booking updates, `offers` = offers and deals), written only by
 * the API in the person's own request. The card is shown at most once per interval, stops for a long time after "Not now" a few
 * times, and never returns for a person who has accepted. Not consent (consent rows are `consents` / `notification_preferences`).
 */
export const whatsappPromptState = pgTable(
  'whatsapp_prompt_state',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    lastShownAt: ts(),
    /** "Not now" taps since the last stop period; at the admin limit the card rests until `snoozeUntil` and this resets to 0. */
    dismissCount: integer().notNull().default(0),
    snoozeUntil: ts(),
    acceptedAt: ts(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.kind] }),
    check('whatsapp_prompt_state_kind_valid', sql`${t.kind} in ('updates','offers')`),
    check('whatsapp_prompt_state_dismiss_count', sql`${t.dismissCount} >= 0`),
  ],
);

export const addresses = pgTable(
  'addresses',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text().notNull().default('home'),
    contactName: text().notNull(),
    contactPhone: text().notNull(),
    line1: text().notNull(),
    line2: text(),
    landmark: text(),
    pincode: text()
      .notNull()
      .references(() => pincodes.pincode, { onDelete: 'restrict' }),
    cityId: uuid().references(() => cities.id, { onDelete: 'restrict' }),
    stateId: uuid()
      .notNull()
      .references(() => states.id, { onDelete: 'restrict' }),
    location: geographyPoint(),
    isDefaultShipping: boolean().notNull().default(false),
    isDefaultBilling: boolean().notNull().default(false),
    deletedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('addresses_label_valid', sql`${t.label} in ('home','work','garage','other')`),
    check('addresses_contact_phone_e164', sql`${t.contactPhone} ~ '^\\+[1-9][0-9]{7,14}$'`),
    uniqueIndex('addresses_one_default_shipping_uq')
      .on(t.userId)
      .where(sql`${t.isDefaultShipping} and ${t.deletedAt} is null`),
    uniqueIndex('addresses_one_default_billing_uq')
      .on(t.userId)
      .where(sql`${t.isDefaultBilling} and ${t.deletedAt} is null`),
    index().on(t.userId),
    index().on(t.pincode),
    index().on(t.cityId),
    index().on(t.stateId),
  ],
);

/**
 * Vehicle master (drives the vehicle picker and fitment; decision 2026-12-01 closes pending #4: a researched, sourced
 * catalogue in `seed/vehicle-catalogue.json`, admin-editable). `edited_at` marks an admin edit: the seed never
 * overwrites such a row. `active = false` hides a row from the picker without breaking old references.
 */
export const vehicleMakes = pgTable(
  'vehicle_makes',
  {
    id: id(),
    name: text().notNull().unique(),
    slug: text().notNull().unique(),
    /** Only where the brand itself uses a Devanagari name; otherwise null and the Latin name shows (hard rule 10). */
    nameHi: text(),
    aliases: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Vehicle types in which this make is listed first in the picker. */
    popularTypes: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sortOrder: integer().notNull().default(1000),
    active: boolean().notNull().default(true),
    source: text().notNull().default('admin'),
    /** Source ids of `docs/research/vehicle-catalogue.md` (seed rows). */
    sources: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    editedAt: ts(),
    editedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('vehicle_makes_source_valid', sql`${t.source} in (${inList(VEHICLE_ROW_SOURCES)})`),
    check('vehicle_makes_name_len', sql`char_length(${t.name}) between 2 and 40`),
    index().on(t.editedBy),
  ],
);

export const vehicleModels = pgTable(
  'vehicle_models',
  {
    id: id(),
    makeId: uuid()
      .notNull()
      .references(() => vehicleMakes.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    vehicleType: text().notNull(),
    /** `{make}-{model}-{type}` slug, unique (stable key of the seed). */
    slug: text().notNull(),
    nameHi: text(),
    aliases: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Body: scooter, motorcycle, hatchback, SUV, auto, e-rickshaw… (codes in `VEHICLE_BODIES`). */
    body: text().notNull(),
    fuels: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    yearFrom: smallint().notNull(),
    yearTo: smallint(),
    /** The years are approximate (flagged in the source file). */
    yearsApprox: boolean().notNull().default(false),
    discontinued: boolean().notNull().default(false),
    popular: boolean().notNull().default(false),
    active: boolean().notNull().default(true),
    source: text().notNull().default('admin'),
    sources: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    editedAt: ts(),
    editedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique().on(t.makeId, t.name),
    uniqueIndex('vehicle_models_slug_uq').on(t.slug),
    index('vehicle_models_make_type_idx').on(t.makeId, t.vehicleType),
    index('vehicle_models_type_idx').on(t.vehicleType),
    index().on(t.editedBy),
    check('vehicle_models_type_valid', sql`${t.vehicleType} in ('2W','3W','4W')`),
    check('vehicle_models_body_valid', sql`${t.body} in (${inList(VEHICLE_BODIES)})`),
    check(
      'vehicle_models_fuels_valid',
      sql`${t.fuels} <@ array['petrol','diesel','cng_lpg','hybrid','electric']::text[]`,
    ),
    check('vehicle_models_years_valid', sql`${t.yearTo} is null or ${t.yearTo} >= ${t.yearFrom}`),
    check('vehicle_models_year_from_range', sql`${t.yearFrom} between 1950 and 2100`),
    check('vehicle_models_discontinued_years', sql`${t.discontinued} = (${t.yearTo} is not null)`),
    check('vehicle_models_source_valid', sql`${t.source} in (${inList(VEHICLE_ROW_SOURCES)})`),
    check('vehicle_models_name_len', sql`char_length(${t.name}) between 1 and 60`),
  ],
);

/**
 * "Vehicles people typed" (founder 2026-12-01): one row per distinct typed make + model + type (normalised key), with a
 * count, so the catalogue can grow. No user id is kept (pseudonymous, hard rule 16); the forms keep their own typed
 * text. An admin adds the entry to the catalogue (`added`, with the model it became) or dismisses it.
 */
export const vehicleCustomEntries = pgTable(
  'vehicle_custom_entries',
  {
    id: id(),
    vehicleType: text().notNull(),
    normKey: text().notNull(),
    makeText: text().notNull(),
    modelText: text().notNull(),
    /** The catalogue make when the person picked a make and typed only the model. */
    makeId: uuid().references(() => vehicleMakes.id, { onDelete: 'set null' }),
    useCount: integer().notNull().default(1),
    lastSurface: text().notNull(),
    firstSeenAt: ts()
      .notNull()
      .default(sql`now()`),
    lastSeenAt: ts()
      .notNull()
      .default(sql`now()`),
    status: text().notNull().default('open'),
    resolvedModelId: uuid().references(() => vehicleModels.id, { onDelete: 'set null' }),
    resolvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('vehicle_custom_entries_key_uq').on(t.normKey),
    index('vehicle_custom_entries_queue_idx').on(t.status, t.useCount, t.lastSeenAt),
    index().on(t.makeId),
    index().on(t.resolvedModelId),
    index().on(t.resolvedBy),
    check('vehicle_custom_entries_type_valid', sql`${t.vehicleType} in ('2W','3W','4W')`),
    check('vehicle_custom_entries_status_valid', sql`${t.status} in (${inList(VEHICLE_CUSTOM_STATUSES)})`),
    check(
      'vehicle_custom_entries_surface_valid',
      sql`${t.lastSurface} in (${inList(VEHICLE_PICK_SURFACES)})`,
    ),
    check('vehicle_custom_entries_count_positive', sql`${t.useCount} >= 1`),
    check(
      'vehicle_custom_entries_text_len',
      sql`char_length(${t.makeText}) between 1 and 40 and char_length(${t.modelText}) between 1 and 60`,
    ),
  ],
);

export const vehicleVariants = pgTable(
  'vehicle_variants',
  {
    id: id(),
    modelId: uuid()
      .notNull()
      .references(() => vehicleModels.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    fuel: text().notNull(),
    yearFrom: smallint().notNull(),
    yearTo: smallint(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.modelId, t.name, t.fuel, t.yearFrom),
    check('vehicle_variants_fuel_valid', sql`${t.fuel} in ('petrol','diesel','cng_lpg','hybrid','electric')`),
    check('vehicle_variants_years', sql`${t.yearTo} is null or ${t.yearTo} >= ${t.yearFrom}`),
  ],
);

export const vehicles = pgTable(
  'vehicles',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    vehicleVariantId: uuid().references(() => vehicleVariants.id, { onDelete: 'set null' }),
    /** Catalogue picks (0139, founder 2026-12-01); null for typed ("Other") and older free-text rows. */
    vehicleMakeId: uuid().references(() => vehicleMakes.id, { onDelete: 'set null' }),
    vehicleModelId: uuid().references(() => vehicleModels.id, { onDelete: 'set null' }),
    /** The owner used "Other" and typed the make or model (rows before 0139 are false with null ids). */
    vehicleCustom: boolean().notNull().default(false),
    type: text().notNull(),
    make: text().notNull(),
    model: text().notNull(),
    variant: text(),
    year: smallint(),
    fuel: text().notNull(),
    registration: text(),
    odometerKm: integer(),
    lastServiceKm: integer(),
    lastServiceAt: ts(),
    insurance: jsonb(), // private: provider, expiry
    /** My Garage (0123): paint colour, month bought (YYYY-MM) and 2-wheeler body style (picks the parts catalogue). */
    colour: text(),
    purchaseMonth: text(),
    bodyStyle: text(),
    /** My Garage (0132): when the owner hid the one-time "Finish setting up" strip (kept on the account, not the device). */
    setupStripHiddenAt: ts(),
    /** My Vehicles (0151, founder 2026-12-08): the owner's picture choice; `auto` = the fallback ladder. */
    pictureSource: text().notNull().default('auto'),
    isPrimary: boolean().notNull().default(false),
    deletedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('vehicles_type_valid', sql`${t.type} in ('2W','3W','4W')`),
    check('vehicles_fuel_valid', sql`${t.fuel} in ('petrol','diesel','cng_lpg','hybrid','electric')`),
    // A My Garage paint id (0130, founder 2026-11-30: the paint is kept on the account).
    check('vehicles_colour_paint', sql`${t.colour} is null or ${t.colour} in (${inList(GARAGE_PAINTS)})`),
    check(
      'vehicles_purchase_month_shape',
      sql`${t.purchaseMonth} is null or ${t.purchaseMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
    ),
    check(
      'vehicles_body_style_valid',
      sql`${t.bodyStyle} is null or ${t.bodyStyle} in ('motorcycle','scooter')`,
    ),
    check('vehicles_picture_source_valid', sql`${t.pictureSource} in (${inList(PICTURE_SOURCES)})`),
    check('vehicles_odometer_nonneg', sql`${t.odometerKm} is null or ${t.odometerKm} >= 0`),
    check(
      'vehicles_service_km_le_odometer',
      sql`${t.lastServiceKm} is null or ${t.odometerKm} is null or ${t.lastServiceKm} <= ${t.odometerKm}`,
    ),
    uniqueIndex('vehicles_one_primary_uq')
      .on(t.userId)
      .where(sql`${t.isPrimary} and ${t.deletedAt} is null`),
    uniqueIndex('vehicles_registration_uq')
      .on(t.userId, sql`upper(${t.registration})`)
      .where(sql`${t.registration} is not null and ${t.deletedAt} is null`),
    index().on(t.userId),
    index().on(t.vehicleVariantId),
    index().on(t.vehicleMakeId),
    index().on(t.vehicleModelId),
  ],
);
