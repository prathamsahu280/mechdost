import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { ADDRESS_LINE_MAX } from '@mechdost/shared/account';
import { publicCode } from '@mechdost/shared/ids';
import {
  WORKSHOP_APPLICATION_VEHICLES,
  type WorkshopApplicationVehicle,
} from '@mechdost/shared/partner-codes';
import {
  isWorkshopApplicantRole,
  WorkshopApplicationSchema,
  type WorkshopApplication,
} from '@mechdost/shared/partners';
import { applicationMachine, type ApplicationStatus } from '@mechdost/shared/state';
import { placeholderAddress } from '@mechdost/shared/workshop-listing';
import { VEHICLE_TYPES, type VehicleType } from '@mechdost/shared/vehicles';
import { auditLog, partnerApplications, users } from '../schema';
import { ConflictError, ForbiddenError, NotFoundError, pgCode, ValidationError } from './errors';
import { recordServerEvent } from './events';
import { currentLabourPromiseDays } from './labour-promise';
import { queueStaffNotice } from './notices';
import type { Tx } from './orders';
import { decide, lockApplication } from './partner-applications';
import { grantRole } from './rbac';
import { requirePointInRegion } from './region-point';
import type { CityScope } from './routing';
import { cleanServicePincodes, requireMechanicPlace } from './mechanic-region';
import { num, rowsOf } from './sql-rows';
import { createWorkshop } from './workshops';
import { PLACE_GIVEN } from './workshop-listing';
import { notifyListingIncomplete } from './workshop-listing-notices';

/**
 * Workshop applications (founder 2026-12-17, Q111: "does apply as a workshop take u directly to whatsapp instead of giving
 * the form right there?"). One path with the other kinds: a row in `partner_applications` (kind `garage`, `PA-` code,
 * the same statuses, state machine, `version`, audit, events and the staff "new application" notice). The applicant is
 * signed in and the phone is the account's verified one (never typed), like the mechanic application; one open workshop
 * application per account (`partner_applications_one_open_garage_uq` backs the check). Approval creates the workshop
 * through `createWorkshop`, unpublished and unverified, and makes the applicant its owner.
 */
const OPEN = ['new', 'in_review', 'approved'] as const;

export interface SubmitWorkshopInput extends Omit<WorkshopApplication, 'consent'> {
  userId: string;
  consent: true;
}

