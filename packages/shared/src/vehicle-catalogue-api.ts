/**
 * Request and answer schemas of the vehicle catalogue (founder 2026-12-01): the public picker lists
 * (`GET /v1/vehicles/makes`, `GET /v1/vehicles/models`) and Admin → Catalogue → Vehicles. Codes from
 * `vehicle-catalogue.ts` (Zod-free) so browser islands never ship a validator.
 */
import { z } from 'zod';
import { VEHICLE_FUELS } from './account';
import {
  VEHICLE_ALIAS_MAX,
  VEHICLE_BODIES,
  VEHICLE_CUSTOM_STATUSES,
  VEHICLE_NAME_MAX,
  VEHICLE_PICK_SURFACES,
} from './vehicle-catalogue';
import { VEHICLE_TYPES } from './vehicles';

const VehicleType = z.enum(VEHICLE_TYPES);
const Year = z.number().int().min(1950).max(2100);
const Name = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^<>{}]*$/, 'no markup');

// ── Public picker ────────────────────────────────────────────────────────────────────────────────────────────

export const VehicleMakesQuery = z.object({ type: VehicleType }).strict();
export const VehicleModelsQuery = z.object({ makeId: z.uuid(), type: VehicleType }).strict();

export const CatalogueMakeDto = z.object({
  id: z.string(),
  name: z.string(),
  nameHi: z.string().nullable(),
  aliases: z.array(z.string()),
  popular: z.boolean(),
});
export const CatalogueMakeListDto = z.object({ items: z.array(CatalogueMakeDto) });

export const CatalogueModelDto = z.object({
  id: z.string(),
  name: z.string(),
  nameHi: z.string().nullable(),
  aliases: z.array(z.string()),
  body: z.enum(VEHICLE_BODIES),
  fuels: z.array(z.enum(VEHICLE_FUELS)),
  yearFrom: z.number().int(),
  yearTo: z.number().int().nullable(),
  yearsApprox: z.boolean(),
  popular: z.boolean(),
});
export const CatalogueModelListDto = z.object({ items: z.array(CatalogueModelDto) });

/**
 * `GET /v1/vehicles/index` (founder 2026-12-08, one search for make + model in "Add vehicle"): every active model with
 * its make, current and discontinued, in one cached answer. `version` changes when the catalogue changes (ETag).
 */
export const VehicleIndexItemDto = z.object({
  id: z.string(),
  slug: z.string(),
  makeId: z.string(),
  make: z.string(),
  makeHi: z.string().nullable(),
  makeAliases: z.array(z.string()),
  name: z.string(),
  nameHi: z.string().nullable(),
  aliases: z.array(z.string()),
  type: VehicleType,
  body: z.enum(VEHICLE_BODIES),
  fuels: z.array(z.enum(VEHICLE_FUELS)),
  yearFrom: z.number().int(),
  yearTo: z.number().int().nullable(),
  yearsApprox: z.boolean(),
  discontinued: z.boolean(),
  popular: z.boolean(),
  sort: z.number().int(),
});
export const VehicleIndexDto = z.object({ version: z.string(), items: z.array(VehicleIndexItemDto) });

/**
 * What a form adds to its vehicle text: the catalogue ids of the pick (both null when the person used "Other"). The
 * server reads the names again from the catalogue; the typed text stays the fallback (old clients send none of this).
 */
export const VehiclePickIds = {
  vehicleMakeId: z.uuid().nullable().optional(),
  vehicleModelId: z.uuid().nullable().optional(),
  /** The person used "Other" and typed the make or the model. */
  vehicleCustom: z.boolean().optional(),
  /** The make and model as typed or picked (the admin queue counts typed ones per make and model). */
  vehicleMakeName: Name(VEHICLE_NAME_MAX.make).optional(),
  vehicleModelName: Name(VEHICLE_NAME_MAX.model).optional(),
};

// ── Admin → Catalogue → Vehicles ────────────────────────────────────────────────────────────────────────────

export const AdminVehicleMakeDto = z.object({
  id: z.string(),
  name: z.string(),
  nameHi: z.string().nullable(),
  aliases: z.array(z.string()),
  popularTypes: z.array(VehicleType),
  sortOrder: z.number().int(),
  active: z.boolean(),
  source: z.string(),
  models: z.number().int(),
  edited: z.boolean(),
  version: z.number().int(),
});
export type AdminVehicleMake = z.infer<typeof AdminVehicleMakeDto>;
export const AdminVehicleMakeListDto = z.object({ items: z.array(AdminVehicleMakeDto) });

