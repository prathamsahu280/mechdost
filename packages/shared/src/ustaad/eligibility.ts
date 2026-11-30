/**
 * Who may be a Mechanic Network member (founder 2026-11-30): the network is linked to roles. Only
 *
 * - a workshop owner or a workshop staff member (a `workshop_owner` / `workshop_staff` grant on a workshop that is not
 *   suspended), each with their own login, or
 * - a person whose "Apply as a mechanic" application staff approved,
 *
 * may join or use it. A plain customer cannot, even one who says they are a mechanic. This sits after the access gate
 * (`ustaad.access` + preview testers, `access.ts`): in `staff_preview` a preview tester still needs one of these links;
 * once `open`, any linked account may join. Staff in a staff session preview without a link (they are not members).
 * The API enforces it at join and on every member request; a member who loses the link is treated as not a member
 * (their content is kept).
 */

export interface UstaadEligibilityFacts {
  /** Holds a workshop owner or staff grant on a workshop that is not suspended. */
  workshopRole: boolean;
  /** Has a mechanic application that staff approved. */
  approvedMechanicApplication: boolean;
}

export type UstaadEligibilityVia = 'workshop' | 'mechanic_application';

export interface UstaadEligibility {
  eligible: boolean;
  via: UstaadEligibilityVia | null;
}

export function ustaadEligibility(facts: UstaadEligibilityFacts): UstaadEligibility {
  if (facts.workshopRole) return { eligible: true, via: 'workshop' };
  if (facts.approvedMechanicApplication) return { eligible: true, via: 'mechanic_application' };
  return { eligible: false, via: null };
}
