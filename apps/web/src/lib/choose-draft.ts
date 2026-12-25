import { isVehicleType, type VehicleType } from '@mechdost/shared/vehicles';
import type { VehiclePick } from '@mechdost/shared/vehicle-catalogue';

/**
 * What a customer typed into "Let MechDost choose", kept in this tab, so another page or the sign-in in the middle does not
 * throw it away (spec 06, founder 2026-12-25). The rules of the checkout's draft (`checkout-draft.ts`): the entry names its
 * owner (the browser account's id) and is read back only for them, signing out and a change of account delete it, and after
 * half an hour it is never used. Closing the pop-up alone needs none of this: the form stays as it was.
 */
export const CHOOSE_DRAFT_KEY = 'mechdost-choose-draft';
const KEPT_MS = 30 * 60_000;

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

interface Entry {
  /** Null: typed while signed out; the next person to sign in takes it. */
  owner: string | null;
  at: number;
  draft: Partial<Record<keyof ChooseDraft, unknown>>;
}

export function clearChooseDraft(): void {
  try {
    window.sessionStorage.removeItem(CHOOSE_DRAFT_KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

export function saveChooseDraft(owner: string | null, draft: ChooseDraft): void {
  try {
    const entry: Entry = { owner, at: Date.now(), draft };
    window.sessionStorage.setItem(CHOOSE_DRAFT_KEY, JSON.stringify(entry));
  } catch {
    // Storage blocked or full: only the draft is lost.
  }
}

function read(): Entry | null {
  try {
    const e = JSON.parse(window.sessionStorage.getItem(CHOOSE_DRAFT_KEY) ?? 'null') as Partial<Entry> | null;
    return typeof e?.at === 'number' && e.draft && e.owner !== undefined ? (e as Entry) : null;
  } catch {
    return null;
  }
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export function readChooseDraft(owner: string | null): ChooseDraft | null {
  const e = read();
  if (!e) return null;
  const old = Date.now() - e.at >= KEPT_MS;
  if (old || (owner !== null && e.owner !== null && e.owner !== owner)) {
    clearChooseDraft();
    return null;
  }
  if (e.owner !== null && owner === null) return null;
  const d = e.draft;
  const type = text(d.vehicleType, 2);
  const pick = d.pick as VehiclePick | null | undefined;
  const draft: ChooseDraft = {
    pincode: /^[1-9]\d{5}$/.test(text(d.pincode, 6)) ? text(d.pincode, 6) : '',
    vehicleType: isVehicleType(type) ? type : null,
    pick: pick && typeof pick.make === 'string' && typeof pick.model === 'string' ? pick : null,
    concern: text(d.concern, 500),
    date: /^\d{4}-\d{2}-\d{2}$/.test(text(d.date, 10)) ? text(d.date, 10) : '',
    slot: SLOTS.find((s) => s === d.slot) ?? 'morning',
    pickup: d.pickup === true,
  };
  // Typed signed out: from now on it belongs to the person who reads it first.
  if (e.owner === null && owner !== null) saveChooseDraft(owner, draft);
  return draft;
}