export const AdminVehicleModelDto = z.object({
  id: z.string(),
  makeId: z.string(),
  makeName: z.string(),
  name: z.string(),
  nameHi: z.string().nullable(),
  aliases: z.array(z.string()),
  type: VehicleType,
  body: z.enum(VEHICLE_BODIES),
  fuels: z.array(z.enum(VEHICLE_FUELS)),
  yearFrom: z.number().int(),
  yearTo: z.number().int().nullable(),
  yearsApprox: z.boolean(),
  popular: z.boolean(),
  active: z.boolean(),
  source: z.string(),
  sources: z.array(z.string()),
  edited: z.boolean(),
  version: z.number().int(),
});
export type AdminVehicleModel = z.infer<typeof AdminVehicleModelDto>;
export const AdminVehicleModelListDto = z.object({ items: z.array(AdminVehicleModelDto) });

export const AdminVehicleModelQuery = z
  .object({
    makeId: z.uuid().optional(),
    type: VehicleType.optional(),
    q: z.string().trim().min(1).max(40).optional(),
  })
  .strict()
  .refine((q) => Boolean(q.makeId ?? q.q), { error: 'pick a make or type a search', path: ['q'] });

const Aliases = z.array(Name(40)).max(VEHICLE_ALIAS_MAX);

export const AdminVehicleMakeInput = z
  .object({
    name: Name(VEHICLE_NAME_MAX.make).pipe(z.string().min(2)),
    nameHi: Name(VEHICLE_NAME_MAX.make).nullable(),
    aliases: Aliases,
    popularTypes: z.array(VehicleType).max(3),
    sortOrder: z.number().int().min(0).max(100_000),
    active: z.boolean(),
    /** Absent for a new make; the version read for an edit (compare-and-set). */
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strict();
export type AdminVehicleMakeInput = z.infer<typeof AdminVehicleMakeInput>;

const ModelFields = {
  name: Name(VEHICLE_NAME_MAX.model),
  nameHi: Name(VEHICLE_NAME_MAX.model).nullable(),
  aliases: Aliases,
  type: VehicleType,
  body: z.enum(VEHICLE_BODIES),
  fuels: z.array(z.enum(VEHICLE_FUELS)).min(1).max(VEHICLE_FUELS.length),
  yearFrom: Year,
  yearTo: Year.nullable(),
  yearsApprox: z.boolean(),
  popular: z.boolean(),
  active: z.boolean(),
};

export const AdminVehicleModelInput = z
  .object({ makeId: z.uuid(), ...ModelFields, expectedVersion: z.number().int().min(1).optional() })
  .strict()
  .refine((m) => m.yearTo === null || m.yearTo >= m.yearFrom, {
    error: 'the last year is before the first',
    path: ['yearTo'],
  });
export type AdminVehicleModelInput = z.infer<typeof AdminVehicleModelInput>;

export const AdminVehicleIdParam = z.object({ id: z.uuid() }).strict();

export const AdminVehicleCustomQuery = z
  .object({ status: z.enum(VEHICLE_CUSTOM_STATUSES).default('open') })
  .strict();

export const AdminVehicleCustomDto = z.object({
  id: z.string(),
  type: VehicleType,
  makeText: z.string(),
  modelText: z.string(),
  makeId: z.string().nullable(),
  makeName: z.string().nullable(),
  useCount: z.number().int(),
  lastSurface: z.enum(VEHICLE_PICK_SURFACES),
  firstSeenAt: z.string(),
  lastSeenAt: z.string(),
  status: z.enum(VEHICLE_CUSTOM_STATUSES),
  resolvedModelId: z.string().nullable(),
  version: z.number().int(),
});
export type AdminVehicleCustom = z.infer<typeof AdminVehicleCustomDto>;
export const AdminVehicleCustomListDto = z.object({ items: z.array(AdminVehicleCustomDto) });

/** "Add to catalogue": an existing make (id) or a new one (name), and the model's facts. */
export const AdminVehicleCustomAddInput = z
  .object({
    expectedVersion: z.number().int().min(1),
    makeId: z.uuid().nullable(),
    makeName: Name(VEHICLE_NAME_MAX.make).pipe(z.string().min(2)).nullable(),
    ...ModelFields,
  })
  .strict()
  .refine((b) => (b.makeId === null) !== (b.makeName === null), {
    error: 'an existing make or a new make name',
    path: ['makeId'],
  })
  .refine((m) => m.yearTo === null || m.yearTo >= m.yearFrom, {
    error: 'the last year is before the first',
    path: ['yearTo'],
  });
export type AdminVehicleCustomAddInput = z.infer<typeof AdminVehicleCustomAddInput>;

export const AdminVehicleCustomDismissInput = z.object({ expectedVersion: z.number().int().min(1) }).strict();

export const AdminVehicleSavedDto = z.object({ id: z.string(), version: z.number().int() });
