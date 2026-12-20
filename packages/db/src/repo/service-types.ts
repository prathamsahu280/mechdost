import { and, asc, eq, sql } from 'drizzle-orm';
import type {
  AdminServiceType,
  CreateServiceTypeInput,
  PublicServiceType,
  UpdateServiceTypeInput,
} from '@mechdost/shared/service-types';
import { SERVICE_TYPE_SEEDS } from '@mechdost/shared/service-types-seed';
import { auditLog, serviceTypes, workshopServices } from '../schema';
import { ConflictError, mapPgError, NotFoundError, ValidationError } from './errors';
import type { Tx } from './orders';

/**
 * Workshop service types (founder 2026-12-20, option E; spec 06 "Service types"). The canonical list behind the service
 * tiles and the key every workshop menu line points at. Public: the active list in the asked language. Staff
 * (`content:write`): full list with workshop counts, add, edit with the row's `version` as the compare-and-set, switch
 * off (never delete: menus and requests keep the key). Every write has an `audit_log` row.
 */
type Row = typeof serviceTypes.$inferSelect;

const range = (min: number | null, max: number | null) =>
  min === null || max === null ? null : { minPaise: min, maxPaise: max };

function publicShape(r: Row, hi: boolean): PublicServiceType {
  return {
    key: r.key,
    group: r.grp as PublicServiceType['group'],
    vehicleTypes: r.vehicleTypes as PublicServiceType['vehicleTypes'],
    icon: r.icon as PublicServiceType['icon'],
    tone: r.tone as PublicServiceType['tone'],
    name: hi ? r.nameHi : r.name,
    description: hi ? r.descriptionHi : r.description,
    included: hi ? r.includedHi : r.includedEn,
    est2w: range(r.est2wMinPaise, r.est2wMaxPaise),
    est4w: range(r.est4wMinPaise, r.est4wMaxPaise),
    minutesLow: r.minutesLow,
    minutesHigh: r.minutesHigh,
    popularOrder: r.popularOrder,
  };
}

/** The active services, in the admin's order, in `locale` (`hi` or English). */
export async function listPublicServiceTypes(db: Tx, locale: 'en' | 'hi'): Promise<PublicServiceType[]> {
  const rows = await db
    .select()
    .from(serviceTypes)
    .where(eq(serviceTypes.active, true))
    .orderBy(asc(serviceTypes.sortOrder), asc(serviceTypes.key));
  return rows.map((r) => publicShape(r, locale === 'hi'));
}

/** One active service for its page (404 when off or unknown). */
export async function getPublicServiceType(
  db: Tx,
  key: string,
  locale: 'en' | 'hi',
): Promise<PublicServiceType | null> {
  const [r] = await db
    .select()
    .from(serviceTypes)
    .where(and(eq(serviceTypes.key, key), eq(serviceTypes.active, true)))
    .limit(1);
  return r ? publicShape(r, locale === 'hi') : null;
}

function adminShape(r: Row, workshopCount: number): AdminServiceType {
  return {
    id: r.id,
    key: r.key,
    group: r.grp as AdminServiceType['group'],
    vehicleTypes: r.vehicleTypes as AdminServiceType['vehicleTypes'],
    icon: r.icon as AdminServiceType['icon'],
    tone: r.tone as AdminServiceType['tone'],
    name: r.name,
    nameHi: r.nameHi,
    description: r.description,
    descriptionHi: r.descriptionHi,
    includedEn: r.includedEn,
    includedHi: r.includedHi,
    est2w: range(r.est2wMinPaise, r.est2wMaxPaise),
    est4w: range(r.est4wMinPaise, r.est4wMaxPaise),
    minutesLow: r.minutesLow,
    minutesHigh: r.minutesHigh,
    popularOrder: r.popularOrder,
    sortOrder: r.sortOrder,
    active: r.active,
    version: r.version,
    workshopCount,
  };
}

