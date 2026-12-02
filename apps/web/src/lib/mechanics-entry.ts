/**
 * The one primary action of `/mechanics`, the public way into the Mechanic Network (founder 2026-11-30: "there should
 * be option so the mechanics can atleast find the mechanic network easily"). Pure so it is unit-tested; the page
 * passes what it knows. The network itself stays gated by the API (`ustaad.access`, membership, eligibility): this
 * only chooses where to send the person, it never grants access.
 *
 * - Not signed in → apply (with a sign-in link beside it).
 * - Signed in and the network answers for them (a member or a preview tester) → open.
 * - A workshop owner or staff member while the network is open to everyone → open (the network's own join
 *   screen takes it from there).
 * - A workshop account while the network is still in preview → workshop-soon (no "apply as a mechanic" for a
 *   workshop owner, no promise of entry the API would refuse).
 * - Anyone else (a customer who is not a member) → apply.
 * - Still finding out → checking (no flash of the wrong button).
 */
export type MechanicsCta = 'apply' | 'open' | 'workshop-soon' | 'checking' | 'staff-expired';

export type UstaadAccessMode = 'off' | 'staff_preview' | 'open';

export function mechanicsCta(input: {
  hydrated: boolean;
  signedIn: boolean;
  role: string | null;
  /** `GET /v1/ustaad/me`: true = answered, false = refused, null = not asked yet or still waiting. */
  member: boolean | null;
  access: UstaadAccessMode;
  /** Staff whose staff session ended: sign in again, never "apply" (founder 2026-12-02). */
  staffExpired?: boolean;
}): MechanicsCta {
  if (!input.hydrated) return 'checking';
  if (!input.signedIn) return 'apply';
  if (input.staffExpired) return 'staff-expired';
  // Active staff are never asked to apply: they open the network (the API gate decides what they see).
  if (input.role === 'admin') return 'open';
  if (input.member === true) return 'open';
  if (input.role === 'workshop' && input.access === 'open') return 'open';
  if (input.member === null) return 'checking';
  if (input.role === 'workshop') return 'workshop-soon';
  return 'apply';
}
