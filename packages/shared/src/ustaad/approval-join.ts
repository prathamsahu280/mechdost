/**
 * Approval makes an approved mechanic a member (founder 2026-12-26; spec 23 § 4a-quater). The application form takes the
 * one required profile consent; approving then creates the membership in the same transaction. When that cannot be done
 * the approval still stands and one of these codes says why (kept in the audit log, shown to staff).
 */
export const APPROVAL_JOIN_BLOCKS = [
  'no_account',
  'account_inactive',
  'phone_not_verified',
  'no_consent',
  'details_missing',
  'already_member',
  'left_network',
  'banned',
  'region_closed',
  'join_closed',
  'name_reserved',
  'unexpected',
] as const;
export type ApprovalJoinBlock = (typeof APPROVAL_JOIN_BLOCKS)[number];

export type ApprovalJoinOutcome = { created: true } | { created: false; reason: ApprovalJoinBlock };

/** Where a profile consent given inside the application form is recorded (`consents.source`). */
export const APPLICATION_CONSENT_SOURCE = 'mechanic_application';

/** Where a join came from (`ustaad_joined.source`, spec 12). `approval` is server-only. */
export const USTAAD_JOIN_SOURCES = ['approval', 'sheet_action', 'sheet_time', 'page'] as const;
export type UstaadJoinSource = (typeof USTAAD_JOIN_SOURCES)[number];
