/**
 * Vehicle catalogue (founder 2026-12-01; decision closes pending #4). Public lists for the picker, the resolver that
 * every form calls before it stores a vehicle (catalogue ids are checked, names read again from the catalogue, a typed
 * "Other" vehicle is counted in the admin queue), and Admin → Catalogue → Vehicles (makes, models, the queue
 * "Vehicles people typed"). Admin writes are compare-and-set on `version`, mark the row as edited (the seed never
 * overwrites it) and write `audit_log` + a server event.
 */
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import type { VehicleFuel } from '@mechdost/shared/account';
import {
  bodyFitsType,
  normaliseVehicleText,
  vehicleCustomKey,
  vehicleSlug,
  type CatalogueMake,
  type CatalogueModel,
  type VehicleBody,
  type VehicleCustomStatus,
  type VehiclePickSurface,
} from '@mechdost/shared/vehicle-catalogue';
import type {
  AdminVehicleCustom,
  AdminVehicleCustomAddInput,
  AdminVehicleMake,
  AdminVehicleMakeInput,
  AdminVehicleModel,
  AdminVehicleModelInput,
} from '@mechdost/shared/vehicle-catalogue-api';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { auditLog, vehicleCustomEntries, vehicleMakes, vehicleModels } from '../schema';
import { ConflictError, NotFoundError, ValidationError, mapPgError } from './errors';
import { recordServerEvent } from './events';
import type { Tx } from './orders';

// ── Public lists ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Active makes that have at least one active model of the type: makes popular for the type first (by sort order),
 * then the rest by name. Small (under 100 rows), cached by the API.
 */
export async function listCatalogueMakes(db: Tx, type: VehicleType): Promise<CatalogueMake[]> {
  const rows = await db
    .select({
      id: vehicleMakes.id,
      name: vehicleMakes.name,
      nameHi: vehicleMakes.nameHi,
      aliases: vehicleMakes.aliases,
      popular: sql<boolean>`${type} = any(${vehicleMakes.popularTypes})`,
      sortOrder: vehicleMakes.sortOrder,
    })
    .from(vehicleMakes)
    .where(
      and(
        eq(vehicleMakes.active, true),
        sql`exists (select 1 from vehicle_models m where m.make_id = "vehicle_makes"."id" and m.vehicle_type = ${type} and m.active)`,
      ),
    );
  return rows
    .sort(
      (a, b) =>
        Number(b.popular) - Number(a.popular) ||
        (a.popular ? a.sortOrder - b.sortOrder : 0) ||
        a.name.localeCompare(b.name),
    )
    .map(({ sortOrder: _s, ...r }) => r);
}

/**
 * The one-search index of "Add vehicle" (`GET /v1/vehicles/index`, founder 2026-12-08): every active model of an active
 * make, with the make's names copied in. About 1,000 rows, one query on two small tables, cached by the API. `version`
 * changes whenever a make or model is added, edited or switched off (the max `updated_at` and the row counts), so it
 * doubles as the ETag.
 */
export async function listVehicleIndex(db: Tx): Promise<{ version: string; items: VehicleIndexItem[] }> {
  const rows = await db
    .select({
      id: vehicleModels.id,
      slug: vehicleModels.slug,
      makeId: vehicleMakes.id,
      make: vehicleMakes.name,
      makeHi: vehicleMakes.nameHi,
      makeAliases: vehicleMakes.aliases,
      name: vehicleModels.name,
      nameHi: vehicleModels.nameHi,
      aliases: vehicleModels.aliases,
      type: vehicleModels.vehicleType,
      body: vehicleModels.body,
      fuels: vehicleModels.fuels,
      yearFrom: vehicleModels.yearFrom,
      yearTo: vehicleModels.yearTo,
      yearsApprox: vehicleModels.yearsApprox,
      discontinued: vehicleModels.discontinued,
      popular: vehicleModels.popular,
      sort: vehicleMakes.sortOrder,
      modelUpdated: vehicleModels.updatedAt,
      makeUpdated: vehicleMakes.updatedAt,
    })
    .from(vehicleModels)
    .innerJoin(vehicleMakes, eq(vehicleMakes.id, vehicleModels.makeId))
    .where(and(eq(vehicleModels.active, true), eq(vehicleMakes.active, true)))
    .orderBy(asc(vehicleMakes.sortOrder), asc(vehicleMakes.name), asc(vehicleModels.name));
  let newest = 0;
  const makes = new Set<string>();
  const items = rows.map(({ modelUpdated, makeUpdated, ...r }) => {
    newest = Math.max(newest, modelUpdated.getTime(), makeUpdated.getTime());
    makes.add(r.makeId);
    return {
      ...r,
      type: r.type as VehicleType,
      body: r.body as VehicleBody,
      fuels: r.fuels as VehicleFuel[],
    };
  });
  return { version: `${String(newest)}-${String(items.length)}-${String(makes.size)}`, items };
}

