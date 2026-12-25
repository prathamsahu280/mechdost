/**
 * Seller onboarding code lists (design 2026-11-13). No Zod here: browser code imports these directly; the schemas
 * that use them are in `partners.ts`, which re-exports everything below.
 */
export const GST_STATUSES = ['registered', 'enrolled'] as const;

/** How the shop's map pin was set: the device's location, an address search, or by moving the pin. */
export const LOCATION_SOURCES = ['gps', 'search', 'pin'] as const;
/** How a workshop's owner gave its place: as above, or as a location sent in the WhatsApp chat (founder 2026-12-25). */
export const WORKSHOP_PLACE_SOURCES = [...LOCATION_SOURCES, 'whatsapp'] as const;
export type WorkshopPlaceSource = (typeof WORKSHOP_PLACE_SOURCES)[number];

/**
 * The vehicles a workshop applicant says they service (the application's `vehicle_types`): the workshop vehicle types
 * plus `EV` (an electric-vehicle service; the workshop row keeps it as `ev_basic`, not as a type, decision 2026-11-11).
 */
export const WORKSHOP_APPLICATION_VEHICLES = ['2W', '3W', '4W', 'EV'] as const;
export type WorkshopApplicationVehicle = (typeof WORKSHOP_APPLICATION_VEHICLES)[number];

export const APPLICATION_REJECT_REASONS = [
  'not_serviceable',
  'documents_invalid',
  'duplicate',
  'not_a_business',
  'other',
] as const;
export type ApplicationRejectReason = (typeof APPLICATION_REJECT_REASONS)[number];
export const PRICE_REJECT_REASONS = ['above_market', 'mrp_mismatch', 'wrong_product', 'other'] as const;
export type PriceRejectReason = (typeof PRICE_REJECT_REASONS)[number];

/**
 * Why staff paused, suspended or reactivated a partner (hard rule 16: a code, with the partner-visible note as the
 * free-text extra). Shown to the partner in their language. `pause_ended` is written by the worker only (a pause
 * whose end date passed), never offered in the console.
 */
export const PARTNER_STANDING_REASONS = [
  'partner_request',
  'documents_pending',
  'missed_offers',
  'late_deliveries',
  'quality_complaints',
  'pricing_issue',
  'policy_violation',
  'fraud_suspected',
  /** A fake or counterfeit product was confirmed: the "genuine parts only" clause of the seller agreement (2026-11-15). */
  'counterfeit_confirmed',
  'issue_resolved',
  'other',
  'pause_ended',
] as const;
export type PartnerStandingReason = (typeof PARTNER_STANDING_REASONS)[number];
/** The codes staff can choose (everything but the worker's own). */
export const STAFF_STANDING_REASONS = PARTNER_STANDING_REASONS.filter(
  (r): r is Exclude<PartnerStandingReason, 'pause_ended'> => r !== 'pause_ended',
);

/**
 * Mechanic standing (audit batch B 2026-12-02): the same pause / suspend / resume machine as shops and workshops,
 * on the approved mechanic application. Staff choose a reason code; the note is what the mechanic reads.
 */
export const MECHANIC_STANDINGS = ['approved', 'paused', 'suspended'] as const;
export type MechanicStanding = (typeof MECHANIC_STANDINGS)[number];
export const MECHANIC_STANDING_NEXT: Record<MechanicStanding, readonly MechanicStanding[]> = {
  approved: ['paused', 'suspended'],
  paused: ['approved', 'suspended'],
  suspended: ['approved'],
};

/** Service radii a mechanic can pick (km around the base PIN): the same steps as the roadside radius. */
/**
 * Workshop application (founder 2026-12-06): "Are you the workshop's owner or manager?", stored as a code on
 * `partner_applications.applicant_role` (hard rule 16), shown to staff reviewing the application.
 */
export const WORKSHOP_APPLICANT_ROLES = ['owner', 'manager'] as const;
export type WorkshopApplicantRole = (typeof WORKSHOP_APPLICANT_ROLES)[number];
export const isWorkshopApplicantRole = (v: unknown): v is WorkshopApplicantRole =>
  typeof v === 'string' && (WORKSHOP_APPLICANT_ROLES as readonly string[]).includes(v);

export const MECHANIC_SERVICE_RADII_KM = [2, 5, 10, 20] as const;
export type MechanicServiceRadiusKm = (typeof MECHANIC_SERVICE_RADII_KM)[number];