/** Every service (also the switched-off ones) with how many workshops list it; the admin editor. */
export async function listAdminServiceTypes(db: Tx): Promise<AdminServiceType[]> {
  const rows = await db
    .select()
    .from(serviceTypes)
    .orderBy(asc(serviceTypes.sortOrder), asc(serviceTypes.key));
  const counts = await db
    .select({ key: workshopServices.key, n: sql<number>`count(*)::int` })
    .from(workshopServices)
    .where(eq(workshopServices.active, true))
    .groupBy(workshopServices.key);
  const byKey = new Map(counts.map((c) => [c.key, c.n]));
  return rows.map((r) => adminShape(r, byKey.get(r.key) ?? 0));
}

async function oneAdmin(db: Tx, key: string): Promise<AdminServiceType> {
  const all = await listAdminServiceTypes(db);
  const found = all.find((s) => s.key === key);
  if (!found) throw new NotFoundError();
  return found;
}

function columns(i: Partial<CreateServiceTypeInput>) {
  return {
    ...(i.group !== undefined && { grp: i.group }),
    ...(i.vehicleTypes !== undefined && { vehicleTypes: [...i.vehicleTypes] }),
    ...(i.icon !== undefined && { icon: i.icon }),
    ...(i.tone !== undefined && { tone: i.tone }),
    ...(i.name !== undefined && { name: i.name }),
    ...(i.nameHi !== undefined && { nameHi: i.nameHi }),
    ...(i.description !== undefined && { description: i.description }),
    ...(i.descriptionHi !== undefined && { descriptionHi: i.descriptionHi }),
    ...(i.includedEn !== undefined && { includedEn: i.includedEn }),
    ...(i.includedHi !== undefined && { includedHi: i.includedHi }),
    ...(i.est2w !== undefined && {
      est2wMinPaise: i.est2w?.minPaise ?? null,
      est2wMaxPaise: i.est2w?.maxPaise ?? null,
    }),
    ...(i.est4w !== undefined && {
      est4wMinPaise: i.est4w?.minPaise ?? null,
      est4wMaxPaise: i.est4w?.maxPaise ?? null,
    }),
    ...(i.minutesLow !== undefined && { minutesLow: i.minutesLow }),
    ...(i.minutesHigh !== undefined && { minutesHigh: i.minutesHigh }),
    ...(i.popularOrder !== undefined && { popularOrder: i.popularOrder }),
    ...(i.sortOrder !== undefined && { sortOrder: i.sortOrder }),
    ...(i.active !== undefined && { active: i.active }),
  };
}

function mapWrite(err: unknown): never {
  try {
    return mapPgError(err);
  } catch (e) {
    if (e instanceof ConflictError && e.code === 'UNIQUE_VIOLATION')
      throw new ConflictError('That key or popular slot is already taken', 'SERVICE_TYPE_TAKEN');
    throw e;
  }
}

export async function createServiceType(
  db: Tx,
  input: { staffUserId: string; body: CreateServiceTypeInput },
): Promise<AdminServiceType> {
  const { key, ...rest } = input.body;
  await db
    .transaction(async (tx) => {
      const values = columns(rest);
      await tx.insert(serviceTypes).values({
        key,
        createdBy: input.staffUserId,
        ...values,
      } as typeof serviceTypes.$inferInsert);
      await tx.insert(auditLog).values({
        actorUserId: input.staffUserId,
        actorRole: 'admin',
        action: 'service_type.created',
        entity: 'service_type',
        entityId: key,
        after: { key, ...rest },
        reason: null,
      });
    })
    .catch(mapWrite);
  return oneAdmin(db, key);
}

