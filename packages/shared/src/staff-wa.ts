/**
 * Staff WhatsApp alerts with a one-tap action (founder 2026-12-10: "let the admin just do the approvals from WhatsApp
 * itself"; docs/decisions.md 2026-12-10, spec 13 section "Actions from WhatsApp"). Shared names only: the token is signed
 * and checked on the server (`apps/api/src/notify/staff-wa-token.ts`), the one-time claim and the permission re-check
 * live in `packages/db/src/repo/staff-wa-actions.ts`.
 */

import { z } from 'zod';

/** A staff member's own WhatsApp alert switch (`GET/PUT /admin/me/whatsapp-alerts`). */
export const StaffWaAlertsSettingDto = z.object({ enabled: z.boolean(), hasVerifiedPhone: z.boolean() });
export type StaffWaAlertsSettingDto = z.infer<typeof StaffWaAlertsSettingDto>;

/** What a quick-reply button does; the short code is what the token carries. */
export const STAFF_WA_ACTIONS = ['approve_application', 'route_order'] as const;
export type StaffWaActionName = (typeof STAFF_WA_ACTIONS)[number];
export const STAFF_WA_ACTION_CODE = {
  approve_application: 'ap',
  route_order: 'rt',
} as const satisfies Record<StaffWaActionName, string>;

/** How long a button stays usable after the alert was queued (single use inside this window). */
export const STAFF_WA_TOKEN_TTL_HOURS = 24;

/** Status of one issued token (`staff_whatsapp_actions.status`). */
export const STAFF_WA_ACTION_STATUSES = ['issued', 'used', 'rejected'] as const;
export type StaffWaActionStatus = (typeof STAFF_WA_ACTION_STATUSES)[number];

/**
 * The outcome of a tap, a code (hard rule 16). `done` is the only success. Each code but `done` is a refusal and is
 * logged in `staff_whatsapp_action_events` with the code; the reply to the person maps the code to a short sentence.
 */
export const STAFF_WA_RESULTS = [
  'done',
  'bad_token',
  'bad_signature',
  'expired',
  'unknown_sender',
  'wrong_sender',
  'not_staff',
  'no_permission',
  'out_of_scope',
  'already_used',
  'already_handled',
  'changed',
  'not_found',
  'needs_view',
  'shop_not_eligible',
  'rate_limited',
] as const;
export type StaffWaResult = (typeof STAFF_WA_RESULTS)[number];

/** Why `needs_view`: the admin screen asks for something a button cannot give. */
export const STAFF_WA_VIEW_REASONS = ['coverage', 'duplicate_gstin', 'kind', 'shop', 'other'] as const;
export type StaffWaViewReason = (typeof STAFF_WA_VIEW_REASONS)[number];

/** Taps one phone may make in a minute before further taps are refused (counted in the append-only event log). */
export const STAFF_WA_TAPS_PER_MINUTE = 12;

/** Kinds of the append-only event log. */
export const STAFF_WA_EVENT_KINDS = ['issued', 'tap'] as const;
export type StaffWaEventKind = (typeof STAFF_WA_EVENT_KINDS)[number];

/** The reply sentence keys (locale file `staffReplies`). */
export type StaffWaReplyKey =
  'approved' | 'routed' | 'handled' | 'expired' | 'not_allowed' | 'changed' | 'needs_view';

/** Which reply a result gets. Unknown senders get none (see `replyFor`). */
export function replyKeyFor(result: StaffWaResult): StaffWaReplyKey | null {
  switch (result) {
    case 'done':
      return null; // the caller picks `approved` or `routed`
    case 'expired':
      return 'expired';
    case 'already_used':
    case 'already_handled':
      return 'handled';
    case 'changed':
    case 'not_found':
      return 'changed';
    case 'needs_view':
    case 'shop_not_eligible':
      return 'needs_view';
    case 'rate_limited':
    case 'unknown_sender':
      return null; // never answer a flood or a number we do not know
    case 'bad_signature':
    case 'bad_token':
    case 'no_permission':
    case 'not_staff':
    case 'out_of_scope':
    case 'wrong_sender':
      return 'not_allowed';
  }
}
