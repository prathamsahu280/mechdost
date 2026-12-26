import { stockTracked, UNTRACKED_ON_HAND } from './stock-mode';
import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { publicCode } from '@mechdost/shared/ids';
import {
  APPLICATION_REJECT_REASONS,
  SellerApplicationSchema,
  isWorkshopApplicantRole,
  type SellerApplication,
  type WorkshopApplicantRole,
} from '@mechdost/shared/partners';
import {
  WORKSHOP_APPLICATION_VEHICLES,
  type WorkshopApplicationVehicle,
} from '@mechdost/shared/partner-codes';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import {
  USTAAD_CONSENT_NOTICE_VERSION,
  USTAAD_SEGMENT_CODES,
  USTAAD_WORK_CODES,
  type USTAAD_TRACKS,
  type USTAAD_WORK_PLACES,
} from '@mechdost/shared/ustaad/codes';
import { APPLICATION_CONSENT_SOURCE, type ApprovalJoinOutcome } from '@mechdost/shared/ustaad/approval-join';
import { applicationMachine, type ApplicationStatus } from '@mechdost/shared/state';
import { blindIndex, decryptField, encryptField, type Keyring } from '../crypto';
import {
  adminPrices,
  auditLog,
  brands,
  categories,
  consents,
  partnerApplicationProducts,
  partnerApplications,
  partnerInvites,
  pincodes,
  productVariants,
  products,
  shopPincodes,
  shopUsers,
  shops,
  users,
} from '../schema';
import { queueMechanicWelcome } from './account-welcome';
import { decodeCursor, encodeCursor, pageSize } from './cursor';
import {
  approvalJoinOutcomeOf,
  joinOnApproval,
  mechanicJoinFacts,
  type MechanicJoinFacts,
} from './ustaad/approval-join';
import { ustaadMemberOfUser } from './ustaad/members';
import type { Join } from '@mechdost/shared/ustaad/dto/members';
import { queueApplicationEmail } from './email-events';
import { notifyApplicationDecided } from './partner-approval-notify';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors';
import { newShopDeliveryMode } from './delivery-common';
import { APPLICATION_CITY_SQL, cleanServicePincodes, requireMechanicPlace } from './mechanic-region';
import { productVisible } from './visibility';
import { recordServerEvent } from './events';
import { queueStaffNotice, resolveNotices } from './notices';
import { findOpenInvite } from './partner-invites';
import type { Tx } from './orders';
import { grantRole } from './rbac';
import { saveShopOffer } from './shop-inventory';
import type { CityScope } from './routing';
import { num, rowsOf } from './sql-rows';

/**
 * Seller applications (design 2026-11-13): public form or invite link → review (or pre-approved by an invite) →
 * a `pending` shop with its delivery area. The GSTIN or enrolment number lives only in `kyc_enc`; `gstin_index`
 * (a blind index) finds duplicates without decrypting.
 */
const KYC_AAD = 'partner_applications.kyc_enc';
const GSTIN_PURPOSE = 'gstin';

export interface CoverageInput {
  pincode: string;
  shippingPaise: number;
  leadDays: number;
}

type SubmitInput =
  | { application: SellerApplication; source: 'public'; keyring: Keyring }
  | { application: SellerApplication; source: 'invite'; inviteToken: string; keyring: Keyring };

