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
export const STAFF_WA_ACTIONS = [
  'approve_application',
  'route_order',
  // Mechanic Network held post (founder 2026-12-22): publish it (the console's Keep) or remove it. Entity = the hold report.
  'publish_held_post',
  'remove_held_post',
] as const;
export type StaffWaActionName = (typeof STAFF_WA_ACTIONS)[number];
export const STAFF_WA_ACTION_CODE = {
  approve_application: 'ap',
  route_order: 'rt',
  publish_held_post: 'hp',
  remove_held_post: 'hr',
} as const satisfies Record<StaffWaActionName, string>;

/** The two held-post actions act on a Mechanic Network report and need `ustaad:moderate` (the others: their own). */
export const isHeldPostAction = (a: StaffWaActionName): a is 'publish_held_post' | 'remove_held_post' =>
  a === 'publish_held_post' || a === 'remove_held_post';

/**
 * Mechanic Network staff alerts on WhatsApp (founder 2026-12-22: "Verification requests, Appeals, Held posts"). Each kind has
 * its own admin switch (default on, `notifications.staff_wa_ustaad_*`) on top of the event switch and Meta's approval.
 */
export const STAFF_WA_USTAAD_KINDS = ['held_post', 'verification', 'appeal'] as const;
export type StaffWaUstaadKind = (typeof STAFF_WA_USTAAD_KINDS)[number];
export const STAFF_WA_USTAAD_SETTING = {
  held_post: 'notifications.staff_wa_ustaad_held_post',
  verification: 'notifications.staff_wa_ustaad_verification',
  appeal: 'notifications.staff_wa_ustaad_appeal',
} as const satisfies Record<StaffWaUstaadKind, string>;
export const STAFF_WA_USTAAD_EVENT = {
  held_post: 'staff.ustaad_held_post',
  verification: 'staff.ustaad_verification',
  appeal: 'staff.ustaad_appeal',
} as const satisfies Record<StaffWaUstaadKind, string>;
/**
 * Longest piece of a held post's text an alert may carry, photo note included (masked first; never a phone number or an
 * e-mail address). 60 = the longest value the WhatsApp sender accepts in one parameter (`whatsAppParamProblem`).
 */
export const STAFF_WA_EXCERPT_MAX = 60;

/**
 * The held-post alert with the post's photo as its header (founder 2026-12-22, "ok build it"). Not a kind of its own: it goes
 * instead of `staff.ustaad_held_post` when a photo can be shown, under the same admin switches.
 */
export const STAFF_WA_HELD_PHOTO_EVENT = 'staff.ustaad_held_post_photo';

/**
 * An edit of a held post closes the buttons of the older alert and queues a fresh one. A person never gets two alerts of one post
 * within this many minutes (an edit inside the window leaves one alert waiting, with the last words) and at most
 * `STAFF_WA_HELD_ALERTS_MAX` in all; after that the console has the current text.
 */
export const STAFF_WA_REALERT_MINUTES = 10;
export const STAFF_WA_HELD_ALERTS_MAX = 3;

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
export const STAFF_WA_VIEW_REASONS = [
  'coverage',
  'duplicate_gstin',
  'kind',
  'shop',
  'media',
  // Held post: something the alert did not show (a link, a poll, fix details), or another open report on the same post.
  'content',
  'reports',
  'other',
] as const;
export type StaffWaViewReason = (typeof STAFF_WA_VIEW_REASONS)[number];

/** Taps one phone may make in a minute before further taps are refused (counted in the append-only event log). */
export const STAFF_WA_TAPS_PER_MINUTE = 12;

/** Kinds of the append-only event log. */
export const STAFF_WA_EVENT_KINDS = ['issued', 'tap'] as const;
export type StaffWaEventKind = (typeof STAFF_WA_EVENT_KINDS)[number];

/** The reply sentence keys (locale file `staffReplies`). */
export type StaffWaReplyKey =
  | 'approved'
  | 'routed'
  | 'published'
  | 'removed'
  // Removed, but its files could not be moved out of the live bucket.
  | 'removed_check'
  // An unexpected error: nothing was done, the button still works.
  | 'failed'
  | 'handled'
  | 'expired'
  | 'not_allowed'
  | 'changed'
  | 'needs_view';

/** Which reply a result gets. Unknown senders get none (see `replyFor`). */
export function replyKeyFor(result: StaffWaResult): StaffWaReplyKey | null {
  switch (result) {
    case 'done':
      return null; // the caller picks `approved`, `routed`, `published` or `removed`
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
