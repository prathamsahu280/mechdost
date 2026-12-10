/**
 * What an approved partner application is told (founder 2026-12-10: "u can build the new meta template yes, we would also
 * send them email notification as well"): the kinds that get the approval message and the dashboard each one opens.
 * One list, used by the WhatsApp message, the bell notice and the email, so the three always point to the same place.
 * Delivery agents are not here: they have their own approval message (`delivery.agent_invite`, spec 24).
 */
export const APPROVAL_KINDS = ['seller', 'garage', 'mechanic'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export function isApprovalKind(kind: string): kind is ApprovalKind {
  return (APPROVAL_KINDS as readonly string[]).includes(kind);
}

/** Where the person goes after approval: the shop portal, the workshop portal, the Mechanic Network home. */
export const APPROVAL_HOME_PATH: Readonly<Record<ApprovalKind, string>> = {
  seller: '/partner/shop',
  garage: '/partner/workshop',
  mechanic: '/ustaad',
};

/** The WhatsApp URL button is `https://mechdost.com/{{1}}`: the suffix is the home path without its leading slash. */
export const approvalButtonSuffix = (kind: ApprovalKind): string => APPROVAL_HOME_PATH[kind].slice(1);

/** The home path for a kind code, or the shop portal for anything unknown (a link must always open somewhere). */
export const approvalHomeOf = (kind: string): string =>
  isApprovalKind(kind) ? APPROVAL_HOME_PATH[kind] : APPROVAL_HOME_PATH.seller;