/** Active models of one make and type: popular first, then on sale, then by name. */
export async function listCatalogueModels(
  db: Tx,
  makeId: string,
  type: VehicleType,
): Promise<CatalogueModel[]> {
  const rows = await db
    .select()
    .from(vehicleModels)
    .where(
      and(
        eq(vehicleModels.makeId, makeId),
        eq(vehicleModels.vehicleType, type),
        eq(vehicleModels.active, true),
      ),
    )
    .orderBy(desc(vehicleModels.popular), asc(vehicleModels.discontinued), asc(vehicleModels.name));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    nameHi: r.nameHi,
    aliases: r.aliases,
    body: r.body as VehicleBody,
    fuels: r.fuels as VehicleFuel[],
    yearFrom: r.yearFrom,
    yearTo: r.yearTo,
    yearsApprox: r.yearsApprox,
    popular: r.popular,
  }));
}

// ── Resolving a form's pick ─────────────────────────────────────────────────────────────────────────────────

export interface VehiclePickRequest {
  type: VehicleType;
  makeId?: string | null | undefined;
  modelId?: string | null | undefined;
  /** The typed or picked names (the fallback when the ids are absent). */
  make: string;
  model: string;
  surface: VehiclePickSurface;
}

export interface ResolvedVehicle {
  makeId: string | null;
  modelId: string | null;
  /** Catalogue names when picked, the typed text otherwise. */
  make: string;
  model: string;
  custom: boolean;
}

/**
 * Check a pick before a form stores it. Catalogue ids must exist, be active and match the type (and each other), or
 * the request is refused (`VEHICLE_NOT_IN_CATALOGUE`); the names are then read from the catalogue. Without a model id
 * the vehicle is typed ("Other"): it is stored as typed, flagged custom and counted in the admin queue. Old clients
 * send no ids and no `custom` flag: their text is stored as before and not counted (`countTyped` false).
 */
export async function resolveVehiclePick(
  tx: Tx,
  pick: VehiclePickRequest,
  opts: { countTyped: boolean },
): Promise<ResolvedVehicle> {
  if (pick.modelId) {
    const [row] = await tx
      .select({
        modelId: vehicleModels.id,
        model: vehicleModels.name,
        type: vehicleModels.vehicleType,
        makeId: vehicleMakes.id,
        make: vehicleMakes.name,
      })
      .from(vehicleModels)
      .innerJoin(vehicleMakes, eq(vehicleMakes.id, vehicleModels.makeId))
      .where(
        and(
          eq(vehicleModels.id, pick.modelId),
          eq(vehicleModels.active, true),
          eq(vehicleMakes.active, true),
        ),
      )
      .limit(1);
    if (row?.type !== pick.type || (pick.makeId && pick.makeId !== row.makeId))
      throw new ValidationError('This vehicle is not in the catalogue', 'VEHICLE_NOT_IN_CATALOGUE');
    return { makeId: row.makeId, modelId: row.modelId, make: row.make, model: row.model, custom: false };
  }
  let makeId: string | null = null;
  let make = pick.make.trim();
  if (pick.makeId) {
    const [row] = await tx
      .select({ id: vehicleMakes.id, name: vehicleMakes.name })
      .from(vehicleMakes)
      .where(and(eq(vehicleMakes.id, pick.makeId), eq(vehicleMakes.active, true)))
      .limit(1);
    if (!row) throw new ValidationError('This make is not in the catalogue', 'VEHICLE_NOT_IN_CATALOGUE');
    makeId = row.id;
    make = row.name;
  }
  const model = pick.model.trim();
  if (opts.countTyped && make.length > 0 && model.length > 0) {
    await recordCustomVehicle(tx, { type: pick.type, make, model, makeId, surface: pick.surface });
  }
  return { makeId, modelId: null, make, model, custom: opts.countTyped };
}

