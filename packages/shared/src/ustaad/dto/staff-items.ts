/**
 * Staff tools inside the network (founder 2026-12-02: "the admins view in the network like it should have proper
 * moderation stuff"). A staff member who browses `/ustaad` with `ustaad:moderate` gets a compact menu on posts,
 * comments, questions and answers; every action goes through the queue's own decision path (a `staff` report is
 * opened when the item has no open report), so four-eyes, self-moderation, notices and audit stay one implementation.
 * Pin and feature (founder 2026-12-02: "yes u can add pinned or featured post") are posts-only.
 */
import { VersionInt } from '../../version';
import { z } from 'zod';
import type { REPORT_TARGETS } from '../codes';
import { MODERATION_DECISIONS } from './moderation';

const reasonCode = z.string().regex(/^[a-z][a-z0-9_]{1,40}$/);
const note = z.string().trim().min(1).max(500);

/** Items a staff member may act on in place (messages stay report-only: DM content is read only from a report). */
export const STAFF_ITEM_TARGETS = ['post', 'story', 'comment', 'question', 'answer', 'member'] as const;
export type StaffItemTarget = (typeof STAFF_ITEM_TARGETS)[number];
// Every in-place target is also a report target (compile-time check: `never` would not accept `true`).
type TargetsAreReportTargets = StaffItemTarget extends (typeof REPORT_TARGETS)[number] ? true : never;
const _targetsAreReportTargets: TargetsAreReportTargets = true;

const Item = z.object({ targetType: z.enum(STAFF_ITEM_TARGETS), targetId: z.uuid() }).strict();

/** `POST /admin/ustaad/moderation/items/status`: the open reports of up to 50 items on screen. */
export const StaffItemsStatusDto = z.object({ items: z.array(Item).min(1).max(50) }).strict();
export type StaffItemsStatusBody = z.infer<typeof StaffItemsStatusDto>;

export const StaffItemStatusDto = z.object({
  targetType: z.enum(STAFF_ITEM_TARGETS),
  targetId: z.uuid(),
  /** Open or in-review reports on the item (merged reporters counted; never who). */
  openReports: z.number().int().min(0),
  /** The oldest open report, for "Open in Admin". */
  reportCode: z.string().nullable(),
  /** Posts only: pinned until (null = until unpinned) and featured until. */
  pinned: z.boolean(),
  pinUntil: z.string().nullable(),
  featuredUntil: z.string().nullable(),
  /** Posts only: the row version pin/feature must send (conditional update); null for other items. */
  version: z.number().int().nullable(),
});
export const StaffItemsStatusListDto = z.object({ items: z.array(StaffItemStatusDto) });
export type StaffItemStatus = z.infer<typeof StaffItemStatusDto>;

/** `POST /admin/ustaad/moderation/items/act`: one decision on an item, through its open report or a new staff one. */
export const StaffItemActDto = z
  .object({
    targetType: z.enum(STAFF_ITEM_TARGETS),
    targetId: z.uuid(),
    action: z.enum(MODERATION_DECISIONS),
    reasonCode,
    /** Ban length in days; null = permanent. */
    days: z.number().int().min(1).max(36_500).nullable().optional(),
    note: note.optional(),
  })
  .strict();
export type StaffItemActBody = z.infer<typeof StaffItemActDto>;

export const StaffItemActResultDto = z.object({
  code: z.string(),
  status: z.string(),
  pendingBan: z.object({ proposalId: z.string() }).optional(),
  mediaMoved: z.number().int(),
  mediaMoveFailed: z.number().int(),
});

/** Why staff pin or feature a post (codes; a note may add detail). */
export const PIN_REASONS = ['safety_notice', 'great_answer', 'community_update', 'event', 'other'] as const;
export type PinReason = (typeof PIN_REASONS)[number];

/** `POST /admin/ustaad/posts/{id}/pin` and `/feature`: on or off, with a reason; pin may end at a date. */
export const PostPinDto = z
  .object({
    on: z.boolean(),
    reasonCode: z.enum(PIN_REASONS),
    /** Pin only: when it ends (ISO instant, at most 90 days ahead); absent = until unpinned. */
    until: z.iso.datetime({ offset: true }).optional(),
    note: note.optional(),
    version: VersionInt,
  })
  .strict();
export type PostPinBody = z.infer<typeof PostPinDto>;

export const PostPinResultDto = z.object({
  id: z.string(),
  version: z.number().int(),
  pinned: z.boolean(),
  pinUntil: z.string().nullable(),
  featuredUntil: z.string().nullable(),
});
export type PostPinResult = z.infer<typeof PostPinResultDto>;

/** Admin → Ustaad → Pinned and featured: the city's current pinned and featured posts with their engagement. */
export const PinnedPostRowDto = z.object({
  id: z.string(),
  cityCode: z.string(),
  kind: z.string(),
  /** First 120 characters of the post text (staff view; phone numbers masked by the screen at posting). */
  excerpt: z.string().nullable(),
  authorHandle: z.string(),
  pinned: z.boolean(),
  pinUntil: z.string().nullable(),
  featuredUntil: z.string().nullable(),
  likes: z.number().int().min(0),
  comments: z.number().int().min(0),
  saves: z.number().int().min(0),
  views: z.number().int().min(0),
  version: z.number().int(),
});
export const PinnedPostsDto = z.object({ items: z.array(PinnedPostRowDto), maxPinned: z.number().int() });
export type PinnedPostRow = z.infer<typeof PinnedPostRowDto>;
