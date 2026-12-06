/**
 * Who may be a Mechanic Network member. Founder 2026-12-06: "We won't give Mechanic Network access to workshop
 * owners" (reverses the 2026-11-30 ruling that let workshop owners and staff in). Only
 *
 * - a person whose "Apply as a mechanic" application staff approved (and who is not suspended)
 *
 * may join or use it. A workshop owner or staff grant never counts; a person who is both a workshop owner and an
 * approved mechanic gets in through the mechanic approval alone (Q-USTAAD-WS-1). A plain customer cannot, even one who
 * says they are a mechanic. This sits after the access gate (`ustaad.access` + preview testers, `access.ts`): in
 * `staff_preview` a preview tester still needs the approval; once `open`, any approved mechanic may join. Staff in a
 * staff session preview without it (they are not members). The API enforces it at join and on every member request;
 * a member who loses it is treated as not a member (their content is kept).
 */

export interface UstaadEligibilityFacts {
  /** Has a mechanic application that staff approved (filed by this account, not suspended). */
  approvedMechanicApplication: boolean;
}

export type UstaadEligibilityVia = 'mechanic_application';

export interface UstaadEligibility {
  eligible: boolean;
  via: UstaadEligibilityVia | null;
}

export function ustaadEligibility(facts: UstaadEligibilityFacts): UstaadEligibility {
  if (facts.approvedMechanicApplication) return { eligible: true, via: 'mechanic_application' };
  return { eligible: false, via: null };
}