export async function submitSellerApplication(
  db: Tx,
  input: SubmitInput,
): Promise<{ code: string; status: ApplicationStatus }> {
  const parsed = SellerApplicationSchema.safeParse(input.application);
  if (!parsed.success) throw new ValidationError('Check the application', 'APPLICATION_INVALID');
  const app = parsed.data;
  return db.transaction(async (tx) => {
    // Partners type their own PIN (founder 2026-12-21): any Chhattisgarh PIN is fine, served or not.
    const place = await requireMechanicPlace(tx, app.pincode);
    const found = await tx
      .select({ id: products.id, slug: products.slug })
      .from(products)
      .where(and(inArray(products.slug, app.productSlugs), productVisible('products')));
    if (found.length !== app.productSlugs.length)
      throw new ValidationError('Some products are not in the catalogue', 'PRODUCTS');

    const gstinIndex = blindIndex(app.gstNumber, input.keyring, GSTIN_PURPOSE);
    const duplicate = await isDuplicateGstin(tx, gstinIndex, app.gstNumber, null);

    let status: ApplicationStatus = 'new';
    let inviteId: string | null = null;
    let reviewedBy: string | null = null;
    let contacts = { name: app.name, email: app.email, phone: app.phone };
    if (input.source === 'invite') {
      const invite = await findOpenInvite(tx, input.inviteToken, true);
      if (invite.cityId !== place.cityId)
        throw new ValidationError('This invite is for another city', 'INVITE_CITY');
      // The invite proves these contacts (design: pre-verified); the form cannot change them (final review).
      contacts = { name: invite.name, email: invite.email, phone: invite.phone };
      const used = await tx
        .update(partnerInvites)
        .set({ status: 'used', usedAt: sql`now()` })
        .where(and(eq(partnerInvites.id, invite.id), eq(partnerInvites.status, 'sent')))
        .returning({ createdBy: partnerInvites.createdBy });
      if (used.length === 0) throw new ConflictError('This invite has already been used', 'INVITE_USED');
      inviteId = invite.id;
      // Pre-approved by the inviting admin, unless the GSTIN is already known (then a person looks at it).
      if (!duplicate) {
        status = 'approved';
        reviewedBy = used[0]?.createdBy ?? null;
      }
    }

    const code = publicCode('PA', place.cityCode);
    const [row] = await tx
      .insert(partnerApplications)
      .values({
        code,
        kind: 'seller',
        name: contacts.name,
        phone: contacts.phone,
        email: contacts.email,
        business: app.businessName,
        shopName: app.shopName,
        shopNameHi: app.shopNameHi ?? null,
        pincode: app.pincode,
        servicePincodes: cleanServicePincodes(app.servicePincodes),
        kycEnc: encryptField(JSON.stringify({ gstNumber: app.gstNumber }), input.keyring, KYC_AAD),
        gstStatus: app.gstStatus,
        gstinIndex,
        addressLine: app.addressLine,
        landmark: app.landmark ?? null,
        location: { lng: app.location.lng, lat: app.location.lat },
        locationAccuracyM: app.location.accuracyM,
        locationSource: app.location.source,
        source: input.source,
        inviteId,
        status,
        reviewedBy,
        consentAt: new Date(),
      })
      .returning({ id: partnerApplications.id, version: partnerApplications.version });
    if (!row) throw new Error('application insert returned no row');
    await tx
      .insert(partnerApplicationProducts)
      .values(found.map((p) => ({ applicationId: row.id, productId: p.id })));
    await tx.insert(auditLog).values({
      actorUserId: reviewedBy,
      actorRole: input.source === 'invite' ? 'system' : 'guest',
      action: 'partner_application.submitted',
      entity: 'partner_application',
      entityId: row.id,
      after: { code, source: input.source, status, products: found.length, duplicateGstin: duplicate },
    });
    await recordServerEvent(tx, 'partner_application_submitted', {
      cityId: place.cityId,
      props: {
        kind: 'seller',
        source: input.source,
        gstStatus: app.gstStatus,
        products: found.length,
        locationSource: app.location.source,
      },
    });
    // Staff who review applications in this city get a bell notice; an invited applicant is already approved.
    if (status !== 'approved')
      await queueStaffNotice(tx, {
        kind: 'staff.new_application',
        cityId: place.cityId,
        entityId: row.id,
        version: 1,
      });
    if (status === 'approved') {
      // The invite stood in for the review: the shop starts with its city's PIN codes at the default charge.
      const coverage = await defaultCoverage(tx, app.pincode);
      const shopId = await createShop(tx, {
        applicationId: row.id,
        staffUserId: reviewedBy,
        coverage,
        keyring: input.keyring,
      });
      await tx
        .update(partnerApplications)
        .set({ convertedShopId: shopId })
        .where(eq(partnerApplications.id, row.id));
    }
    // Email the applicant only when the address came from an admin's invite ("approved": the invite stood in for
    // the review). A public form's address is unverified and typed by anyone, so mailing it would make us a spam /
    // phishing relay (security review 2026-11-15); public applicants keep the reference shown on screen.
    if (input.source === 'invite') {
      if (status === 'approved')
        await notifyApplicationDecided(tx, { applicationId: row.id, decision: 'approved' });
      else
        await queueApplicationEmail(tx, {
          template: 'application_received',
          applicationId: row.id,
          version: row.version,
          name: contacts.name,
          email: contacts.email,
          code,
        });
    }
    return { code, status };
  });
}

/**
 * A GSTIN staff want to set on a shop is already held by another shop, or by a seller application that is not this
 * shop's own and not rejected (code review 2026-11-14). Without a keyring (development) only shops are checked.
 */
export async function gstinHeldElsewhere(
  tx: Tx,
  gstin: string,
  keyring: Keyring | null,
  shopId: string,
): Promise<boolean> {
  const [shop] = await tx
    .select({ id: shops.id })
    .from(shops)
    .where(and(eq(shops.gstin, gstin), sql`${shops.id} <> ${shopId}`))
    .limit(1);
  if (shop) return true;
  if (!keyring) return false;
  const [app] = await tx
    .select({ id: partnerApplications.id })
    .from(partnerApplications)
    .where(
      and(
        eq(partnerApplications.gstinIndex, blindIndex(gstin, keyring, GSTIN_PURPOSE)),
        sql`${partnerApplications.status} <> 'rejected'`,
        sql`${partnerApplications.convertedShopId} is distinct from ${shopId}::uuid`,
      ),
    )
    .limit(1);
  return app !== undefined;
}

/** Another application or a shop already has this GSTIN or enrolment number. */
async function isDuplicateGstin(
  tx: Tx,
  index: string,
  gstNumber: string,
  exceptId: string | null,
): Promise<boolean> {
  const [app] = await tx
    .select({ id: partnerApplications.id })
    .from(partnerApplications)
    .where(
      and(
        eq(partnerApplications.gstinIndex, index),
        // A rejected application frees the number (same rule as gstinHeldElsewhere; audit B-M6).
        sql`${partnerApplications.status} <> 'rejected'`,
        exceptId ? sql`${partnerApplications.id} <> ${exceptId}` : undefined,
      ),
    )
    .limit(1);
  if (app) return true;
  // The shop that approving this very application created carries the same GSTIN: it is not a duplicate.
  const [own] = exceptId
    ? await tx
        .select({ shopId: partnerApplications.convertedShopId })
        .from(partnerApplications)
        .where(eq(partnerApplications.id, exceptId))
        .limit(1)
    : [];
  const [shop] = await tx
    .select({ id: shops.id })
    .from(shops)
    .where(and(eq(shops.gstin, gstNumber), own?.shopId ? sql`${shops.id} <> ${own.shopId}` : undefined))
    .limit(1);
  return shop !== undefined;
}