/** Count a typed vehicle in the admin queue (one row per normalised make + model + type; never a user id). */
export async function recordCustomVehicle(
  tx: Tx,
  v: { type: VehicleType; make: string; model: string; makeId: string | null; surface: VehiclePickSurface },
): Promise<string> {
  const makeText = v.make.trim().slice(0, 40);
  const modelText = v.model.trim().slice(0, 60);
  const [row] = await tx
    .insert(vehicleCustomEntries)
    .values({
      vehicleType: v.type,
      normKey: vehicleCustomKey(v.type, makeText, modelText),
      makeText,
      modelText,
      makeId: v.makeId,
      lastSurface: v.surface,
    })
    .onConflictDoUpdate({
      target: vehicleCustomEntries.normKey,
      set: {
        useCount: sql`${vehicleCustomEntries.useCount} + 1`,
        lastSeenAt: sql`now()`,
        lastSurface: v.surface,
        makeId: sql`coalesce(${vehicleCustomEntries.makeId}, excluded.make_id)`,
      },
    })
    .returning({ id: vehicleCustomEntries.id });
  if (!row) throw new Error('custom vehicle upsert returned nothing');
  await recordServerEvent(tx, 'vehicle_custom_recorded', {
    props: { entryId: row.id, type: v.type, surface: v.surface, makeKnown: v.makeId !== null },
  });
  return row.id;
}

// ── Admin ───────────────────────────────────────────────────────────────────────────────────────────────────

const audit = (
  tx: Tx,
  staffUserId: string,
  action: string,
  entityId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
) =>
  tx.insert(auditLog).values({
    actorUserId: staffUserId,
    actorRole: 'staff',
    action,
    entity: 'vehicle_catalogue',
    entityId,
    before,
    after,
  });

export async function adminListVehicleMakes(db: Tx): Promise<AdminVehicleMake[]> {
  const rows = await db
    .select({
      m: vehicleMakes,
      models: sql<number>`(select count(*)::int from vehicle_models x where x.make_id = "vehicle_makes"."id")`,
    })
    .from(vehicleMakes)
    .orderBy(asc(vehicleMakes.sortOrder), asc(vehicleMakes.name));
  return rows.map(({ m, models }) => ({
    id: m.id,
    name: m.name,
    nameHi: m.nameHi,
    aliases: m.aliases,
    popularTypes: m.popularTypes as VehicleType[],
    sortOrder: m.sortOrder,
    active: m.active,
    source: m.source,
    models,
    edited: m.editedAt !== null,
    version: m.version,
  }));
}

type ModelRow = typeof vehicleModels.$inferSelect;
const modelDto = (r: ModelRow, makeName: string): AdminVehicleModel => ({
  id: r.id,
  makeId: r.makeId,
  makeName,
  name: r.name,
  nameHi: r.nameHi,
  aliases: r.aliases,
  type: r.vehicleType as VehicleType,
  body: r.body as VehicleBody,
  fuels: r.fuels as VehicleFuel[],
  yearFrom: r.yearFrom,
  yearTo: r.yearTo,
  yearsApprox: r.yearsApprox,
  popular: r.popular,
  active: r.active,
  source: r.source,
  sources: r.sources,
  edited: r.editedAt !== null,
  version: r.version,
});