export async function submitWorkshopApplication(
  db: Tx,
  input: SubmitWorkshopInput,
  now = new Date(),
): Promise<{ code: string; status: ApplicationStatus }> {
  const { userId, ...form } = input;
  const parsed = WorkshopApplicationSchema.safeParse(form);
  if (!parsed.success) throw new ValidationError('Check the application', 'APPLICATION_INVALID');
  const app = parsed.data;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`workshop-apply:${userId}`}, 0))`);
    const [u] = await tx
      .select({ phone: users.phone, phoneVerifiedAt: users.phoneVerifiedAt, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!u?.phone || !u.phoneVerifiedAt)
      throw new ForbiddenError('Verify your phone number to continue', 'VERIFICATION_REQUIRED');
    // The admin's labour promise (Q105): while it is on, a workshop accepts it when it applies.
    if ((await currentLabourPromiseDays(tx)) !== null && app.labourPromise !== true)
      throw new ValidationError('Accept the labour promise to apply', 'LABOUR_PROMISE_REQUIRED');
    // Partners type their own PIN (founder 2026-12-21): any Chhattisgarh PIN is fine, served or not.
    const place = await requireMechanicPlace(tx, app.pincode);
    if (app.location) await requirePointInRegion(tx, app.location);
    const [open] = await tx
      .select({ id: partnerApplications.id })
      .from(partnerApplications)
      .where(
        and(
          eq(partnerApplications.applicantUserId, userId),
          eq(partnerApplications.kind, 'garage'),
          inArray(partnerApplications.status, [...OPEN]),
        ),
      )
      .limit(1);
    if (open) throw new ConflictError('You have already applied', 'APPLICATION_OPEN');
    const code = publicCode('PA', place.cityCode, now);
    const inserted = await tx
      .insert(partnerApplications)
      .values({
        code,
        kind: 'garage',
        name: app.name,
        phone: u.phone,
        email: u.email ?? null,
        business: app.business,
        shopName: app.business,
        pincode: app.pincode,
        addressLine: app.addressLine ?? null,
        landmark: app.landmark ?? null,
        ...(app.location && {
          location: { lng: app.location.lng, lat: app.location.lat },
          // Only a phone measures: a pin set by hand has no accuracy.
          locationAccuracyM: app.location.source === 'gps' ? app.location.accuracyM : null,
          locationSource: app.location.source,
        }),
        servicePincodes: cleanServicePincodes(app.servicePincodes),
        details: app.details,
        applicantRole: app.applicantRole,
        vehicleTypes: [...app.vehicles],
        source: 'public',
        applicantUserId: userId,
        applicantClaimedAt: now,
        consentAt: now,
      })
      .returning({ id: partnerApplications.id })
      .catch((err: unknown) => {
        // The partial unique index backs the check above against two sessions of one account.
        if (pgCode(err) === '23505') throw new ConflictError('You have already applied', 'APPLICATION_OPEN');
        throw err;
      });
    const row = inserted[0];
    if (!row) throw new Error('application insert returned no row');
    await tx.insert(auditLog).values({
      actorUserId: userId,
      actorRole: 'customer',
      action: 'partner_application.submitted',
      entity: 'partner_application',
      entityId: row.id,
      after: {
        code,
        kind: 'garage',
        status: 'new',
        source: 'public',
        applicantRole: app.applicantRole,
        vehicles: app.vehicles,
        labourPromiseAccepted: app.labourPromise === true,
      },
    });
    await recordServerEvent(tx, 'partner_application_submitted', {
      userId,
      cityId: place.cityId,
      props: {
        kind: 'garage',
        source: 'public',
        gstStatus: 'none',
        products: 0,
        locationSource: app.location?.source ?? 'none',
      },
    });
    await queueStaffNotice(tx, {
      kind: 'staff.new_application',
      cityId: place.cityId,
      entityId: row.id,
      version: 1,
    });
    return { code, status: 'new' as const };
  });
}

export interface MyWorkshopApplicationRow {
  code: string;
  status: ApplicationStatus;
  createdAt: Date;
}

/** The caller's latest workshop application, or null (the apply page shows its status instead of a second form). */
export async function myWorkshopApplication(
  db: Tx,
  userId: string,
): Promise<MyWorkshopApplicationRow | null> {
  const [row] = await db
    .select({
      code: partnerApplications.code,
      status: partnerApplications.status,
      createdAt: partnerApplications.createdAt,
    })
    .from(partnerApplications)
    .where(and(eq(partnerApplications.applicantUserId, userId), eq(partnerApplications.kind, 'garage')))
    .orderBy(desc(partnerApplications.createdAt))
    .limit(1);
  return row ? { ...row, status: row.status as ApplicationStatus } : null;
}

/** Slug of a workshop made from an application: the name's Latin letters and digits plus the reference's tail (unique). */
export function workshopSlugOf(business: string, code: string): string {
  const base = business
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  const tail = code.slice(-6).toLowerCase();
  return `${base || 'workshop'}-${tail}`;
}

/** The vehicle types and the EV flag of a workshop from the application's codes (older rows: every type, no EV). */
export function workshopFleetOf(vehicles: readonly string[] | null): {
  types: VehicleType[];
  evBasic: boolean;
} {
  const codes = (vehicles ?? []).filter((v): v is WorkshopApplicationVehicle =>
    (WORKSHOP_APPLICATION_VEHICLES as readonly string[]).includes(v),
  );
  const types = VEHICLE_TYPES.filter((t) => codes.includes(t));
  return { types: types.length > 0 ? types : [...VEHICLE_TYPES], evBasic: codes.includes('EV') };
}

const DEFAULT_HOURS = { open: '09:00', close: '19:00', days: [1, 2, 3, 4, 5, 6] };

/**
 * Staff approve a workshop application: the workshop is created (unpublished, location not verified, empty menu) at the
 * address and the place the applicant gave, and the applicant becomes its `workshop_owner`. An application from before the
 * form asked for them (2026-12-25) starts at the PIN code's centre with "PIN <code>" as its address; that is a placeholder
 * (`@mechdost/shared/workshop-listing`), and staff and the owner are told. Checking the pin and showing the workshop to
 * customers stay decisions of staff. Same state machine, version check, audit, event and applicant notice as the other
 * decisions (`decide`). Both an owner and a manager get the owner role: staff already vetted the person and can change
 * the grant.
 */
export async function approveWorkshopApplication(
  db: Tx,
  input: {
    scope: CityScope;
    code: string;
    expectedVersion: number;
    staffUserId: string;
    note?: string | null;
    /** `https://wa.me/<our number>`, for the notice to an owner whose place is missing. */
    chatLink?: string | null;
  },
): Promise<{ workshopId: string; slug: string }> {
  return db.transaction(async (tx) => {
    const app = await lockApplication(tx, input.scope, input.code);
    if (app.kind !== 'garage')
      throw new ConflictError('Only workshop applications are approved here', 'NOT_A_WORKSHOP');
    applicationMachine.assert(app.status, 'approved', 'admin');
    if (app.version !== input.expectedVersion)
      throw new ConflictError('Someone else changed this application; reload', 'STALE_APPLICATION');
    const [a] = await tx
      .select({
        name: partnerApplications.name,
        phone: partnerApplications.phone,
        business: partnerApplications.business,
        pincode: partnerApplications.pincode,
        addressLine: partnerApplications.addressLine,
        landmark: partnerApplications.landmark,
        lat: sql<number | null>`ST_Y(${partnerApplications.location}::geometry)`,
        lng: sql<number | null>`ST_X(${partnerApplications.location}::geometry)`,
        vehicleTypes: partnerApplications.vehicleTypes,
        applicantUserId: partnerApplications.applicantUserId,
        applicantRole: partnerApplications.applicantRole,
      })
      .from(partnerApplications)
      .where(eq(partnerApplications.id, app.id))
      .limit(1);
    if (!a?.pincode) throw new NotFoundError('Application not found');
    const [pin] = rowsOf<{
      locality: string | null;
      locality_hi: string | null;
      district: string | null;
      lat: number | null;
      lng: number | null;
    }>(
      await tx.execute(sql`select locality, locality_hi, district, ST_Y(centroid::geometry) as lat,
        ST_X(centroid::geometry) as lng from pincodes where pincode = ${a.pincode}`),
    );
    const noCentre = () => new ValidationError('This PIN code has no map centre yet', 'PINCODE_NO_CENTRE');
    if (!pin) throw noCentre();
    // The address and the place each count for themselves: one may be missing.
    const placed = a.lat !== null && a.lng !== null;
    const at = placed ? { lat: a.lat, lng: a.lng } : { lat: pin.lat, lng: pin.lng };
    if (at.lat === null || at.lng === null) throw noCentre();
    const fleet = workshopFleetOf(a.vehicleTypes);
    const created = await createWorkshop(tx, {
      scope: input.scope,
      approveScope: input.scope,
      staffUserId: input.staffUserId,
      workshop: {
        slug: workshopSlugOf(a.business ?? a.name, input.code),
        name: (a.business ?? a.name).slice(0, 80),
        addressLine: a.addressLine
          ? [a.addressLine, a.landmark].filter(Boolean).join(', ').slice(0, ADDRESS_LINE_MAX)
          : placeholderAddress(a.pincode),
        area: pin.locality ?? pin.district ?? a.pincode,
        areaHi: pin.locality_hi,
        pincode: a.pincode,
        lat: num(at.lat),
        lng: num(at.lng),
        phone: /^\+91[6-9][0-9]{9}$/.test(a.phone) ? a.phone : null,
        vehicleTypes: fleet.types,
        evBasic: fleet.evBasic,
        pickup: false,
        hours: DEFAULT_HOURS,
        locationVerified: false,
        published: false,
        menu: [],
      },
    });
    // The pin is the owner's own, even when it lies on the centre of the PIN code (`workshop-listing.ts`).
    if (placed)
      await tx.insert(auditLog).values({
        actorUserId: input.staffUserId,
        actorRole: 'admin',
        action: PLACE_GIVEN,
        entity: 'workshop',
        entityId: created.id,
        after: { from: 'application' },
      });
    if (a.applicantUserId)
      await grantRole(tx, {
        userId: a.applicantUserId,
        role: 'workshop_owner',
        workshopId: created.id,
        grantedBy: input.staffUserId,
        reason: `workshop application approved (${isWorkshopApplicantRole(a.applicantRole) ? a.applicantRole : 'unknown'})`,
      });
    await decide(tx, app, 'approved', input.staffUserId, null, input.note ?? null, null, undefined, {
      id: created.id,
      ownerUserId: a.applicantUserId,
    });
    // Approved without a place: its owner is told now, together with the approval (founder 2026-12-25).
    await notifyListingIncomplete(tx, {
      workshopId: created.id,
      now: new Date(),
      chatLink: input.chatLink ?? null,
    });
    return { workshopId: created.id, slug: created.slug };
  });
}
