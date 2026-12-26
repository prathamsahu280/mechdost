/**
 * Response shapes of the seller onboarding routes (`apps/api/src/routes/partner-onboarding.ts`, `shop-inventory.ts`)
 * for the web screens in real sign-in builds (Stream D, 2026-11-14) to validate what they receive (hard rule 4).
 * The API declares several of these as loose records; the shapes here follow the repositories that fill them
 * (`packages/db/src/repo/partner-applications.ts`, `partner-invites.ts`, `price-requests.ts`, `agreements.ts`).
 * Loaded only by dynamically imported API screens, never by demo pages (JS budget, spec 16).
 */
import { z } from 'zod';
import { APPROVAL_JOIN_BLOCKS } from './ustaad/approval-join';
import { WORKSHOP_APPLICANT_ROLES, WORKSHOP_APPLICATION_VEHICLES } from './partner-codes';
import { APPLICATION_STATES, INVITE_STATES, PRICE_REQUEST_STATES } from './state';

const Iso = z.string();
const Paise = z.number().int();

/** `POST /v1/partner-applications`, `POST /v1/partner-invites/{token}/application`. */
export const ApplicationReceived = z.object({ code: z.string(), status: z.string() });

/** `GET /v1/partner-invites/{token}` (the phone is masked to its last 4 digits). */
export const OpenInvite = z.object({
  name: z.string(),
  email: z.string(),
  phoneLast4: z.string(),
  expiresAt: Iso,
});
export type OpenInviteDto = z.infer<typeof OpenInvite>;

const ApplicationRow = z.object({
  code: z.string(),
  kind: z.string(),
  status: z.enum(APPLICATION_STATES),
  source: z.string(),
  name: z.string(),
  shopName: z.string().nullable(),
  pincode: z.string(),
  gstStatus: z.string().nullable(),
  createdAt: Iso,
});
export type ApplicationRowDto = z.infer<typeof ApplicationRow>;

/** `GET /v1/admin/partner-applications`. */
export const ApplicationPage = z.object({
  items: z.array(ApplicationRow),
  nextCursor: z.string().nullable(),
});

/** `GET /v1/admin/partner-applications/{code}`. */
export const ApplicationDetail = z.object({
  code: z.string(),
  /** What the person applied as; an API before 2026-12-25 does not say it. */
  kind: z.string().optional(),
  status: z.enum(APPLICATION_STATES),
  version: z.number().int(),
  source: z.string(),
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  businessName: z.string().nullable(),
  shopName: z.string().nullable(),
  gstStatus: z.string().nullable(),
  gstNumber: z.string().nullable(),
  duplicateGstin: z.boolean(),
  addressLine: z.string().nullable(),
  landmark: z.string().nullable(),
  pincode: z.string(),
  location: z
    .object({
      lat: z.number(),
      lng: z.number(),
      accuracyM: z.number().nullable(),
      source: z.string().nullable(),
    })
    .nullable(),
  products: z.number().int(),
  productSlugs: z.array(z.string()),
  /** The picked products with brand, category, cheapest active pack and MRP (staff detail). */
  productList: z
    .array(
      z.object({
        slug: z.string(),
        name: z.string(),
        nameHi: z.string().nullable(),
        brand: z.string(),
        categorySlug: z.string(),
        category: z.string(),
        categoryHi: z.string().nullable(),
        pack: z.string().nullable(),
        mrpPaise: z.number().int().nullable(),
        packCount: z.number().int(),
      }),
    )
    .default([]),
  /** An approved mechanic: did the approval make the person a member (2026-12-26); absent from an older API. */
  membership: z
    .union([
      z.object({ created: z.literal(true) }),
      z.object({ created: z.literal(false), reason: z.enum(APPROVAL_JOIN_BLOCKS) }),
    ])
    .nullable()
    .default(null),
  /** Mechanic applications: the typed answers (null on other kinds and on older free-text applications). */
  mechanic: z
    .object({
      vehicles: z.array(z.string()),
      work: z.array(z.string()),
      yearsExperience: z.number().int().nullable(),
      /** The base PIN, then the travel radius as "5 km". */
      areas: z.array(z.string()),
    })
    .nullable()
    .default(null),
  /** The "areas you serve" the applicant listed besides its base PIN (founder 2026-12-21), each with the area name when it is on our PIN list (`known`). */
  servicePincodes: z
    .array(
      z.object({
        pincode: z.string(),
        area: z.string().nullable(),
        areaHi: z.string().nullable(),
        known: z.boolean(),
      }),
    )
    .default([]),
  /** The free-text note (a mechanic's optional note, or the old free-text answer). */
  details: z.string().nullable().default(null),
  /** Workshop applications (founder 2026-12-06): "owner or manager?" as a code; null on older rows and other kinds. */
  applicantRole: z.enum(WORKSHOP_APPLICANT_ROLES).nullable().default(null),
  /** Workshop applications (founder 2026-12-17): the vehicles it services (`2W`, `3W`, `4W`, `EV`); null on older rows. */
  vehicleTypes: z.array(z.enum(WORKSHOP_APPLICATION_VEHICLES)).nullable().default(null),
  reasonCode: z.string().nullable(),
  createdAt: Iso,
});
export type ApplicationDetailDto = z.infer<typeof ApplicationDetail>;