/** Models of one make, or a search over every make (names and aliases); at most 200 rows. */
export async function adminListVehicleModels(
  db: Tx,
  q: { makeId?: string | undefined; type?: VehicleType | undefined; q?: string | undefined },
): Promise<AdminVehicleModel[]> {
  const term = q.q ? `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const rows = await db
    .select({ m: vehicleModels, makeName: vehicleMakes.name })
    .from(vehicleModels)
    .innerJoin(vehicleMakes, eq(vehicleMakes.id, vehicleModels.makeId))
    .where(
      and(
        q.makeId ? eq(vehicleModels.makeId, q.makeId) : undefined,
        q.type ? eq(vehicleModels.vehicleType, q.type) : undefined,
        term
          ? or(
              ilike(vehicleModels.name, term),
              ilike(vehicleMakes.name, term),
              sql`array_to_string(${vehicleModels.aliases}, ' ') ilike ${term}`,
            )
          : undefined,
      ),
    )
    .orderBy(asc(vehicleMakes.name), asc(vehicleModels.vehicleType), asc(vehicleModels.name))
    .limit(200);
  return rows.map((r) => modelDto(r.m, r.makeName));
}

const cleanAliases = (list: readonly string[]) =>
  [...new Set(list.map((a) => normaliseVehicleText(a)).filter((a) => a.length > 0))].slice(0, 20);

export async function saveVehicleMake(
  db: Tx,
  a: { makeId: string | null; staffUserId: string; input: AdminVehicleMakeInput },
): Promise<{ id: string; version: number }> {
  const { expectedVersion, ...input } = a.input;
  const values = {
    ...input,
    aliases: cleanAliases(input.aliases),
    popularTypes: [...new Set(input.popularTypes)],
  };
  return db
    .transaction(async (tx) => {
      if (a.makeId === null) {
        const [row] = await tx
          .insert(vehicleMakes)
          .values({
            ...values,
            slug: await freeMakeSlug(tx, values.name),
            source: 'admin',
            editedAt: new Date(),
            editedBy: a.staffUserId,
          })
          .returning({ id: vehicleMakes.id, version: vehicleMakes.version });
        if (!row) throw new Error('make insert returned nothing');
        await audit(tx, a.staffUserId, 'vehicle.make_created', row.id, null, values);
        await recordServerEvent(tx, 'admin_vehicle_make_saved', {
          userId: a.staffUserId,
          props: { makeId: row.id, action: 'created' },
        });
        return row;
      }
      if (expectedVersion === undefined) throw new ValidationError('version is required', 'VERSION_REQUIRED');
      const [before] = await tx.select().from(vehicleMakes).where(eq(vehicleMakes.id, a.makeId)).limit(1);
      if (!before) throw new NotFoundError();
      const [row] = await tx
        .update(vehicleMakes)
        .set({ ...values, editedAt: new Date(), editedBy: a.staffUserId })
        .where(and(eq(vehicleMakes.id, a.makeId), eq(vehicleMakes.version, expectedVersion)))
        .returning({ id: vehicleMakes.id, version: vehicleMakes.version });
      if (!row) throw new ConflictError('This make changed elsewhere: reload and try again', 'STALE_VERSION');
      const { updatedAt: _u, createdAt: _c, editedAt: _e, ...was } = before;
      await audit(tx, a.staffUserId, 'vehicle.make_saved', row.id, was, values);
      await recordServerEvent(tx, 'admin_vehicle_make_saved', {
        userId: a.staffUserId,
        props: { makeId: row.id, action: 'updated' },
      });
      return row;
    })
    .catch(mapPgError);
}

async function freeMakeSlug(tx: Tx, name: string): Promise<string> {
  const base = vehicleSlug(name);
  const taken = await tx
    .select({ slug: vehicleMakes.slug })
    .from(vehicleMakes)
    .where(sql`${vehicleMakes.slug} = ${base} or ${vehicleMakes.slug} like ${`${base}-%`}`);
  const set = new Set(taken.map((r) => r.slug));
  if (!set.has(base)) return base;
  for (let i = 2; ; i += 1) if (!set.has(`${base}-${String(i)}`)) return `${base}-${String(i)}`;
}

async function freeModelSlug(tx: Tx, makeId: string, name: string, type: VehicleType): Promise<string> {
  const [make] = await tx
    .select({ slug: vehicleMakes.slug })
    .from(vehicleMakes)
    .where(eq(vehicleMakes.id, makeId))
    .limit(1);
  if (!make) throw new ValidationError('Unknown make', 'VEHICLE_NOT_IN_CATALOGUE');
  const base = `${make.slug}-${vehicleSlug(name)}-${type.toLowerCase()}`;
  const taken = await tx
    .select({ slug: vehicleModels.slug })
    .from(vehicleModels)
    .where(sql`${vehicleModels.slug} = ${base} or ${vehicleModels.slug} like ${`${base}-%`}`);
  const set = new Set(taken.map((r) => r.slug));
  if (!set.has(base)) return base;
  for (let i = 2; ; i += 1) if (!set.has(`${base}-${String(i)}`)) return `${base}-${String(i)}`;
}

type ModelValues = Omit<AdminVehicleModelInput, 'expectedVersion'>;

function modelColumns(input: ModelValues) {
  if (!bodyFitsType(input.body, input.type))
    throw new ValidationError('This body does not fit the vehicle type', 'VEHICLE_BODY_TYPE');
  return {
    makeId: input.makeId,
    name: input.name,
    nameHi: input.nameHi,
    aliases: cleanAliases(input.aliases),
    vehicleType: input.type,
    body: input.body,
    fuels: [...new Set(input.fuels)],
    yearFrom: input.yearFrom,
    yearTo: input.yearTo,
    yearsApprox: input.yearsApprox,
    discontinued: input.yearTo !== null,
    popular: input.popular,
    active: input.active,
  };
}

async function insertModel(
  tx: Tx,
  staffUserId: string,
  input: ModelValues,
  source: 'admin' | 'custom',
): Promise<{ id: string; version: number }> {
  const cols = modelColumns(input);
  const [row] = await tx
    .insert(vehicleModels)
    .values({
      ...cols,
      slug: await freeModelSlug(tx, input.makeId, input.name, input.type),
      source,
      editedAt: new Date(),
      editedBy: staffUserId,
    })
    .returning({ id: vehicleModels.id, version: vehicleModels.version });
  if (!row) throw new Error('model insert returned nothing');
  await audit(tx, staffUserId, 'vehicle.model_created', row.id, null, cols);
  await recordServerEvent(tx, 'admin_vehicle_model_saved', {
    userId: staffUserId,
    props: { modelId: row.id, makeId: input.makeId, type: input.type, action: 'created' },
  });
  return row;
}

export async function saveVehicleModel(
  db: Tx,
  a: { modelId: string | null; staffUserId: string; input: AdminVehicleModelInput },
): Promise<{ id: string; version: number }> {
  const { expectedVersion, ...input } = a.input;
  return db
    .transaction(async (tx) => {
      if (a.modelId === null) return insertModel(tx, a.staffUserId, input, 'admin');
      if (expectedVersion === undefined) throw new ValidationError('version is required', 'VERSION_REQUIRED');
      const [before] = await tx.select().from(vehicleModels).where(eq(vehicleModels.id, a.modelId)).limit(1);
      if (!before) throw new NotFoundError();
      const cols = modelColumns(input);
      const [row] = await tx
        .update(vehicleModels)
        .set({ ...cols, editedAt: new Date(), editedBy: a.staffUserId })
        .where(and(eq(vehicleModels.id, a.modelId), eq(vehicleModels.version, expectedVersion)))
        .returning({ id: vehicleModels.id, version: vehicleModels.version });
      if (!row)
        throw new ConflictError('This model changed elsewhere: reload and try again', 'STALE_VERSION');
      const { updatedAt: _u, createdAt: _c, editedAt: _e, ...was } = before;
      await audit(tx, a.staffUserId, 'vehicle.model_saved', row.id, was, cols);
      await recordServerEvent(tx, 'admin_vehicle_model_saved', {
        userId: a.staffUserId,
        props: { modelId: row.id, makeId: input.makeId, type: input.type, action: 'updated' },
      });
      return row;
    })
    .catch(mapPgError);
}

/** The queue "Vehicles people typed": most-typed first, at most 200 rows per status. */
export async function listCustomVehicles(db: Tx, status: VehicleCustomStatus): Promise<AdminVehicleCustom[]> {
  const rows = await db
    .select({ e: vehicleCustomEntries, makeName: vehicleMakes.name })
    .from(vehicleCustomEntries)
    .leftJoin(vehicleMakes, eq(vehicleMakes.id, vehicleCustomEntries.makeId))
    .where(eq(vehicleCustomEntries.status, status))
    .orderBy(desc(vehicleCustomEntries.useCount), desc(vehicleCustomEntries.lastSeenAt))
    .limit(200);
  return rows.map(({ e, makeName }) => ({
    id: e.id,
    type: e.vehicleType as VehicleType,
    makeText: e.makeText,
    modelText: e.modelText,
    makeId: e.makeId,
    makeName,
    useCount: e.useCount,
    lastSurface: e.lastSurface as VehiclePickSurface,
    firstSeenAt: e.firstSeenAt.toISOString(),
    lastSeenAt: e.lastSeenAt.toISOString(),
    status: e.status as VehicleCustomStatus,
    resolvedModelId: e.resolvedModelId,
    version: e.version,
  }));
}

/** "Add to catalogue": creates the make (when new) and the model, then closes the entry (compare-and-set). */
export async function addCustomVehicleToCatalogue(
  db: Tx,
  a: { entryId: string; staffUserId: string; input: AdminVehicleCustomAddInput },
): Promise<{ id: string; version: number; modelId: string }> {
  const { expectedVersion, makeId, makeName, ...model } = a.input;
  return db
    .transaction(async (tx) => {
      const [entry] = await tx
        .select()
        .from(vehicleCustomEntries)
        .where(eq(vehicleCustomEntries.id, a.entryId))
        .limit(1);
      if (!entry) throw new NotFoundError();
      if (entry.status !== 'open')
        throw new ConflictError('This entry was already handled', 'VEHICLE_CUSTOM_CLOSED');
      let useMake = makeId;
      if (useMake === null) {
        const name = (makeName ?? '').trim();
        const [found] = await tx
          .select({ id: vehicleMakes.id })
          .from(vehicleMakes)
          .where(sql`lower(${vehicleMakes.name}) = lower(${name})`)
          .limit(1);
        if (found) useMake = found.id;
        else {
          const [made] = await tx
            .insert(vehicleMakes)
            .values({
              name,
              slug: await freeMakeSlug(tx, name),
              source: 'custom',
              editedAt: new Date(),
              editedBy: a.staffUserId,
            })
            .returning({ id: vehicleMakes.id });
          if (!made) throw new Error('make insert returned nothing');
          useMake = made.id;
          await audit(tx, a.staffUserId, 'vehicle.make_created', made.id, null, { name, from: a.entryId });
          await recordServerEvent(tx, 'admin_vehicle_make_saved', {
            userId: a.staffUserId,
            props: { makeId: made.id, action: 'created' },
          });
        }
      }
      const created = await insertModel(tx, a.staffUserId, { ...model, makeId: useMake }, 'custom');
      const [row] = await tx
        .update(vehicleCustomEntries)
        .set({
          status: 'added',
          resolvedModelId: created.id,
          resolvedBy: a.staffUserId,
          resolvedAt: new Date(),
        })
        .where(and(eq(vehicleCustomEntries.id, a.entryId), eq(vehicleCustomEntries.version, expectedVersion)))
        .returning({ id: vehicleCustomEntries.id, version: vehicleCustomEntries.version });
      if (!row)
        throw new ConflictError('This entry changed elsewhere: reload and try again', 'STALE_VERSION');
      await audit(
        tx,
        a.staffUserId,
        'vehicle.custom_added',
        row.id,
        { status: 'open' },
        {
          status: 'added',
          modelId: created.id,
        },
      );
      await recordServerEvent(tx, 'admin_vehicle_custom_resolved', {
        userId: a.staffUserId,
        props: { entryId: row.id, action: 'added', modelId: created.id },
      });
      return { ...row, modelId: created.id };
    })
    .catch(mapPgError);
}

export async function dismissCustomVehicle(
  db: Tx,
  a: { entryId: string; staffUserId: string; expectedVersion: number },
): Promise<{ id: string; version: number }> {
  return db
    .transaction(async (tx) => {
      const [row] = await tx
        .update(vehicleCustomEntries)
        .set({ status: 'dismissed', resolvedBy: a.staffUserId, resolvedAt: new Date() })
        .where(
          and(
            eq(vehicleCustomEntries.id, a.entryId),
            eq(vehicleCustomEntries.version, a.expectedVersion),
            eq(vehicleCustomEntries.status, 'open'),
          ),
        )
        .returning({ id: vehicleCustomEntries.id, version: vehicleCustomEntries.version });
      if (!row) {
        const [exists] = await tx
          .select({ id: vehicleCustomEntries.id })
          .from(vehicleCustomEntries)
          .where(eq(vehicleCustomEntries.id, a.entryId))
          .limit(1);
        if (!exists) throw new NotFoundError();
        throw new ConflictError('This entry changed elsewhere: reload and try again', 'STALE_VERSION');
      }
      await audit(
        tx,
        a.staffUserId,
        'vehicle.custom_dismissed',
        row.id,
        { status: 'open' },
        { status: 'dismissed' },
      );
      await recordServerEvent(tx, 'admin_vehicle_custom_resolved', {
        userId: a.staffUserId,
        props: { entryId: row.id, action: 'dismissed', modelId: null },
      });
      return row;
    })
    .catch(mapPgError);
}
