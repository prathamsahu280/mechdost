/**
 * What stands between an approved workshop and the customers (founder 2026-12-25: two approved workshops stood invisible for
 * three days with a placeholder address, and nobody was told). One reading for the staff screens, the owner's portal and
 * the notices, so they never disagree. The facts come from `workshopListingFacts` in `packages/db`.
 */
export interface WorkshopListingFacts {
  /** The address is still a "PIN 492001", as an approval without an address writes it, whatever the PIN code is now. */
  addressMissing: boolean;
  /** The map pin stands on the centre of a PIN code and nobody placed it there: no owner, no application, no staff. */
  pinAtPinCentre: boolean;
  /** The owner has sent a place that staff have not decided yet. */
  pinWaiting: boolean;
  /** The owner has saved the opening hours at least once; before that they are our default. */
  hoursConfirmed: boolean;
}

export interface WorkshopListing extends WorkshopListingFacts {
  locationVerified: boolean;
  published: boolean;
  status: 'approved' | 'paused' | 'suspended';
}

export const placeholderAddress = (pincode: string): string => `PIN ${pincode}`;
/** Matches every placeholder, also after the PIN code was corrected (a regular expression Postgres and JavaScript both read). */
export const PLACEHOLDER_ADDRESS = '^PIN [1-9][0-9]{5}$';

/**
 * Whose turn it is: `owner` (the address or the place is missing), `decide` (staff look at the place the owner sent), `check`
 * (staff say the pin is right), `publish` (staff show it to customers), `live`, or `stopped` (paused or suspended).
 */
export type ListingStage = 'owner' | 'decide' | 'check' | 'publish' | 'live' | 'stopped';

export function listingStage(w: WorkshopListing): ListingStage {
  if (w.status !== 'approved') return 'stopped';
  if (w.published && w.locationVerified) return 'live';
  if (w.pinWaiting) return 'decide';
  if (w.addressMissing || (w.pinAtPinCentre && !w.locationVerified)) return 'owner';
  return w.locationVerified ? 'publish' : 'check';
}

/** The owner's next step, or null when nothing is left for them to do. Hours never hold a workshop back. */
export function ownerNextStep(w: WorkshopListing): 'address' | 'pin' | 'hours' | null {
  const stage = listingStage(w);
  if (stage === 'live' || stage === 'stopped') return null;
  if (w.addressMissing) return 'address';
  if (w.pinAtPinCentre && !w.pinWaiting && !w.locationVerified) return 'pin';
  return w.hoursConfirmed ? null : 'hours';
}

/** The owner has to be told: customers cannot see the workshop, and only its owner can change that. */
export const listingNeedsOwner = (w: WorkshopListing): boolean => listingStage(w) === 'owner';