/** The city's active PIN codes with the default delivery charge and days (admin settings). */
export async function defaultCoverage(tx: Tx, pincode: string): Promise<CoverageInput[]> {
  const [home] = await tx
    .select({ cityId: pincodes.cityId })
    .from(pincodes)
    .where(eq(pincodes.pincode, pincode));
  if (!home?.cityId) return [];
  const pins = await tx
    .select({ pincode: pincodes.pincode })
    .from(pincodes)
    .where(and(eq(pincodes.cityId, home.cityId), eq(pincodes.active, true)))
    .orderBy(pincodes.pincode);
  const shipping = await globalInt(tx, 'partners.default_shipping_paise');
  const lead = await globalInt(tx, 'partners.default_lead_days');
  return pins.map((p) => ({ pincode: p.pincode, shippingPaise: shipping, leadDays: lead }));
}

async function globalInt(tx: Tx, key: 'partners.default_shipping_paise' | 'partners.default_lead_days') {
  const [row] = rowsOf<{ value: unknown }>(
    await tx.execute(sql`select value from settings where key = ${key} and city_id is null limit 1`),
  );
  const s = OPERATIONAL_SETTINGS[key];
  const v = row?.value;
  return typeof v === 'number' && Number.isInteger(v) && v >= s.min && v <= s.max ? v : s.default;
}

function checkCoverage(coverage: readonly CoverageInput[]) {
  if (coverage.length === 0 || coverage.length > 500)
    throw new ValidationError('Choose the PIN codes this shop delivers to', 'COVERAGE');
  const seen = new Set<string>();
  for (const c of coverage) {
    if (!/^[1-9][0-9]{5}$/.test(c.pincode) || seen.has(c.pincode))
      throw new ValidationError('Check the PIN codes', 'COVERAGE');
    seen.add(c.pincode);
    if (!Number.isInteger(c.shippingPaise) || c.shippingPaise < 0 || c.shippingPaise > 50_000)
      throw new ValidationError('Delivery charge must be ₹0 to ₹500', 'COVERAGE');
    if (!Number.isInteger(c.leadDays) || c.leadDays < 0 || c.leadDays > 14)
      throw new ValidationError('Delivery days must be 0 to 14', 'COVERAGE');
  }
}

/** Create the `pending` shop and its delivery area from an approved application. */
async function createShop(
  tx: Tx,
  input: {
    applicationId: string;
    staffUserId: string | null;
    coverage: readonly CoverageInput[];
    keyring: Keyring;
  },
): Promise<string> {
  checkCoverage(input.coverage);
  const [a] = rowsOf<{
    shop_name: string;
    shop_name_hi: string | null;
    business: string | null;
    phone: string;
    email: string | null;
    address_line: string;
    pincode: string;
    gst_status: string;
    kyc_enc: string;
    lng: number;
    lat: number;
    city_id: string;
    state_id: string;
  }>(
    await tx.execute(sql`select a.shop_name, a.shop_name_hi, a.business, a.phone, a.email, a.address_line, a.pincode,
        a.gst_status, a.kyc_enc, ST_X(a.location::geometry) as lng, ST_Y(a.location::geometry) as lat,
        ${APPLICATION_CITY_SQL} as city_id,
        coalesce(p.state_id, (select state_id from cities where code = 'RPR')) as state_id
      from partner_applications a left join pincodes p on p.pincode = a.pincode where a.id = ${input.applicationId}`),
  );
  if (!a) throw new NotFoundError('Application not found');
  const pins = await tx
    .select({ pincode: pincodes.pincode })
    .from(pincodes)
    .where(
      and(
        inArray(
          pincodes.pincode,
          input.coverage.map((c) => c.pincode),
        ),
        // A shop can only be given active PIN codes (spec 15 "PIN codes").
        eq(pincodes.active, true),
      ),
    );
  if (pins.length !== input.coverage.length)
    throw new ValidationError('Some PIN codes are not served yet', 'COVERAGE');
  const { gstNumber } = JSON.parse(decryptField(a.kyc_enc, input.keyring, KYC_AAD)) as { gstNumber: string };
  const [shop] = await tx
    .insert(shops)
    .values({
      name: a.shop_name,
      nameHi: a.shop_name_hi,
      legalName: a.business,
      // A GSTIN is printed on every tax invoice, so the shop keeps it in clear; an enrolment number is not.
      gstin: a.gst_status === 'registered' ? gstNumber : null,
      gstStatus: a.gst_status,
      phone: a.phone,
      email: a.email,
      addressLine: a.address_line,
      pincode: a.pincode,
      cityId: a.city_id,
      stateId: a.state_id,
      location: { lng: num(a.lng), lat: num(a.lat) },
      status: 'pending',
      // Agents deliver a new shop's prepaid orders only where agents are switched on (spec 24, Lead's call 11).
      deliveryMode: await newShopDeliveryMode(tx, a.city_id),
    })
    .returning({ id: shops.id });
  if (!shop) throw new Error('shop insert returned no row');
  await tx.insert(shopPincodes).values(
    input.coverage.map((c) => ({
      shopId: shop.id,
      pincode: c.pincode,
      shippingPaise: c.shippingPaise,
      leadDays: c.leadDays,
    })),
  );
  await tx.insert(auditLog).values({
    actorUserId: input.staffUserId,
    actorRole: input.staffUserId ? 'staff' : 'system',
    action: 'shop.created_from_application',
    entity: 'shop',
    entityId: shop.id,
    after: { applicationId: input.applicationId, pincodes: input.coverage.length },
  });
  return shop.id;
}