export const ApplicationApproved = z.object({ shopId: z.string() });
/** `POST /v1/admin/partner-applications/{code}/approve-workshop`. */
export const WorkshopApproved = z.object({ workshopId: z.string(), slug: z.string() });
export const StatusAnswer = z.object({ status: z.string() });

/** `POST /v1/admin/partner-invites` (the link is shown once). */
export const InviteCreated = z.object({
  id: z.string(),
  token: z.string(),
  link: z.string(),
  expiresAt: Iso,
});

const InviteRow = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  status: z.enum(INVITE_STATES),
  expiresAt: Iso,
  usedAt: Iso.nullable(),
  createdAt: Iso,
});
export type InviteRowDto = z.infer<typeof InviteRow>;

/** `GET /v1/admin/partner-invites`. */
export const InvitePage = z.object({ items: z.array(InviteRow), nextCursor: z.string().nullable() });

const PriceRequestRow = z.object({
  id: z.string(),
  version: z.number().int(),
  status: z.enum(PRICE_REQUEST_STATES),
  shopId: z.string(),
  shopName: z.string(),
  sku: z.string(),
  product: z.string(),
  mrpPaise: Paise.nullable(),
  mrpExempt: z.boolean().optional(),
  requestedPaise: Paise,
  previousPaise: Paise.nullable(),
  onHand: z.number().int(),
  reasonCode: z.string().nullable(),
  createdAt: Iso,
  decidedAt: Iso.nullable(),
});
export type PriceRequestRowDto = z.infer<typeof PriceRequestRow>;

/** `GET /v1/admin/price-requests`, `GET /v1/shop-onboarding/{shopId}/price-requests`. */
export const PriceRequestPage = z.object({
  items: z.array(PriceRequestRow),
  nextCursor: z.string().nullable(),
});
export const PriceRequested = z.object({ id: z.string() });

const Agreement = z.object({
  version: z.number().int(),
  textEn: z.string(),
  textHi: z.string(),
  publishedAt: Iso,
});

/** `GET /v1/admin/agreements/current`. */
export const CurrentAgreement = z.object({ agreement: Agreement.nullable() });
export const AgreementPublished = z.object({ version: z.number().int() });

/** `GET /v1/shop-onboarding/{shopId}/agreement`. */
export const ShopAgreement = z.object({
  current: Agreement.nullable(),
  acceptedVersions: z.array(z.number().int()),
});
export type ShopAgreementDto = z.infer<typeof ShopAgreement>;
export const AgreementAccepted = z.object({ live: z.boolean() });

const ShopOffer = z.object({
  sku: z.string(),
  product: z.string(),
  productSlug: z.string(),
  mrpPaise: Paise.nullable(),
  mrpExempt: z.boolean().optional(),
  sellingPaise: Paise,
  onHand: z.number().int(),
  reserved: z.number().int(),
  free: z.number().int(),
  leadDays: z.number().int().nullable(),
  active: z.boolean(),
  version: z.number().int(),
});
export type ShopOfferDto = z.infer<typeof ShopOffer>;

/** `GET /v1/shops/{shopId}/inventory`. */
/** `trackStock` false: stock tracking is switched off, so no stock field is shown (absent counts as on). */
export const ShopOffers = z.object({ offers: z.array(ShopOffer), trackStock: z.boolean().optional() });

/** The roles part of `GET /v1/me`: which shop a partner account manages. */
export const MeRoles = z.object({
  roles: z.array(
    z.object({ role: z.string(), shopId: z.string().nullable(), workshopId: z.string().nullable() }),
  ),
});

/** The API's error body: `{ error: { code, message, details? } }` (`apps/api/src/errors.ts`). */
export const ApiErrorBody = z.object({
  error: z.object({
    code: z.string(),
    details: z.unknown().optional(),
  }),
});

/** `details` of `APPLICATION_INVALID`: the top-level fields that failed. */
export const FieldsDetails = z.object({ fields: z.array(z.string()) });
