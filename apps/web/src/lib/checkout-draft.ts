/**
 * What a customer typed into the checkout, kept in this tab so a sign-in in the middle (the session ended elsewhere, the
 * API asked again) does not throw it away (spec 03 "Sign in before the form", founder 2026-12-23).
 *
 * Privacy on a shared phone: the entry names its owner (the browser account's id, never the phone number) and is read back
 * only for them. `claimCheckoutDraft` runs at every start of a session (`demo/session.ts`): another person's entry is
 * deleted there. Signing out (here or in another tab) and placing the order delete it, the tab closing too. After half an
 * hour it is never used again and the next look deletes it. Never kept: the way to pay, the consent, the coupon, Coins.
 */
export const CHECKOUT_DRAFT_KEY = 'mechdost-checkout-draft';
/** "Let MechDost choose" keeps its form by the same rules (`choose-draft.ts`, loaded only with its pop-up). */
const CHOOSE_DRAFT_KEY = 'mechdost-choose-draft';
export const CHECKOUT_DRAFT_MS = 30 * 60_000;

/** The form's text fields, by input name. */
const FIELDS = ['name', 'phone', 'house', 'street', 'landmark', 'pincode', 'gstin', 'businessName'] as const;
export type CheckoutDraft = Record<(typeof FIELDS)[number], string>;

export interface DraftEntry {
  /** Null: typed while signed out; the next person to sign in takes it. */
  owner: string | null;
  at: number;
  values: Record<string, unknown>;
}

export const isDraftField = (name: unknown): boolean => (FIELDS as readonly unknown[]).includes(name);

export function readDraftEntry(key: string): DraftEntry | null {
  try {
    const e = JSON.parse(window.sessionStorage.getItem(key) ?? 'null') as Partial<DraftEntry> | null;
    if (typeof e?.at !== 'number' || !e.values || e.owner === undefined) return null;
    if (Date.now() - e.at < CHECKOUT_DRAFT_MS) return e as DraftEntry;
    writeDraftEntry(key, null);
    return null;
  } catch {
    return null;
  }
}

export function writeDraftEntry(key: string, entry: DraftEntry | null): void {
  try {
    if (entry) window.sessionStorage.setItem(key, JSON.stringify(entry));
    else window.sessionStorage.removeItem(key);
  } catch {
    // Storage blocked or full: only the draft is lost.
  }
}

export function saveCheckoutDraft(owner: string | null, form: FormData): void {
  writeDraftEntry(CHECKOUT_DRAFT_KEY, {
    owner,
    at: Date.now(),
    values: Object.fromEntries(FIELDS.map((f) => [f, form.get(f)])),
  });
}

function draftIn(e: DraftEntry | null): CheckoutDraft | null {
  if (!e) return null;
  const text = (f: string) => {
    const v = e.values[f];
    return typeof v === 'string' ? v.slice(0, 200) : '';
  };
  const draft = Object.fromEntries(FIELDS.map((f) => [f, text(f)])) as CheckoutDraft;
  if (!/^[1-9]\d{5}$/.test(draft.pincode)) draft.pincode = '';
  return FIELDS.some((f) => f !== 'pincode' && draft[f].trim() !== '') ? draft : null;
}

export function readCheckoutDraft(owner: string | null): CheckoutDraft | null {
  const e = readDraftEntry(CHECKOUT_DRAFT_KEY);
  return e?.owner === null || e?.owner === owner ? draftIn(e) : null;
}

/** Something typed waits for its owner to sign in again: only that it exists, never what it says. */
export const checkoutDraftWaits = (): boolean => draftIn(readDraftEntry(CHECKOUT_DRAFT_KEY)) !== null;

/** Someone's session starts: an entry typed while signed out becomes theirs, another person's is deleted. */
export function claimCheckoutDraft(owner: string): void {
  for (const key of [CHECKOUT_DRAFT_KEY, CHOOSE_DRAFT_KEY]) {
    const e = readDraftEntry(key);
    if (e && e.owner !== owner) writeDraftEntry(key, e.owner === null ? { ...e, owner } : null);
  }
}

export function clearCheckoutDraft(): void {
  writeDraftEntry(CHECKOUT_DRAFT_KEY, null);
}

// The person signed out in another tab (`signOutEverywhere` says so; pinned by checkout-draft.test.ts): gone here too. An
// emptied session alone is not enough: a background tab that notices an ended session first writes the same.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== 'mechdost-signed-out' || !e.newValue) return;
    clearCheckoutDraft();
    writeDraftEntry(CHOOSE_DRAFT_KEY, null);
  });
