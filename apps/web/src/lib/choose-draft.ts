import { isVehicleType, type VehicleType } from '@mechdost/shared/vehicles';
import type { VehiclePick } from '@mechdost/shared/vehicle-catalogue';
import { readDraftEntry, writeDraftEntry } from './checkout-draft';

/**
 * What a customer typed into "Let MechDost choose", kept in this tab, so another page or the sign-in in the middle does not
 * throw it away (spec 06, founder 2026-12-25). Whose it is and how long it lives are the checkout draft's rules, and its
 * code: read back only for its owner, given or deleted at every start of a session, deleted by a sign-out here or in another
 * tab, never used after half an hour. Closing the pop-up alone needs none of this: the form stays as it was.
 */
export const CHOOSE_DRAFT_KEY = 'mechdost-choose-draft';

const SLOTS = ['morning', 'afternoon', 'evening'] as const;
export interface ChooseDraft {
  pincode: string;
  vehicleType: VehicleType | null;
  pick: VehiclePick | null;
  concern: string;
  /** `YYYY-MM-DD`, or empty. */
  date: string;
  slot: (typeof SLOTS)[number];
  pickup: boolean;
}

export function clearChooseDraft(): void {
  writeDraftEntry(CHOOSE_DRAFT_KEY, null);
}

export function saveChooseDraft(owner: string | null, draft: ChooseDraft): void {
  // Nobody signed in never writes over what an account left for its next sign-in (a session that ended meanwhile).
  if (owner === null && readDraftEntry(CHOOSE_DRAFT_KEY)?.owner) return;
  writeDraftEntry(CHOOSE_DRAFT_KEY, { owner, at: Date.now(), values: { ...draft } });
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export function readChooseDraft(owner: string | null): ChooseDraft | null {
  const e = readDraftEntry(CHOOSE_DRAFT_KEY);
  if (!e) return null;
  if (e.owner !== null && e.owner !== owner) {
    if (owner !== null) clearChooseDraft();
    return null;
  }
  const v = e.values;
  const type = text(v.vehicleType, 2);
  const pick = v.pick as VehiclePick | null | undefined;
  const draft: ChooseDraft = {
    pincode: /^[1-9]\d{5}$/.test(text(v.pincode, 6)) ? text(v.pincode, 6) : '',
    vehicleType: isVehicleType(type) ? type : null,
    pick: pick && typeof pick.make === 'string' && typeof pick.model === 'string' ? pick : null,
    concern: text(v.concern, 500),
    date: /^\d{4}-\d{2}-\d{2}$/.test(text(v.date, 10)) ? text(v.date, 10) : '',
    slot: SLOTS.find((s) => s === v.slot) ?? 'morning',
    pickup: v.pickup === true,
  };
  // Typed signed out: from now on it belongs to the person who reads it first.
  if (e.owner === null && owner !== null) saveChooseDraft(owner, draft);
  return draft;
}