export async function updateServiceType(
  db: Tx,
  input: { staffUserId: string; key: string; body: UpdateServiceTypeInput },
): Promise<AdminServiceType> {
  const { expectedVersion, ...rest } = input.body;
  await db
    .transaction(async (tx) => {
      const [before] = await tx.select().from(serviceTypes).where(eq(serviceTypes.key, input.key)).limit(1);
      if (!before) throw new NotFoundError();
      const set = columns(rest);
      if (Object.keys(set).length === 0) throw new ValidationError('Nothing to change', 'NOTHING_TO_CHANGE');
      // The pair must stay ordered after a partial edit (the CHECK would say so too).
      const low = rest.minutesLow ?? before.minutesLow;
      const high = rest.minutesHigh ?? before.minutesHigh;
      if (high < low) throw new ValidationError('max below min', 'MINUTES_ORDER');
      const [row] = await tx
        .update(serviceTypes)
        .set(set)
        .where(and(eq(serviceTypes.key, input.key), eq(serviceTypes.version, expectedVersion)))
        .returning({ id: serviceTypes.id });
      if (!row) throw new ConflictError('This service changed meanwhile; reload it', 'STALE_SERVICE_TYPE');
      await tx.insert(auditLog).values({
        actorUserId: input.staffUserId,
        actorRole: 'admin',
        action: 'service_type.updated',
        entity: 'service_type',
        entityId: input.key,
        before: { fields: Object.keys(set), active: before.active, popularOrder: before.popularOrder },
        after: rest,
        reason: null,
      });
    })
    .catch(mapWrite);
  return oneAdmin(db, input.key);
}

/** Add-only: inserts the starting 13 that are missing; `update` refreshes rows nobody edited since the seed (version 1). */
export async function seedServiceTypes(
  db: Tx,
  opts: { update?: boolean; dryRun?: boolean } = {},
): Promise<{ added: string[]; refreshed: string[]; kept: string[] }> {
  const existing = await db
    .select({ key: serviceTypes.key, version: serviceTypes.version })
    .from(serviceTypes);
  const have = new Map(existing.map((e) => [e.key, e.version]));
  const out = { added: [] as string[], refreshed: [] as string[], kept: [] as string[] };
  for (const s of SERVICE_TYPE_SEEDS) {
    const cols = {
      grp: s.group,
      vehicleTypes: [...s.vehicleTypes],
      icon: s.icon,
      tone: s.tone,
      name: s.name,
      nameHi: s.nameHi,
      description: s.description,
      descriptionHi: s.descriptionHi,
      includedEn: [...s.includedEn],
      includedHi: [...s.includedHi],
      est2wMinPaise: s.est2w?.[0] ?? null,
      est2wMaxPaise: s.est2w?.[1] ?? null,
      est4wMinPaise: s.est4w?.[0] ?? null,
      est4wMaxPaise: s.est4w?.[1] ?? null,
      minutesLow: s.minutes[0],
      minutesHigh: s.minutes[1],
      popularOrder: s.popularOrder,
      sortOrder: s.sortOrder,
    };
    const version = have.get(s.key);
    if (version === undefined) {
      out.added.push(s.key);
      if (!opts.dryRun) await db.insert(serviceTypes).values({ key: s.key, ...cols });
    } else if (opts.update && version === 1) {
      out.refreshed.push(s.key);
      if (!opts.dryRun)
        await db
          .update(serviceTypes)
          .set(cols)
          .where(and(eq(serviceTypes.key, s.key), eq(serviceTypes.version, 1)));
    } else out.kept.push(s.key);
  }
  return out;
}

/**
 * A workshop's menu may use a canonical key, or one it already has (existing lines stay as they are). Unknown keys are
 * refused so the tiles and the finder can rely on the list. Returns nothing; throws `SERVICE_KEY_UNKNOWN` with the keys.
 */
export async function assertMenuKeysKnown(
  tx: Tx,
  workshopId: string,
  keys: readonly string[],
): Promise<void> {
  if (keys.length === 0) return;
  const known = await tx
    .select({ key: serviceTypes.key })
    .from(serviceTypes)
    .where(eq(serviceTypes.active, true));
  const own = await tx
    .select({ key: workshopServices.key })
    .from(workshopServices)
    .where(eq(workshopServices.workshopId, workshopId));
  const ok = new Set([...known.map((k) => k.key), ...own.map((k) => k.key)]);
  const bad = keys.filter((k) => !ok.has(k));
  if (bad.length > 0)
    throw new ValidationError('Pick services from the MechDost list', 'SERVICE_KEY_UNKNOWN', { keys: bad });
}
