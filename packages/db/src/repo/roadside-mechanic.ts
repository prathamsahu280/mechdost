import { and, eq, sql } from 'drizzle-orm';
import type { RsaProblemType } from '@mechdost/shared/rsa';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { auditLog, rsaMechanicResponders } from '../schema';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import { flagSetting } from './checkout';
import type { Tx } from './orders';
import type { CityScope } from './routing';
import { num, rowsOf } from './sql-rows';

/**
 * An individual mechanic's roadside profile (founder 2026-12-10: "mechanics should get roadside jobs too ... the admin
 * will just route the assistance to a mechanic or workshop, its on the mechanic whether to accept it or not"). A
 * mechanic is an approved `partner_applications` row (kind `mechanic`) filed by the signed-in account
 * (`applicant_user_id`); the profile is on/off, which vehicle and problem types they take and "available now". No
 * location, no radius, no towing: staff pick the mechanic by the city and PIN area of their application. Everything is
 * behind the admin switch `roadside.mechanics_enabled` (per city, default off). Compare-and-set on `version`, audited.
 */
export interface MechanicRsaProfile {
  applicationId: string;
  name: string;
  pincode: string | null;
  /** The mechanic's city has the switch on. */
  switchedOn: boolean;
  /** Approved and not paused or suspended: only then do offers reach them. */
  standingOk: boolean;
  enabled: boolean;
  availableNow: boolean;
  vehicleTypes: VehicleType[];
  problemTypes: RsaProblemType[];
  version: number;
}

const DEFAULT = {
  enabled: false,
  availableNow: true,
  vehicleTypes: ['2W'] as VehicleType[],
  problemTypes: ['dead_battery', 'flat_tyre', 'out_of_fuel', 'minor_fix', 'unknown'] as RsaProblemType[],
  version: 0,
};

/** The caller's approved mechanic applications (not suspended). Another account's application is never in the list. */
export async function mechanicIdsOf(db: Tx, userId: string): Promise<string[]> {
  const rows = rowsOf<{ id: string }>(
    await db.execute(sql`select a.id from partner_applications a
      where a.applicant_user_id = ${userId}::uuid and a.kind = 'mechanic' and a.status = 'approved'
        and a.standing <> 'suspended'
      order by a.created_at, a.id`),
  );
  return rows.map((r) => r.id);
}

/** The city of a mechanic application (the PIN's own city, or the city that fulfils a remote PIN). */
async function mechanicCityId(db: Tx, applicationId: string): Promise<string | null> {
  const [r] = rowsOf<{ city_id: string | null }>(
    await db.execute(sql`select coalesce(p.city_id, p.fulfilment_city_id) as city_id
      from partner_applications a left join pincodes p on p.pincode = a.pincode
      where a.id = ${applicationId}::uuid`),
  );
  return r?.city_id ?? null;
}

export async function mechanicsEnabledIn(db: Tx, cityId: string | null): Promise<boolean> {
  return cityId === null ? false : flagSetting(db, cityId, 'roadside.mechanics_enabled');
}

/**
 * Whether `roadside.mechanics_enabled` is on globally or in any city: the cheap public answer behind the "Roadside jobs"
 * entries in mechanic mode (one indexed lookup on `settings`; the page then checks the mechanic's own city).
 */
export async function mechanicsRoadsideOnAnywhere(db: Tx): Promise<boolean> {
  const [r] = rowsOf<{ on: boolean }>(
    await db.execute(sql`select exists (
      select 1 from settings where key = 'roadside.mechanics_enabled' and value = 'true'::jsonb) as on`),
  );
  return r?.on === true;
}