export async function lockApplication(tx: Tx, scope: CityScope, code: string) {
  const [row] = rowsOf<{
    id: string;
    status: ApplicationStatus;
    version: number;
    city_id: string;
    kind: string;
  }>(
    await tx.execute(sql`select a.id, a.status, a.version, ${APPLICATION_CITY_SQL} as city_id, a.kind from partner_applications a
      left join pincodes p on p.pincode = a.pincode where a.code = ${code} for update of a`),
  );
  if (!row || (!scope.all && !scope.cityIds.includes(row.city_id)))
    throw new NotFoundError('Application not found');
  return { ...row, version: num(row.version) };
}

export async function approveApplication(
  db: Tx,
  input: {
    scope: CityScope;
    code: string;
    expectedVersion: number;
    staffUserId: string;
    coverage: readonly CoverageInput[];
    keyring: Keyring;
    /** `whatsapp` when approved by the button of a staff WhatsApp alert (audit and analytics say so). */
    channel?: 'whatsapp';
  },
): Promise<{ shopId: string }> {
  return db.transaction(async (tx) => {
    const app = await lockApplication(tx, input.scope, input.code);
    if (app.kind !== 'seller')
      throw new ConflictError('Only seller applications create shops', 'NOT_A_SELLER');
    applicationMachine.assert(app.status, 'approved', 'admin');
    if (app.version !== input.expectedVersion)
      throw new ConflictError('Someone else changed this application; reload', 'STALE_APPLICATION');
    const shopId = await createShop(tx, {
      applicationId: app.id,
      staffUserId: input.staffUserId,
      coverage: input.coverage,
      keyring: input.keyring,
    });
    await decide(tx, app, 'approved', input.staffUserId, null, null, shopId, input.channel);
    if (await listPickedOnApproval(tx))
      await listPickedProducts(tx, {
        applicationId: app.id,
        shopId,
        cityId: app.city_id,
        staffUserId: input.staffUserId,
      });
    return { shopId };
  });
}

async function listPickedOnApproval(tx: Tx): Promise<boolean> {
  const key = 'partners.list_picked_products_on_approval';
  const [row] = rowsOf<{ value: unknown }>(
    await tx.execute(sql`select value from settings where key = ${key} and city_id is null limit 1`),
  );
  return typeof row?.value === 'boolean' ? row.value : OPERATIONAL_SETTINGS[key].default;
}

/**
 * The seller's picked products become the shop's offers where the admin has a city price (audit B-H2, 2026-12-10):
 * price = that city price, stock 0 (the shop sets it), shop stays pending. A pack the offer rules refuse is skipped
 * (savepoint per row); products with no admin price are left for the shop to price.
 */
async function listPickedProducts(
  tx: Tx,
  input: { applicationId: string; shopId: string; cityId: string; staffUserId: string },
): Promise<void> {
  const rows = await tx
    .select({ sku: productVariants.sku, pricePaise: adminPrices.sellingPaise })
    .from(partnerApplicationProducts)
    .innerJoin(productVariants, eq(productVariants.productId, partnerApplicationProducts.productId))
    .innerJoin(
      adminPrices,
      and(
        eq(adminPrices.variantId, productVariants.id),
        eq(adminPrices.cityId, input.cityId),
        isNull(adminPrices.pincode),
      ),
    )
    .where(eq(partnerApplicationProducts.applicationId, input.applicationId));
  // No-stock mode (founder 2026-12-09): the listing carries the untracked count; with tracking on it starts at 0.
  const onHand = (await stockTracked(tx)) ? 0 : UNTRACKED_ON_HAND;
  for (const row of rows) {
    try {
      await saveShopOffer(tx, {
        shopId: input.shopId,
        sku: row.sku,
        expectedVersion: null,
        changes: { sellingPaise: row.pricePaise, onHand, active: true },
        actorUserId: input.staffUserId,
        actorRole: 'staff',
        goLive: false,
      });
    } catch (err) {
      if (!(err instanceof ValidationError || err instanceof ConflictError || err instanceof NotFoundError))
        throw err;
    }
  }
}

export async function rejectApplication(
  db: Tx,
  input: {
    scope: CityScope;
    code: string;
    expectedVersion: number;
    staffUserId: string;
    reasonCode: (typeof APPLICATION_REJECT_REASONS)[number];
    note?: string | null;
  },
): Promise<void> {
  if (!(APPLICATION_REJECT_REASONS as readonly string[]).includes(input.reasonCode))
    throw new ValidationError('Choose a reason', 'REASON_CODE');
  await db.transaction(async (tx) => {
    const app = await lockApplication(tx, input.scope, input.code);
    applicationMachine.assert(app.status, 'rejected', 'admin');
    if (app.version !== input.expectedVersion)
      throw new ConflictError('Someone else changed this application; reload', 'STALE_APPLICATION');
    await decide(tx, app, 'rejected', input.staffUserId, input.reasonCode, input.note ?? null);
  });
}

/**
 * "Apply as a mechanic", signed in (founder 2026-11-30: the Mechanic Network is for workshops and approved mechanics).
 * The application belongs to the account that sends it (`applicant_user_id`) and carries that account's verified
 * phone, so an approval can only ever make this account eligible (never a number typed by someone else). One open
 * application per account (`APPLICATION_OPEN`); a rejected one can be followed by a new one.
 */
