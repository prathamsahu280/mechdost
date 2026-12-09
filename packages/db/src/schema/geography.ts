import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import {
  PINCODE_AREA_MAX,
  PINCODE_AREA_MIN,
  PINCODE_INACTIVE_REASONS,
  PINCODE_AREA_SOURCES,
  PINCODE_NOTE_MAX,
  PINCODE_SERVED_MODES,
  PINCODE_SOURCES,
} from '@mechdost/shared/geo';
import {
  createdAt,
  geographyPoint,
  geometryMultiPolygon,
  id,
  paise,
  ts,
  updatedAt,
  version,
} from './_common';
import { users } from './identity';

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(','));

/** docs/specs/15-multi-city.md */
export const states = pgTable('states', {
  id: id(),
  code: text().notNull().unique(), // e.g. CG
  name: text().notNull(),
  nameHi: text(),
  gstStateCode: text().notNull().unique(), // e.g. 22
  createdAt: createdAt(),
});

export const cities = pgTable(
  'cities',
  {
    id: id(),
    stateId: uuid()
      .notNull()
      .references(() => states.id, { onDelete: 'restrict' }),
    code: text().notNull().unique(), // 3 letters, used in public codes: RPR
    slug: text().notNull().unique(),
    name: text().notNull(),
    nameHi: text(),
    status: text().notNull().default('coming_soon'),
    centroid: geographyPoint(),
    radiusKm: integer().notNull().default(25),
    launchedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('cities_code_format', sql`${t.code} ~ '^[A-Z]{3}$'`),
    check('cities_status_valid', sql`${t.status} in ('live','coming_soon','paused')`),
    check('cities_radius_positive', sql`${t.radiusKm} > 0`),
    index().on(t.stateId),
  ],
);