export async function getMechanicRsaProfiles(db: Tx, userId: string): Promise<MechanicRsaProfile[]> {
  const rows = rowsOf<{
    id: string;
    name: string;
    pincode: string | null;
    standing: string;
    city_id: string | null;
    enabled: boolean | null;
    available_now: boolean | null;
    vehicle_types: string[] | null;
    problem_types: string[] | null;
    version: unknown;
  }>(
    await db.execute(sql`select a.id, a.name, a.pincode, a.standing, coalesce(p.city_id, p.fulfilment_city_id) as city_id,
        mr.enabled, mr.available_now, mr.vehicle_types, mr.problem_types, mr.version
      from partner_applications a
      left join pincodes p on p.pincode = a.pincode
      left join rsa_mechanic_responders mr on mr.application_id = a.id
      where a.applicant_user_id = ${userId}::uuid and a.kind = 'mechanic' and a.status = 'approved'
        and a.standing <> 'suspended'
      order by a.created_at, a.id`),
  );
  const out: MechanicRsaProfile[] = [];
  for (const r of rows)
    out.push({
      applicationId: r.id,
      name: r.name,
      pincode: r.pincode,
      switchedOn: await mechanicsEnabledIn(db, r.city_id),
      standingOk: r.standing === 'approved',
      enabled: r.enabled ?? DEFAULT.enabled,
      availableNow: r.available_now ?? DEFAULT.availableNow,
      vehicleTypes: (r.vehicle_types ?? DEFAULT.vehicleTypes) as VehicleType[],
      problemTypes: (r.problem_types ?? DEFAULT.problemTypes) as RsaProblemType[],
      version: r.version === null ? DEFAULT.version : num(r.version),
    });
  return out;
}

export interface MechanicRsaInput {
  enabled: boolean;
  availableNow: boolean;
  vehicleTypes: readonly VehicleType[];
  problemTypes: readonly RsaProblemType[];
  /** 0 = the mechanic has no profile row yet. */
  version: number;
}

/**
 * The mechanic saves their own profile. The application must be theirs, approved and not suspended (404 otherwise, so a
 * foreign id is indistinguishable from none); the city switch must be on (422 `ROADSIDE_MECHANICS_OFF`).
 */
export async function saveMechanicRsaProfile(
  db: Tx,
  input: { userId: string; applicationId: string; profile: MechanicRsaInput },
): Promise<{ version: number }> {
  const p = input.profile;
  if (p.problemTypes.includes('needs_towing'))
    throw new ValidationError('Individual mechanics do not take towing jobs', 'MECHANIC_NO_TOWING');
  return db.transaction(async (tx) => {
    const [own] = rowsOf<{ id: string }>(
      await tx.execute(sql`select a.id from partner_applications a
        where a.id = ${input.applicationId}::uuid and a.applicant_user_id = ${input.userId}::uuid
          and a.kind = 'mechanic' and a.status = 'approved' and a.standing <> 'suspended' for share`),
    );
    if (!own) throw new NotFoundError('Mechanic not found');
    const cityId = await mechanicCityId(tx, own.id);
    if (!(await mechanicsEnabledIn(tx, cityId)))
      throw new ValidationError('Roadside jobs for mechanics are not switched on', 'ROADSIDE_MECHANICS_OFF');
    const values = {
      enabled: p.enabled,
      availableNow: p.availableNow,
      vehicleTypes: [...p.vehicleTypes],
      problemTypes: [...p.problemTypes],
    };
    let row: { version: number } | undefined;
    if (p.version === 0) {
      [row] = await tx
        .insert(rsaMechanicResponders)
        .values({ applicationId: own.id, ...values })
        .onConflictDoNothing()
        .returning({ version: rsaMechanicResponders.version });
    } else {
      [row] = await tx
        .update(rsaMechanicResponders)
        .set(values)
        .where(
          and(eq(rsaMechanicResponders.applicationId, own.id), eq(rsaMechanicResponders.version, p.version)),
        )
        .returning({ version: rsaMechanicResponders.version });
    }
    if (!row) throw new ConflictError('Your roadside settings changed meanwhile; reload', 'STALE_OPT_IN');
    await tx.insert(auditLog).values({
      actorUserId: input.userId,
      actorRole: 'mechanic',
      action: 'mechanic.rsa_profile',
      entity: 'partner_application',
      entityId: own.id,
      after: { ...values },
    });
    await recordServerEvent(tx, 'mechanic_rsa_profile_saved', {
      userId: input.userId,
      cityId,
      props: { applicationId: own.id, enabled: p.enabled, availableNow: p.availableNow },
    });
    return row;
  });
}

