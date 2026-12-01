/**
 * What the Mechanic Network placeholder offers (founder 2026-12-01: "Someone who's signed in but not a mechanic should
 * see [the] preview with the apply option, but if they have applied as a mechanic and are yet to be verified they
 * should see the verification progress button"). Pure, so the choice is unit-tested; the API stays the boundary.
 */
export type EntryApplication =
  'loading' | 'error' | null | { status: 'new' | 'in_review' | 'approved' | 'rejected'; code: string };

export type EntryState = 'guest' | 'checking' | 'apply' | 'review' | 'reapply' | 'approved';

export function ustaadEntryState(input: { signedIn: boolean; application: EntryApplication }): EntryState {
  if (!input.signedIn) return 'guest';
  const a = input.application;
  if (a === 'loading') return 'checking';
  // A failed lookup still offers "Apply": that page shows an existing application instead of a second form.
  if (a === 'error' || a === null) return 'apply';
  if (a.status === 'rejected') return 'reapply';
  if (a.status === 'approved') return 'approved';
  return 'review';
}
