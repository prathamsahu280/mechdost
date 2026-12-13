import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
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
  LOCALITY_HI_SOURCES,
  LOCALITY_KINDS,
  LOCALITY_NAME_MAX,
  LOCALITY_SOURCES,
  LOCALITY_VIA,
} from '@mechdost/shared/locality';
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

/**
 * Area names that lead to a PIN code (spec 15 "Area names", founder 2026-12-13: "the customers should be able to search
 * by area name"). Every Chhattisgarh post office (India Post 2026, GODL-India), our Raipur neighbourhoods and curated
 * aliases of well-known areas without a post office of their own (Mowa). One area name may lead to several PINs (Mowa:
 * 492014 and 492008), one row each. `key_*` / `words_*` are folded copies of the names (`@mechdost/shared/locality`)
 * the search compares with; the seed and the API fold with the same code. Public read through the API only (RLS on, no
 * grant to the Supabase roles). Rows are never deleted; `admin_edited` rows are left alone by the seed.
 */
export const pincodeLocalities = pgTable(
  'pincode_localities',
  {
    id: id(),
    pincode: text()
      .notNull()
      .references(() => pincodes.pincode, { onDelete: 'restrict' }),
    nameEn: text().notNull(),
    nameHi: text(),
    nameHiSource: text(),
    kind: text().notNull(),
    /** HO / SO / BO for a post office, else NULL. */
    officeType: text(),
    /** Lower = shown first among equal matches: alias 10, neighbourhood 20, head office 30, sub office 40, branch 60. */
    rank: smallint().notNull(),
    source: text().notNull(),
    /** A centre point (aliases and neighbourhoods only; India Post coordinates are unreliable and not kept). */
    lat: doublePrecision(),
    lng: doublePrecision(),
    /** How an alias got its PIN. */
    via: text(),
    keyEn: text().notNull(),
    wordsEn: text().notNull(),
    keyHi: text(),
    wordsHi: text(),
    adminEdited: boolean().notNull().default(false),
    version: version(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('pincode_localities_pin_format', sql`${t.pincode} ~ '^[1-9][0-9]{5}$'`),
    check('pincode_localities_kind_valid', sql`${t.kind} in (${inList(LOCALITY_KINDS)})`),
    check('pincode_localities_source_valid', sql`${t.source} in (${inList(LOCALITY_SOURCES)})`),
    check(
      'pincode_localities_hi_source_valid',
      sql`(${t.nameHi} is null and ${t.nameHiSource} is null) or (${t.nameHi} is not null and ${t.nameHiSource} in (${inList(LOCALITY_HI_SOURCES)}))`,
    ),
    check('pincode_localities_via_valid', sql`${t.via} is null or ${t.via} in (${inList(LOCALITY_VIA)})`),
    check(
      'pincode_localities_office_type',
      sql`(${t.kind} = 'post_office') = (${t.officeType} is not null) and (${t.officeType} is null or ${t.officeType} in ('HO','SO','BO'))`,
    ),
    check(
      'pincode_localities_name_len',
      sql`char_length(${t.nameEn}) between 2 and ${sql.raw(String(LOCALITY_NAME_MAX))} and (${t.nameHi} is null or char_length(${t.nameHi}) between 1 and ${sql.raw(String(LOCALITY_NAME_MAX))})`,
    ),
    check('pincode_localities_hi_is_devanagari', sql`${t.nameHi} is null or ${t.nameHi} ~ '[\u0900-\u097F]'`),
    check('pincode_localities_key_present', sql`char_length(${t.keyEn}) >= 1`),
    check('pincode_localities_rank', sql`${t.rank} between 0 and 100`),
    check('pincode_localities_latlng_pair', sql`(${t.lat} is null) = (${t.lng} is null)`),
    // One row per name and PIN; the same name under two PINs is two rows.
    uniqueIndex('pincode_localities_pin_key_uq').on(t.pincode, t.keyEn),
    index('pincode_localities_key_prefix_idx').using('btree', sql`${t.keyEn} text_pattern_ops`),
    index('pincode_localities_key_trgm').using('gin', sql`${t.keyEn} gin_trgm_ops`),
    index('pincode_localities_words_trgm').using('gin', sql`${t.wordsEn} gin_trgm_ops`),
    index('pincode_localities_key_hi_trgm').using('gin', sql`${t.keyHi} gin_trgm_ops`),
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
