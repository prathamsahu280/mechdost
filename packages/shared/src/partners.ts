/**
 * Seller onboarding (design `docs/superpowers/specs/2026-11-13-seller-onboarding-design.md`): the application the
 * public form and the invite link send, the invite the admin creates, and the codes used for decisions.
 * One definition for the API (OpenAPI names are added there) and the web forms.
 */
import { z } from 'zod';
import { isGstEnrolmentNumber, isGstin } from './gst';

// The code lists live in a Zod-free module so browser code (the demo store on every page) can use them without
// pulling Zod into the page bundle (JS budget, spec 16; CI 2026-11-13).
export * from './partner-codes';
import {
  GST_STATUSES,
  LOCATION_SOURCES,
  MECHANIC_SERVICE_RADII_KM,
  WORKSHOP_APPLICANT_ROLES,
  WORKSHOP_APPLICATION_VEHICLES,
} from './partner-codes';
import {
  USTAAD_MAX_SPECIALITIES,
  USTAAD_SEGMENT_CODES,
  USTAAD_SPECIALITY_CODES,
  USTAAD_TRACKS,
  USTAAD_WORK_PLACES,
  USTAAD_WORK_CODES,
} from './ustaad/codes';

/** At most this many products on one application (a large shop can add more after approval). */
export const APPLICATION_PRODUCTS_MAX = 500;

/** An Indian mobile number (10 digits starting 6–9, with or without +91), stored as E.164. */
export const IndianMobile = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+91)?[6-9][0-9]{9}$/))
  .transform((v) => (v.startsWith('+91') ? v : `+91${v}`));

const Text = (min: number, max: number) => z.string().trim().min(min).max(max);
const Email = z.string().trim().toLowerCase().pipe(z.email().max(120));

export const LocationSchema = z
  .object({
    lat: z.number().min(6).max(38),
    lng: z.number().min(68).max(98),
    accuracyM: z.number().int().min(0).max(100_000),
    source: z.enum(LOCATION_SOURCES),
  })
  .strict();
export type Location = z.infer<typeof LocationSchema>;

/** Most "areas you serve" PINs on one application (founder 2026-12-21). */
export const SERVICE_PINCODES_MAX = 30;

/**
 * The PIN codes a shop, workshop or mechanic says it serves, besides its own base PIN: six digits each, at most 30,
 * duplicates dropped (order kept). Whether a PIN is in Chhattisgarh is checked by the API.
 */
export const ServicePincodesSchema = z
  .array(z.string().regex(/^[1-9][0-9]{5}$/))
  .max(SERVICE_PINCODES_MAX)
  .transform((list) => [...new Set(list)]);

export const SellerApplicationSchema = z
  .object({
    name: Text(2, 80),
    phone: IndianMobile,
    email: Email,
    businessName: Text(2, 120),
    shopName: Text(2, 80),
    shopNameHi: Text(2, 80).optional(),
    gstStatus: z.enum(GST_STATUSES),
    gstNumber: z.string().trim().toUpperCase(),
    addressLine: Text(5, 200),
    landmark: Text(2, 120).optional(),
    pincode: z.string().regex(/^[1-9][0-9]{5}$/),
    servicePincodes: ServicePincodesSchema.optional(),
    location: LocationSchema,
    productSlugs: z
      .array(z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/))
      .min(1)
      .max(APPLICATION_PRODUCTS_MAX)
      .refine((list) => new Set(list).size === list.length, 'duplicate products'),
    consent: z.literal(true),
  })
  .strict()
  .superRefine((app, ctx) => {
    const ok = app.gstStatus === 'registered' ? isGstin(app.gstNumber) : isGstEnrolmentNumber(app.gstNumber);
    if (!ok) ctx.addIssue({ code: 'custom', path: ['gstNumber'], message: 'GST_NUMBER' });
  });
export type SellerApplication = z.infer<typeof SellerApplicationSchema>;

export const InviteSchema = z
  .object({
    name: Text(2, 80),
    email: Email,
    phone: IndianMobile,
  })
  .strict();
export type Invite = z.infer<typeof InviteSchema>;

/**
 * Regression fix 2026-12-01 (founder: "the experience and skill set should be selectable for the application"):
 * vehicle types and kinds of work are the Mechanic Network's own codes (at least one of each), experience is a number
 * of years, the working area is the base PIN plus a service radius; the only free text is an optional short note.
 */