export interface AdminMechanicRsa {
  enabled: boolean;
  availableNow: boolean;
  vehicleTypes: string[];
  problemTypes: string[];
  version: number;
}

/** The roadside profile of each approved mechanic in the caller's cities, keyed by application code (admin page). */
export async function listAdminMechanicRsa(
  db: Tx,
  input: { scope: CityScope },
): Promise<Record<string, AdminMechanicRsa>> {
  if (!input.scope.all && input.scope.cityIds.length === 0) return {};
  const cityFilter = input.scope.all
    ? sql``
    : sql`and coalesce(p.city_id, p.fulfilment_city_id) in (${sql.join(
        input.scope.cityIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`;
  const rows = rowsOf<{
    code: string;
    enabled: boolean;
    available_now: boolean;
    vehicle_types: string[];
    problem_types: string[];
    version: unknown;
  }>(
    await db.execute(sql`select a.code, mr.enabled, mr.available_now, mr.vehicle_types, mr.problem_types, mr.version
      from rsa_mechanic_responders mr
      join partner_applications a on a.id = mr.application_id
      join pincodes p on p.pincode = a.pincode
      where a.kind = 'mechanic' and a.status = 'approved' ${cityFilter}
      order by a.code limit 500`),
  );
  return Object.fromEntries(
    rows.map((r) => [
      r.code,
      {
        enabled: r.enabled,
        availableNow: r.available_now,
        vehicleTypes: r.vehicle_types,
        problemTypes: r.problem_types,
        version: num(r.version),
      },
    ]),
  );
}

/**
 * Staff switch one mechanic's roadside off (the mechanic can switch it on again themselves unless the mechanic's
 * standing is paused or suspended; pausing is the lasting control). Compare-and-set on the profile `version`,
 * city-scoped (404 outside the caller's cities), reason required, audited.
 */
export async function staffSwitchMechanicRsaOff(
  db: Tx,
  input: { scope: CityScope; code: string; reason: string; expectedVersion: number; staffUserId: string },
): Promise<{ version: number }> {
  return db.transaction(async (tx) => {
    const [a] = rowsOf<{ id: string; city_id: string | null }>(
      await tx.execute(sql`select a.id, coalesce(p.city_id, p.fulfilment_city_id) as city_id
        from partner_applications a join pincodes p on p.pincode = a.pincode
        where a.code = ${input.code} and a.kind = 'mechanic' and a.status = 'approved' for share of a`),
    );
    const inScope = a && (input.scope.all || (a.city_id !== null && input.scope.cityIds.includes(a.city_id)));
    if (!a || !inScope) throw new NotFoundError('Mechanic not found');
    const [row] = await tx
      .update(rsaMechanicResponders)
      .set({ enabled: false })
      .where(
        and(
          eq(rsaMechanicResponders.applicationId, a.id),
          eq(rsaMechanicResponders.version, input.expectedVersion),
        ),
      )
      .returning({ version: rsaMechanicResponders.version });
    if (!row) throw new ConflictError('This profile changed meanwhile; reload', 'STALE_OPT_IN');
    await tx.insert(auditLog).values({
      actorUserId: input.staffUserId,
      actorRole: 'staff',
      action: 'staff.mechanic_rsa_switched_off',
      entity: 'partner_application',
      entityId: a.id,
      after: { enabled: false, reason: input.reason },
    });
    await recordServerEvent(tx, 'admin_mechanic_rsa_switched_off', {
      userId: input.staffUserId,
      cityId: a.city_id,
      props: { applicationId: a.id },
    });
    return row;
  });
}