export async function submitMechanicApplication(
  db: Tx,
  input: {
    userId: string;
    name: string;
    pincode: string;
    specialities: readonly string[];
    yearsClaimed: number;
    serviceRadiusKm: number;
    servicePincodes?: readonly string[] | undefined;
    note?: string | undefined;
    track?: (typeof USTAAD_TRACKS)[number] | undefined;
    workPlace?: (typeof USTAAD_WORK_PLACES)[number] | undefined;
    /** The person's own tick "Save my profile for the mechanic network"; absent = not given. */
    profileConsent?: true | undefined;
  },
): Promise<{ code: string; status: ApplicationStatus }> {
  return db.transaction(async (tx) => {
    const [u] = await tx
      .select({ phone: users.phone, phoneVerifiedAt: users.phoneVerifiedAt, email: users.email })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);
    if (!u?.phone || !u.phoneVerifiedAt)
      throw new ForbiddenError('Verify your phone number to continue', 'VERIFICATION_REQUIRED');
    const place = await requireMechanicPlace(tx, input.pincode);
    const [open] = await tx
      .select({ id: partnerApplications.id })
      .from(partnerApplications)
      .where(
        and(
          eq(partnerApplications.applicantUserId, input.userId),
          eq(partnerApplications.kind, 'mechanic'),
          inArray(partnerApplications.status, ['new', 'in_review', 'approved']),
        ),
      )
      .limit(1)
      .for('update');
    if (open) throw new ConflictError('You have already applied', 'APPLICATION_OPEN');
    const code = publicCode('PA', place.cityCode);
    const [row] = await tx
      .insert(partnerApplications)
      .values({
        code,
        kind: 'mechanic',
        name: input.name,
        phone: u.phone,
        email: u.email ?? null,
        pincode: input.pincode,
        servicePincodes: cleanServicePincodes(input.servicePincodes),
        details: input.note ?? null,
        specialities: [...new Set(input.specialities)],
        yearsClaimed: input.yearsClaimed,
        serviceRadiusKm: input.serviceRadiusKm,
        source: 'public',
        applicantUserId: input.userId,
        applicantClaimedAt: new Date(),
        consentAt: new Date(),
      })
      .returning({ id: partnerApplications.id });
    if (!row) throw new Error('application insert returned no row');
    await tx.insert(auditLog).values({
      actorUserId: input.userId,
      actorRole: 'customer',
      action: 'partner_application.submitted',
      entity: 'partner_application',
      entityId: row.id,
      after: {
        code,
        kind: 'mechanic',
        status: 'new',
        ...(input.track && input.workPlace
          ? { join: { track: input.track, workPlace: input.workPlace } }
          : {}),
      },
    });
    if (input.profileConsent)
      await tx.insert(consents).values({
        userId: input.userId,
        purpose: 'ustaad_profile',
        granted: true,
        noticeVersion: USTAAD_CONSENT_NOTICE_VERSION,
        source: APPLICATION_CONSENT_SOURCE,
      });
    await recordServerEvent(tx, 'partner_application_submitted', {
      userId: input.userId,
      cityId: place.cityId,
      props: { kind: 'mechanic', source: 'public', gstStatus: 'none', products: 0, locationSource: 'none' },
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

export interface MyMechanicApplicationRow {
  code: string;
  status: ApplicationStatus;
  createdAt: Date;
  pincode: string | null;
  /** Null on applications sent before the structured form (they only had free text). */
  specialities: string[] | null;
  yearsClaimed: number | null;
  serviceRadiusKm: number | null;
  /** Approved and not a member: what the one-screen join is filled with; null when details are missing. */
  join: (MechanicJoinFacts & { track: Join['track']; workPlace: Join['workPlace'] }) | null;
}

/** The caller's latest mechanic application, or null (the apply page shows its status instead of a second form). */
export async function myMechanicApplication(
  db: Tx,
  userId: string,
): Promise<MyMechanicApplicationRow | null> {
  const [row] = await db
    .select({
      id: partnerApplications.id,
      code: partnerApplications.code,
      status: partnerApplications.status,
      createdAt: partnerApplications.createdAt,
      pincode: partnerApplications.pincode,
      specialities: partnerApplications.specialities,
      yearsClaimed: partnerApplications.yearsClaimed,
      serviceRadiusKm: partnerApplications.serviceRadiusKm,
    })
    .from(partnerApplications)
    .where(and(eq(partnerApplications.applicantUserId, userId), eq(partnerApplications.kind, 'mechanic')))
    .orderBy(desc(partnerApplications.createdAt))
    .limit(1);
  if (!row) return null;
  const { id, ...rest } = row;
  const status = row.status as ApplicationStatus;
  const member = status === 'approved' ? await ustaadMemberOfUser(db, userId) : null;
  const facts =
    status === 'approved' && (!member || member.status === 'left') ? await mechanicJoinFacts(db, id) : null;
  return {
    ...rest,
    status,
    // Shown with "Change" before anything is saved, so a default is the person's to correct.
    join: facts ? { ...facts, track: facts.track ?? 'ustaad', workPlace: facts.workPlace ?? 'shop' } : null,
  };
}

/**
 * Staff approve a mechanic application: no shop or workshop is created; the applicant's account becomes eligible for
 * the Mechanic Network (`ustaadEligibilityOf`) and, when it gave the consent with the form, a member at once (founder
 * 2026-12-26; `joinOnApproval`). Same state machine, version check, audit, event and email as the other decisions.
 * One message to the applicant: the approval, or the network's welcome when the approval message did not go.
 */
export async function approveMechanicApplication(
  db: Tx,
  input: {
    scope: CityScope;
    code: string;
    expectedVersion: number;
    staffUserId: string;
    note?: string | null;
    channel?: 'whatsapp';
  },
): Promise<{ membership: ApprovalJoinOutcome; applicantUserId: string | null }> {
  return db.transaction(async (tx) => {
    const app = await lockApplication(tx, input.scope, input.code);
    if (app.kind !== 'mechanic')
      throw new ConflictError('Only mechanic applications are approved here', 'NOT_A_MECHANIC');
    applicationMachine.assert(app.status, 'approved', 'admin');
    if (app.version !== input.expectedVersion)
      throw new ConflictError('Someone else changed this application; reload', 'STALE_APPLICATION');
    const told = await decide(
      tx,
      app,
      'approved',
      input.staffUserId,
      null,
      input.note ?? null,
      null,
      input.channel,
    );
    const { outcome, userId } = await joinOnApproval(tx, {
      applicationId: app.id,
      staffUserId: input.staffUserId,
    });
    if (outcome.created && userId && !told.whatsapp) await queueMechanicWelcome(tx, userId);
    return { membership: outcome, applicantUserId: userId };
  });
}

export async function decide(
  tx: Tx,
  app: { id: string; status: ApplicationStatus; version: number; city_id: string },
  to: 'approved' | 'rejected',
  staffUserId: string,
  reasonCode: string | null,
  note: string | null = null,
  convertedShopId: string | null = null,
  channel?: 'whatsapp',
  /** An approved workshop application: the workshop it became and the account that now owns it. */
  workshop?: { id: string; ownerUserId: string | null },
) {
  const updated = await tx
    .update(partnerApplications)
    .set({
      status: to,
      reviewedBy: staffUserId,
      reasonCode,
      reviewNote: note,
      ...(convertedShopId ? { convertedShopId } : {}),
      ...(workshop ? { convertedWorkshopId: workshop.id, ownerUserId: workshop.ownerUserId } : {}),
    })
    .where(
      and(
        eq(partnerApplications.id, app.id),
        eq(partnerApplications.status, app.status),
        eq(partnerApplications.version, app.version),
      ),
    )
    .returning({ id: partnerApplications.id });
  if (updated.length === 0)
    throw new ConflictError('Someone else changed this application; reload', 'STALE_APPLICATION');
  // Decided: the staff "new application" notice is done, for everyone who got it.
  await resolveNotices(tx, { kinds: ['staff.new_application'], entityIds: [app.id] });
  await tx.insert(auditLog).values({
    actorUserId: staffUserId,
    actorRole: 'staff',
    action: `partner_application.${to}`,
    entity: 'partner_application',
    entityId: app.id,
    before: { status: app.status },
    after: {
      status: to,
      reasonCode,
      ...(channel ? { channel } : {}),
      ...(workshop ? { workshopId: workshop.id } : {}),
    },
  });
  await recordServerEvent(tx, 'partner_application_decided', {
    userId: staffUserId,
    cityId: app.city_id,
    props: { decision: to, reasonCode, ...(channel ? { channel } : {}) },
  });
  // Tell the applicant (spec 10; founder 2026-12-10, 2026-12-22): WhatsApp + bell + email, approved or rejected (reason from its code).
  return notifyApplicationDecided(tx, { applicationId: app.id, decision: to, reasonCode });
}

export interface ApplicationProductLine {
  slug: string;
  name: string;
  nameHi: string | null;
  brand: string;
  categorySlug: string;
  category: string;
  categoryHi: string | null;
  /** Pack of the cheapest active variant ("500 ml", or its size option); null when it has none. */
  pack: string | null;
  mrpPaise: number | null;
  packCount: number;
}

/** The picked products of one application, by category then name (indexed: PK on the link table, FK joins). */
async function applicationProductList(db: Tx, applicationId: string): Promise<ApplicationProductLine[]> {
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      nameHi: products.nameHi,
      brand: brands.name,
      categorySlug: categories.slug,
      category: categories.name,
      categoryHi: categories.nameHi,
    })
    .from(partnerApplicationProducts)
    .innerJoin(products, eq(products.id, partnerApplicationProducts.productId))
    .innerJoin(brands, eq(brands.id, products.brandId))
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(eq(partnerApplicationProducts.applicationId, applicationId));
  if (rows.length === 0) return [];
  const variants = await db
    .select({
      productId: productVariants.productId,
      mrpPaise: productVariants.mrpPaise,
      netQty: productVariants.netQty,
      netUnit: productVariants.netUnit,
      options: productVariants.options,
    })
    .from(productVariants)
    .where(
      and(
        inArray(
          productVariants.productId,
          rows.map((r) => r.id),
        ),
        eq(productVariants.status, 'active'),
      ),
    );
  const lines = rows.map((r): ApplicationProductLine => {
    const mine = variants.filter((v) => v.productId === r.id);
    const priced = mine.filter((v) => v.mrpPaise !== null).sort((x, y) => num(x.mrpPaise) - num(y.mrpPaise));
    const first = priced[0] ?? mine[0];
    const size =
      first?.options && typeof first.options === 'object'
        ? (first.options as Record<string, unknown>).size
        : null;
    return {
      slug: r.slug,
      name: r.name,
      nameHi: r.nameHi,
      brand: r.brand,
      categorySlug: r.categorySlug,
      category: r.category,
      categoryHi: r.categoryHi,
      pack:
        first?.netQty !== null && first?.netQty !== undefined && first.netUnit
          ? `${String(first.netQty)} ${first.netUnit}`
          : typeof size === 'string'
            ? size
            : null,
      mrpPaise: first?.mrpPaise === null || first?.mrpPaise === undefined ? null : num(first.mrpPaise),
      packCount: mine.length,
    };
  });
  return lines.sort((x, y) => x.category.localeCompare(y.category) || x.name.localeCompare(y.name));
}

export interface ApplicationDetail {
  code: string;
  /** What the person applied as (`seller`, `garage`, `mechanic`, `delivery_agent`). */
  kind: string;
  status: ApplicationStatus;
  version: number;
  source: string;
  name: string;
  phone: string;
  email: string | null;
  businessName: string | null;
  shopName: string | null;
  gstStatus: string | null;
  gstNumber: string | null;
  duplicateGstin: boolean;
  addressLine: string | null;
  landmark: string | null;
  pincode: string;
  location: { lat: number; lng: number; accuracyM: number | null; source: string | null } | null;
  products: number;
  productSlugs: string[];
  /** The products the seller picked, with brand, category, cheapest active pack and its MRP (staff detail). */
  productList: ApplicationProductLine[];
  /** Mechanic applications with typed answers (codes, not labels); null on other kinds and old free-text ones. */
  mechanic: {
    vehicles: string[];
    work: string[];
    yearsExperience: number | null;
    areas: string[];
  } | null;
  /** The areas the applicant says it serves (founder 2026-12-21): PIN, area name when we know it, never auto-applied. */
  servicePincodes: { pincode: string; area: string | null; areaHi: string | null; known: boolean }[];
  details: string | null;
  /** Workshop applications (founder 2026-12-06): `owner` or `manager`; null on older rows and other kinds. */
  applicantRole: WorkshopApplicantRole | null;
  /** Workshop applications (founder 2026-12-17): the vehicle codes it services; null on older rows and other kinds. */
  vehicleTypes: WorkshopApplicationVehicle[] | null;
  reasonCode: string | null;
  /** An approved mechanic: did the approval make the person a member, and if not why (null = approved before). */
  membership: ApprovalJoinOutcome | null;
  createdAt: string;
}

/** One application for staff (the GST number is decrypted for `applications:review` callers only). */
export async function getApplication(
  db: Tx,
  scope: CityScope,
  code: string,
  keyring: Keyring,
): Promise<ApplicationDetail> {
  const [a] = rowsOf<{
    id: string;
    code: string;
    kind: string;
    status: ApplicationStatus;
    version: unknown;
    source: string;
    name: string;
    phone: string;
    email: string | null;
    business: string | null;
    shop_name: string | null;
    gst_status: string | null;
    kyc_enc: string | null;
    gstin_index: string | null;
    address_line: string | null;
    landmark: string | null;
    pincode: string;
    lat: number | null;
    lng: number | null;
    location_accuracy_m: number | null;
    location_source: string | null;
    reason_code: string | null;
    specialities: string[] | null;
    years_claimed: number | null;
    service_radius_km: number | null;
    details: string | null;
    applicant_role: string | null;
    vehicle_types: string[] | null;
    service_pincodes: string[] | null;
    created_at: string;
    city_id: string;
  }>(
    await db.execute(sql`select a.*, ST_Y(a.location::geometry) as lat, ST_X(a.location::geometry) as lng,
      ${APPLICATION_CITY_SQL} as city_id
      from partner_applications a left join pincodes p on p.pincode = a.pincode where a.code = ${code}`),
  );
  if (!a || (!scope.all && !scope.cityIds.includes(a.city_id)))
    throw new NotFoundError('Application not found');
  const gstNumber = a.kyc_enc
    ? ((JSON.parse(decryptField(a.kyc_enc, keyring, KYC_AAD)) as { gstNumber?: string }).gstNumber ?? null)
    : null;
  const picked = await applicationProductList(db, a.id);
  const wanted = a.service_pincodes ?? [];
  const known = wanted.length
    ? rowsOf<{ pincode: string; locality: string | null; locality_hi: string | null }>(
        await db.execute(
          sql`select pincode, locality, locality_hi from pincodes where pincode in (${sql.join(
            wanted.map((p) => sql`${p}`),
            sql`, `,
          )})`,
        ),
      )
    : [];
  const areaOf = new Map(known.map((k) => [k.pincode, k]));
  return {
    code: a.code,
    kind: a.kind,
    status: a.status,
    version: num(a.version),
    source: a.source,
    name: a.name,
    phone: a.phone,
    email: a.email,
    businessName: a.business,
    shopName: a.shop_name,
    gstStatus: a.gst_status,
    gstNumber,
    duplicateGstin:
      a.gstin_index !== null &&
      gstNumber !== null &&
      (await isDuplicateGstin(db, a.gstin_index, gstNumber, a.id)),
    addressLine: a.address_line,
    landmark: a.landmark,
    pincode: a.pincode,
    location:
      a.lat === null || a.lng === null
        ? null
        : { lat: num(a.lat), lng: num(a.lng), accuracyM: a.location_accuracy_m, source: a.location_source },
    products: picked.length,
    productSlugs: picked.map((p) => p.slug).sort(),
    productList: picked,
    membership: a.kind === 'mechanic' ? await approvalJoinOutcomeOf(db, a.id) : null,
    mechanic: a.specialities
      ? {
          vehicles: a.specialities.filter((c) => (USTAAD_SEGMENT_CODES as readonly string[]).includes(c)),
          work: a.specialities.filter((c) => (USTAAD_WORK_CODES as readonly string[]).includes(c)),
          yearsExperience: a.years_claimed,
          areas: [a.pincode, ...(a.service_radius_km === null ? [] : [`${String(a.service_radius_km)} km`])],
        }
      : null,
    servicePincodes: wanted.map((pincode) => {
      const k = areaOf.get(pincode);
      return { pincode, area: k?.locality ?? null, areaHi: k?.locality_hi ?? null, known: k !== undefined };
    }),
    details: a.details,
    applicantRole: isWorkshopApplicantRole(a.applicant_role) ? a.applicant_role : null,
    vehicleTypes: a.vehicle_types
      ? a.vehicle_types.filter((v): v is WorkshopApplicationVehicle =>
          (WORKSHOP_APPLICATION_VEHICLES as readonly string[]).includes(v),
        )
      : null,
    reasonCode: a.reason_code,
    createdAt: new Date(a.created_at).toISOString(),
  };
}

/** The applications that wait for a decision: the same two states Home and the menu count (`applicationsPending`). */
export const WAITING_APPLICATIONS = ['new', 'in_review'] as const satisfies readonly ApplicationStatus[];
export type ApplicationView = 'waiting' | 'decided';

/**
 * Applications in the staff member's cities, newest first (keyset on created_at, id). `view` splits them (founder 2026-12-25: eleven
 * decided ones hid what waits): `waiting` has the longest wait first, `decided` everything else, newest first.
 */
export async function listApplications(
  db: Tx,
  scope: CityScope,
  opts: {
    status?: ApplicationStatus | null;
    view?: ApplicationView | null;
    cursor?: string | null;
    limit?: number;
  },
) {
  const limit = pageSize(opts.limit, 30, 100);
  const at = opts.cursor ? decodeCursor(opts.cursor, 'timestamp') : null;
  // Left join: a Chhattisgarh PIN that is not in `pincodes` still lists (city falls back like everywhere, founder 2026-12-21).
  const p = alias(pincodes, 'p');
  const cityOf = sql<string>`${APPLICATION_CITY_SQL}`;
  const oldestFirst = opts.view === 'waiting';
  const along = oldestFirst ? asc : desc;
  // The whole timestamp, as Postgres writes it: cut to milliseconds it repeated the last row of a page, oldest first (review).
  const past = at
    ? sql`(${partnerApplications.createdAt}, ${partnerApplications.id}) ${sql.raw(oldestFirst ? '>' : '<')} (${at.k}::timestamptz, ${at.id}::uuid)`
    : undefined;
  const rows = await db
    .select({
      id: partnerApplications.id,
      code: partnerApplications.code,
      kind: partnerApplications.kind,
      status: partnerApplications.status,
      source: partnerApplications.source,
      name: partnerApplications.name,
      shopName: partnerApplications.shopName,
      pincode: partnerApplications.pincode,
      gstStatus: partnerApplications.gstStatus,
      createdAt: partnerApplications.createdAt,
      cityId: cityOf,
      k: sql<string>`${partnerApplications.createdAt}::text`,
    })
    .from(partnerApplications)
    .leftJoin(p, eq(p.pincode, partnerApplications.pincode))
    .where(
      and(
        scope.all
          ? undefined
          : inArray(cityOf, scope.cityIds.length ? scope.cityIds : ['00000000-0000-0000-0000-000000000000']),
        opts.status ? eq(partnerApplications.status, opts.status) : undefined,
        opts.view === 'waiting' ? inArray(partnerApplications.status, [...WAITING_APPLICATIONS]) : undefined,
        opts.view === 'decided'
          ? notInArray(partnerApplications.status, [...WAITING_APPLICATIONS])
          : undefined,
        past,
      ),
    )
    .orderBy(along(partnerApplications.createdAt), along(partnerApplications.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(({ k: _k, ...row }) => row),
    nextCursor: rows.length > limit && last ? encodeCursor({ k: last.k, id: last.id }) : null,
  };
}

/**
 * On sign-in: an applicant whose seller application was approved becomes the owner of its shop (once). Returns
 * how many shops were linked. The phone was proved by OTP at sign-in (Q78), so the match is safe.
 */
export async function linkApplicantOwner(db: Tx, input: { userId: string; phone: string }): Promise<number> {
  return db.transaction(async (tx) => {
    // Claimed once (owner_user_id): a removed owner is never granted again by signing in (security review).
    const claimed = await tx
      .update(partnerApplications)
      .set({ ownerUserId: input.userId })
      .where(
        and(
          eq(partnerApplications.phone, input.phone),
          eq(partnerApplications.status, 'approved'),
          sql`${partnerApplications.convertedShopId} is not null`,
          sql`${partnerApplications.ownerUserId} is null`,
        ),
      )
      .returning({ shopId: partnerApplications.convertedShopId, reviewedBy: partnerApplications.reviewedBy });
    for (const a of claimed) {
      if (!a.shopId) continue;
      await grantRole(tx, {
        userId: input.userId,
        role: 'seller_owner',
        shopId: a.shopId,
        grantedBy: a.reviewedBy,
        reason: 'seller application approved',
      });
      // Membership = who gets live pings for the shop (live.ts); the grant above is what the API authorises.
      await tx
        .insert(shopUsers)
        .values({ shopId: a.shopId, userId: input.userId, role: 'owner' })
        .onConflictDoNothing();
    }
    return claimed.length;
  });
}