export const MechanicApplicationSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    pincode: z.string().regex(/^[1-9]\d{5}$/),
    specialities: z.array(z.enum(USTAAD_SPECIALITY_CODES)).max(USTAAD_MAX_SPECIALITIES),
    yearsClaimed: z.number().int().min(0).max(60),
    serviceRadiusKm: z.literal([...MECHANIC_SERVICE_RADII_KM]),
    servicePincodes: ServicePincodesSchema.optional(),
    note: z.string().trim().max(300).optional(),
    /**
     * What membership needs and nothing else tells us (founder 2026-12-26: approval makes the person a member).
     * Optional on the wire because the API is released before the website; the form asks all three.
     */
    track: z.enum(USTAAD_TRACKS).optional(),
    workPlace: z.enum(USTAAD_WORK_PLACES).optional(),
    /** "Save my profile for the mechanic network": the person's own tick, never set for them. */
    profileConsent: z.literal(true).optional(),
  })
  .strict()
  .superRefine((app, ctx) => {
    const set = new Set<string>(app.specialities);
    if (set.size !== app.specialities.length)
      ctx.addIssue({ code: 'custom', path: ['specialities'], message: 'DUPLICATE' });
    if (!USTAAD_SEGMENT_CODES.some((c) => set.has(c)))
      ctx.addIssue({ code: 'custom', path: ['specialities'], message: 'VEHICLE_REQUIRED' });
    if (!USTAAD_WORK_CODES.some((c) => set.has(c)))
      ctx.addIssue({ code: 'custom', path: ['specialities'], message: 'WORK_REQUIRED' });
  });
export type MechanicApplication = z.infer<typeof MechanicApplicationSchema>;

/** The caller's latest mechanic application (the apply page shows it instead of a second form). */
export const MyMechanicApplicationSchema = z.object({
  application: z
    .object({
      code: z.string(),
      status: z.enum(['new', 'in_review', 'approved', 'rejected']),
      createdAt: z.string(),
      /** Structured answers (null on applications sent before 2026-12-01, which only had free text). */
      pincode: z.string().nullable().default(null),
      specialities: z.array(z.enum(USTAAD_SPECIALITY_CODES)).nullable().default(null),
      yearsClaimed: z.number().int().nullable().default(null),
      serviceRadiusKm: z.number().int().nullable().default(null),
      /** For an approved applicant who is not a member yet: the one-screen join filled in, or null when data is missing. */
      join: z
        .object({
          displayName: z.string(),
          pincode: z.string(),
          areaLabel: z.string(),
          specialities: z.array(z.enum(USTAAD_SPECIALITY_CODES)),
          yearsClaimed: z.number().int(),
          // Null when the application never asked (before 2026-12-26): the screen asks, never guesses.
          track: z.enum(USTAAD_TRACKS).nullable(),
          workPlace: z.enum(USTAAD_WORK_PLACES).nullable(),
        })
        .nullable()
        .default(null),
    })
    .nullable(),
});
export type MyMechanicApplication = z.infer<typeof MyMechanicApplicationSchema>;

/** The answer to a mechanic application: its reference and status. */
export const MechanicApplicationReceivedSchema = z.object({ code: z.string(), status: z.string() });
export type MechanicApplicationReceived = z.infer<typeof MechanicApplicationReceivedSchema>;

/** "Are you the workshop's owner or manager?" (founder 2026-12-06): required on a workshop application. */
export const WorkshopApplicantRoleSchema = z.enum(WORKSHOP_APPLICANT_ROLES);

/**
 * "Apply as a workshop", signed in (founder 2026-12-17: the form is right on the page, not a WhatsApp hand-off; Q111).
 * The phone is the account's verified one and is never typed. `labourPromise` is the tick for the admin's labour promise
 * (the API requires it while the promise is on). The only free text is `details` (what the workshop does).
 */
export const WorkshopApplicationSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    business: z.string().trim().min(2).max(160),
    pincode: z.string().regex(/^[1-9][0-9]{5}$/),
    // Where the workshop is (founder 2026-12-25: "is their real location not there?"): the seller form's rules. The form asks for
    // both (`lib/workshop-apply.ts` in the web). The API takes an application without them: a page loaded before this release still
    // sends the old one, and the approval then starts at the PIN code's centre, as for every application before.
    addressLine: Text(5, 200).optional(),
    landmark: Text(2, 120).optional(),
    location: LocationSchema.optional(),
    servicePincodes: ServicePincodesSchema.optional(),
    applicantRole: WorkshopApplicantRoleSchema,
    vehicles: z.array(z.enum(WORKSHOP_APPLICATION_VEHICLES)).min(1).max(WORKSHOP_APPLICATION_VEHICLES.length),
    details: z.string().trim().min(20).max(2500),
    labourPromise: z.boolean().optional(),
    consent: z.literal(true),
  })
  .strict()
  .refine((a) => new Set(a.vehicles).size === a.vehicles.length, {
    path: ['vehicles'],
    error: 'DUPLICATE',
  });
export type WorkshopApplication = z.infer<typeof WorkshopApplicationSchema>;

/** The answer to a workshop application: its reference and status. */
export const WorkshopApplicationReceivedSchema = z.object({ code: z.string(), status: z.string() });
export type WorkshopApplicationReceived = z.infer<typeof WorkshopApplicationReceivedSchema>;

/** The caller's latest workshop application (the apply page shows its status instead of a second form). */
export const MyWorkshopApplicationSchema = z.object({
  application: z
    .object({
      code: z.string(),
      status: z.enum(['new', 'in_review', 'approved', 'rejected']),
      createdAt: z.string(),
    })
    .nullable(),
  /** The admin's labour promise in days while it is on, else null: the form shows the acceptance tick only then. */
  labourPromiseDays: z.number().int().nullable(),
});
export type MyWorkshopApplication = z.infer<typeof MyWorkshopApplicationSchema>;