export const pincodes = pgTable(
  'pincodes',
  {
    pincode: text().primaryKey(),
    stateId: uuid()
      .notNull()
      .references(() => states.id, { onDelete: 'restrict' }),
    cityId: uuid().references(() => cities.id, { onDelete: 'restrict' }),
    district: text(),
    /** Main area name in English (India Post head office / locality); `locality_hi` is the Hindi name (rule 10). */
    locality: text(),
    localityHi: text(),
    centroid: geographyPoint(),
    /**
     * Master switch (spec 15 "PIN codes", 2026-11-14): an inactive PIN is not serviceable — checkout, nearby
     * workshops, new service requests and new shop coverage refuse it like an unknown PIN. Admin-controlled.
     */
    active: boolean().notNull().default(true),
    inactiveReason: text(),
    inactiveNote: text(),
    /** `seed` rows may be refreshed by `pnpm db:seed:pincodes`; any admin change makes the row `admin` (left alone). */
    source: text().notNull().default('seed'),
    // Per-service flags reserved for later (spec 15 model); nothing reads them yet — `active` decides today.
    serviceableParts: boolean().notNull().default(false),
    serviceableDoorstep: boolean().notNull().default(false),
    serviceablePickup: boolean().notNull().default(false),
    codAllowed: boolean().notNull().default(true),
    /**
     * Free-delivery threshold for orders to this PIN (spec 03 "Delivery charges", user 2026-11-14): NULL = no
     * override (shop, then city setting `checkout.free_delivery_min_paise`), 0 = always free. Integer paise.
     */
    freeDeliveryMinPaise: paise(),
    /**
     * `local` (a city's shops cover it) or `remote` (decision 2026-12-09 "Open Chhattisgarh": a PIN in a state we ship
     * to by courier but no city serves yet). A remote row has `city_id` NULL, so every city-joined path refuses it
     * exactly as it refuses an unknown PIN; only checkout, the catalogue offer, routing, service and roadside read
     * `fulfilment_city_id` (the city whose shops and workshops fulfil it). A future city claims a PIN by setting
     * `city_id` and `served_mode = 'local'`.
     */
    servedMode: text().notNull().default('local'),
    fulfilmentCityId: uuid().references(() => cities.id, { onDelete: 'restrict' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('pincodes_served_mode_valid', sql`${t.servedMode} in (${inList(PINCODE_SERVED_MODES)})`),
    check(
      'pincodes_remote_shape',
      sql`${t.servedMode} = 'local' or (${t.cityId} is null and ${t.fulfilmentCityId} is not null)`,
    ),
    index('pincodes_fulfilment_city_idx').on(t.fulfilmentCityId),
    check('pincodes_format', sql`${t.pincode} ~ '^[1-9][0-9]{5}$'`),
    check('pincodes_locality_pair', sql`(${t.locality} is null) = (${t.localityHi} is null)`),
    check(
      'pincodes_locality_len',
      sql`${t.locality} is null or (char_length(${t.locality}) between ${sql.raw(String(PINCODE_AREA_MIN))} and ${sql.raw(String(PINCODE_AREA_MAX))} and char_length(${t.localityHi}) between ${sql.raw(String(PINCODE_AREA_MIN))} and ${sql.raw(String(PINCODE_AREA_MAX))})`,
    ),
    check(
      'pincodes_inactive_reason',
      // `is not null` first: `NULL in (…)` is NULL, which a CHECK lets through (caught by the db test).
      sql`(${t.active} and ${t.inactiveReason} is null and ${t.inactiveNote} is null) or (not ${t.active} and ${t.inactiveReason} is not null and ${t.inactiveReason} in (${inList(PINCODE_INACTIVE_REASONS)}))`,
    ),
    check(
      'pincodes_inactive_note_len',
      sql`${t.inactiveNote} is null or char_length(${t.inactiveNote}) between 1 and ${sql.raw(String(PINCODE_NOTE_MAX))}`,
    ),
    check(
      'pincodes_free_delivery_min',
      sql`${t.freeDeliveryMinPaise} is null or ${t.freeDeliveryMinPaise} between 0 and 10000000`,
    ),
    check('pincodes_source_valid', sql`${t.source} in (${inList(PINCODE_SOURCES)})`),
    index().on(t.cityId),
    index().on(t.stateId),
    // Nearest-PIN shortlist for "use my location" (KNN `<->` + ST_DWithin, spec 06).
    index('pincodes_centroid_gix').using('gist', t.centroid),
  ],
);

/**
 * Boundary polygon of a PIN code (spec 15 "PIN boundaries", founder 2026-11-29): the exact PIN for "use my location" is
 * a point-in-polygon lookup (`ST_Contains`), not a nearest-centroid guess. One row per PIN, city-scoped. `dop_2025` rows
 * come from the Department of Posts 2025 boundaries (GODL-India, simplified); a staff upload makes the row `admin` and
 * `admin_edited`, which the seed (`pnpm db:seed:pincode-areas`) never refreshes. Rows are never deleted.
 */
export const pincodeAreas = pgTable(
  'pincode_areas',
  {
    pincode: text()
      .primaryKey()
      .references(() => pincodes.pincode, { onDelete: 'restrict' }),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    geom: geometryMultiPolygon().notNull(),
    source: text().notNull().default('dop_2025'),
    /** Where the polygon is from and under which licence (shown in the console; kept for compliance). */
    attribution: text().notNull(),
    /** False = ignored by the lookup (kept for history). */
    active: boolean().notNull().default(true),
    /** True once a person replaced the polygon in the console: the seed leaves the row alone. */
    adminEdited: boolean().notNull().default(false),
    version: version(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('pincode_areas_source_valid', sql`${t.source} in (${inList(PINCODE_AREA_SOURCES)})`),
    check('pincode_areas_geom_valid', sql`ST_IsValid(${t.geom}) and not ST_IsEmpty(${t.geom})`),
    check('pincode_areas_attribution_len', sql`char_length(${t.attribution}) between 3 and 300`),
    check('pincode_areas_admin_flag', sql`(${t.source} = 'admin') = ${t.adminEdited}`),
    index().on(t.cityId),
    // Point-in-polygon and the border-distance prefilter (`geom && ST_Expand(point, …)`).
    index('pincode_areas_geom_gix').using('gist', t.geom),
  ],
);

/** Demand capture for areas that are not live yet ("Not serviceable yet — notify me"). */
export const waitlist = pgTable(
  'waitlist',
  {
    id: id(),
    pincode: text().notNull(),
    phone: text().notNull(),
    interest: text().notNull().default('general'),
    createdAt: createdAt(),
  },
  (t) => [check('waitlist_pincode_format', sql`${t.pincode} ~ '^[1-9][0-9]{5}$'`), index().on(t.pincode)],
);
