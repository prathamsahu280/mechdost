/**
 * Ustaad Network analytics (spec 23 § 16; spec 12; hard rules 9 and 16). Ids, codes and counts only: never text,
 * names, phones or locations. Merged into `ServerEventProps` and `CLIENT_EVENT_SCHEMAS` in `../analytics.ts`, so one
 * catalogue stays the source; this file exists so the network's events do not collide with other workstreams.
 * A member in restricted mode emits no events at all (SR-42; enforced in `recordUstaadEvent`).
 */
import type { USTAAD_JOIN_SOURCES } from './approval-join';
import { MECHANIC_NUDGE_KINDS } from './nudge';
import { z } from 'zod';
import { USTAAD_SAVE_KINDS } from './saved';
import { LADDER_STEPS, LADDER_UNLOCKS } from './ladder';
import { MY_CONTENT_FILTERS, MY_REACTION_TYPES } from './dto/mine';
import {
  type CORRECTION_APPLIED,
  type JOB_ROLES,
  type MEDIA_KINDS,
  type MEDIA_REJECT_REASONS,
  type MODERATION_ACTIONS,
  type POST_KINDS,
  type POST_TEMPLATES,
  type REPORT_CLOCKS,
  type REPORT_REASONS,
  type REPORT_TARGETS,
  type USTAAD_LEVELS,
  type USTAAD_TRACKS,
  type USTAAD_VERIFY_METHODS,
  type USTAAD_ACCESS_MODES,
  type MESSAGE_KINDS,
  type PROMOTION_HIDE_REASONS,
  COACHMARK_TARGETS,
  PROMOTION_SLOTS,
} from './codes';
import type { USTAAD_CONNECTION_STATUSES, USTAAD_THREAD_STATUSES } from '../state';
import { VIDEO_PROVIDERS } from './video-links';

type Of<T extends readonly string[]> = T[number];

/** Server events (event store, forwarded to PostHog by the worker). */
export interface UstaadServerEventProps {
  ustaad_joined: {
    memberId: string;
    track: Of<typeof USTAAD_TRACKS>;
    via: 'ustaad' | 'partners_apply';
    /** What brought them in (2026-12-26): the approval itself, the one-screen sheet or a page. */
    source: Of<typeof USTAAD_JOIN_SOURCES>;
  };
  ustaad_left: { memberId: string };
  ustaad_verification_requested: { memberId: string; proofs: Of<typeof USTAAD_VERIFY_METHODS>[] };
  ustaad_verification_decided: {
    memberId: string;
    outcome: 'approved' | 'rejected' | 'revoked';
    reason: string | null;
  };
  ustaad_vouch_given: { voucherId: string; voucheeId: string };
  ustaad_attestation_decided: { memberId: string; outcome: 'confirmed' | 'declined' | 'expired' };
  ustaad_level_reached: { memberId: string; level: Of<typeof USTAAD_LEVELS> };
  /** Garage Malik unlock (founder 2026-12-08): the pre-filled workshop application was sent (fast track). */
  ustaad_workshop_applied: { memberId: string; level: Of<typeof USTAAD_LEVELS> };
  ustaad_badge_earned: { memberId: string; badge: string };
  ustaad_speciality_step: { memberId: string; code: string; step: 'pakka' | 'mahir' | 'shuru' };
  ustaad_post_created: {
    postId: string;
    kind: Of<typeof POST_KINDS>;
    template: Of<typeof POST_TEMPLATES> | null;
    mediaCount: number;
    tagCount: number;
    correction: Of<typeof CORRECTION_APPLIED>;
  };
  ustaad_story_created: { postId: string; kind: Of<typeof POST_KINDS> };
  /** D1: a reply on a post (voice, photo or text); `reply` = an answer to another comment. */
  ustaad_comment_posted: {
    commentId: string;
    postId: string;
    input: 'voice' | 'photo' | 'text';
    reply: boolean;
  };
  ustaad_question_asked: {
    questionCode: string;
    input: 'voice' | 'photo' | 'text';
    segment: string | null;
    work: string | null;
    correction: Of<typeof CORRECTION_APPLIED>;
  };
  ustaad_answer_posted: { answerId: string; input: 'voice' | 'photo' | 'text' };
  /** Founder 2026-12-01 (Q-U-MINE1): a member edited the words of their own post, question or answer; ids and counts only. */
  /**
   * Founder 2026-12-01: what the WhatsApp cooldown did with one Mechanic Network notice. `kind` is the template
   * kind, `reason` a code from `whatsapp-policy.ts`, `count` the events folded into the message (1 when not coalesced).
   * No phone, no text; the member is the event's user id.
   */
  ustaad_whatsapp_decision: {
    kind: 'verified' | 'verification_update' | 'message_request' | 'question_answered' | 'account_notice';
    action: 'sent' | 'held' | 'coalesced' | 'skipped';
    reason: string;
    count: number;
  };
  ustaad_content_edited: {
    kind: 'post' | 'question' | 'answer';
    targetId: string;
    revision: number;
    held: boolean;
    fields: number;
  };
  ustaad_answer_helpful: { answerId: string };
  ustaad_best_answer_chosen: { questionCode: string; answerId: string };
  /** A question nobody touched for `qa.auto_close_days` closed by itself (2026-12-24); the event's member is the asker. */
  ustaad_question_closed: { questionCode: string; reason: 'inactive'; from: 'open' | 'answered' };
  /** The weekly summary was written for a member (2026-12-24): counts only. */
  ustaad_weekly_digest_sent: {
    week: string;
    answers: number;
    replies: number;
    likes: number;
    questions: number;
  };
  ustaad_followed: { followerId: string; followeeId: string };
  ustaad_connected: { memberId: string; otherId: string };
  ustaad_mentorship_changed: { mentorshipId: string; to: string };
  ustaad_message_thread_started: { threadId: string };
  /** D2 graph and messages: ids and codes only (never text). */
  ustaad_unfollowed: { followerId: string; followeeId: string };
  ustaad_connection_changed: { connectionId: string; to: Of<typeof USTAAD_CONNECTION_STATUSES> };
  ustaad_member_blocked: { memberId: string; on: boolean };
  ustaad_member_muted: { memberId: string; on: boolean };
  /**
   * Speak to type through Sarvam AI (founder 2026-12-20): one clip sent. Counts and codes only, never the audio or the
   * words. `seconds` = what was metered (the longer of the measured and the vendor's own length).
   */
  ustaad_dictation_transcribed: {
    memberId: string;
    provider: string;
    status: 'ok' | 'nothing_heard' | 'failed';
    seconds: number;
    words: number;
    ms: number;
  };
  ustaad_message_thread_changed: { threadId: string; to: Of<typeof USTAAD_THREAD_STATUSES> };
  ustaad_message_sent: { threadId: string; kind: Of<typeof MESSAGE_KINDS>; held: boolean };
  ustaad_dm_read_by_staff: { threadId: string; reason: string };
  /** D2 Discover and promotions (server side; the client events stay for the UI's own impressions). */
  ustaad_discover_served: { results: number; filters: number };
  ustaad_promo_served: { promo: string; slot: Of<typeof PROMOTION_SLOTS> };
  ustaad_promo_clicked: { promo: string; slot: Of<typeof PROMOTION_SLOTS> };
  ustaad_promo_hidden_by_member: { promo: string; reason: Of<typeof PROMOTION_HIDE_REASONS> };
  ustaad_job_posted: { jobCode: string; role: Of<typeof JOB_ROLES> };
  ustaad_job_applied: { jobCode: string; applicationId: string };
  ustaad_application_moved: { applicationId: string; to: string };
  /** SIM-P24: a member filed an appeal against a decision on them or their content (a support ticket). */
  ustaad_appeal_filed: { reportId: string };
  ustaad_report_created: {
    reportCode: string;
    reason: Of<typeof REPORT_REASONS>;
    target: Of<typeof REPORT_TARGETS>;
  };
  ustaad_moderation_action: {
    action: Of<typeof MODERATION_ACTIONS>;
    reason: string;
    clock: Of<typeof REPORT_CLOCKS> | null;
    onTime: boolean | null;
  };
  ustaad_media_rejected: {
    mediaId: string;
    kind: Of<typeof MEDIA_KINDS>;
    reason: Of<typeof MEDIA_REJECT_REASONS>;
  };
  ustaad_media_budget_full: { kind: Of<typeof MEDIA_KINDS> };
  /** Staff were told that the media space is filling up (`media.budget_warn_pct`, 2026-12-24); no person. */
  ustaad_media_budget_warned: { percent: number; budgetGb: number; warnPct: number };
  ustaad_location_confirmed: {
    source: 'gps' | 'manual';
    accuracyBand: 'lt20' | '20to50' | '50to100' | 'gt100';
  };
  ustaad_zone_counts_built: { zones: number };
  ustaad_application_mapped: { outcome: 'invited' | 'joined' | 'closed' | 'skipped' };
  ustaad_takedown_executed: { clock: Of<typeof REPORT_CLOCKS>; seconds: number };
  ustaad_restricted_mode: { memberId: string; reason: 'minor_report' | 'review' | 'cleared' };
  /** Workstream B round 3: profile and choices saves (field counts, never values). */
  ustaad_profile_updated: { memberId: string; fields: number };
  ustaad_choices_saved: { memberId: string; fields: number };
  /** The optional profile photo: set (new media) or removed by the member or by staff. */
  ustaad_profile_photo_set: { memberId: string; replaced: boolean };
  ustaad_profile_photo_removed: { memberId: string; by: 'member' | 'staff' };
  /** SR-2: perks and job posting paused after a credential change on a Pakka+ account. */
  ustaad_security_freeze: {
    memberId: string;
    reason: 'phone_changed' | 'email_changed' | 'password_changed';
  };
  /** Non-partner owner link issued by staff (SR-6). */
  ustaad_attest_link_issued: { attestationId: string };
  /** Nightly reconcile found counters that drifted from their source rows. */
  ustaad_counter_drift: { members: number };
  admin_ustaad_settings_saved: { keys: string[] };
  admin_ustaad_invariant_refused: { key: string };
  /** Admin → Ustaad tables (task G1): which table, what was done; never the text. */
  admin_ustaad_table_saved: {
    table:
      | 'levels'
      | 'badges'
      | 'tags'
      | 'words'
      | 'reasons'
      | 'reach_cities'
      | 'promotions'
      | 'tutorial_cards'
      | 'coachmarks'
      | 'reserved_names';
    action: 'create' | 'update' | 'merge' | 'move';
  };
  /** Ustaad of the Month picked (founder 2026-12-08, § 9.8): ids, month code and coin count only. */
  ustaad_month_winner_picked: {
    awardId: string;
    memberId: string;
    cityId: string;
    month: string;
    coins: number;
    shortlistRank: number;
  };
  /** The winner answered the public-name question (DPDP purpose `ustaad_public_recognition`). */
  ustaad_month_consent_answered: { awardId: string; granted: boolean };
  /** The staff preview switch (founder 2026-11-26). */
  admin_ustaad_access_changed: { from: Of<typeof USTAAD_ACCESS_MODES>; to: Of<typeof USTAAD_ACCESS_MODES> };
}

/** Runtime list of the server event names (tests check the catalogue covers spec 23 § 16). */
export const USTAAD_SERVER_EVENTS = [
  'ustaad_joined',
  'ustaad_left',
  'ustaad_verification_requested',
  'ustaad_verification_decided',
  'ustaad_vouch_given',
  'ustaad_attestation_decided',
  'ustaad_level_reached',
  'ustaad_workshop_applied',
  'ustaad_badge_earned',
  'ustaad_speciality_step',
  'ustaad_post_created',
  'ustaad_story_created',
  'ustaad_comment_posted',
  'ustaad_question_asked',
  'ustaad_answer_posted',
  'ustaad_content_edited',
  'ustaad_whatsapp_decision',
  'ustaad_answer_helpful',
  'ustaad_best_answer_chosen',
  'ustaad_question_closed',
  'ustaad_weekly_digest_sent',
  'ustaad_followed',
  'ustaad_connected',
  'ustaad_mentorship_changed',
  'ustaad_message_thread_started',
  'ustaad_unfollowed',
  'ustaad_connection_changed',
  'ustaad_member_blocked',
  'ustaad_member_muted',
  'ustaad_message_thread_changed',
  'ustaad_message_sent',
  'ustaad_dm_read_by_staff',
  'ustaad_discover_served',
  'ustaad_promo_served',
  'ustaad_promo_clicked',
  'ustaad_promo_hidden_by_member',
  'ustaad_job_posted',
  'ustaad_job_applied',
  'ustaad_application_moved',
  'ustaad_appeal_filed',
  'ustaad_report_created',
  'ustaad_moderation_action',
  'ustaad_media_rejected',
  'ustaad_media_budget_full',
  'ustaad_media_budget_warned',
  'ustaad_location_confirmed',
  'ustaad_zone_counts_built',
  'ustaad_application_mapped',
  'ustaad_takedown_executed',
  'ustaad_restricted_mode',
  'ustaad_profile_updated',
  'ustaad_choices_saved',
  'ustaad_profile_photo_set',
  'ustaad_profile_photo_removed',
  'ustaad_security_freeze',
  'ustaad_attest_link_issued',
  'ustaad_counter_drift',
  'admin_ustaad_settings_saved',
  'admin_ustaad_invariant_refused',
  'admin_ustaad_table_saved',
  'admin_ustaad_access_changed',
  'ustaad_month_winner_picked',
  'ustaad_month_consent_answered',
  'ustaad_dictation_transcribed',
] as const satisfies readonly (keyof UstaadServerEventProps)[];

const count = z.number().int().min(0).max(100_000);
/** Network screens with a mic (voice first, founder 2026-12-08). */
export const USTAAD_VOICE_SCREENS = [
  'ask',
  'answer',
  'comment',
  'message',
  'new_thread',
  'post',
  'search',
  'job_post',
  'job_apply',
] as const;
export type UstaadVoiceScreen = (typeof USTAAD_VOICE_SCREENS)[number];
const code = z.string().regex(/^[a-z0-9_]{1,40}$/);

/** Client events (browser, consent-gated like every client event). */
export const USTAAD_CLIENT_EVENT_SCHEMAS = {
  /** The five-level ladder sheet (founder 2026-12-08): which step the member is on and where it was opened from. */
  ustaad_ladder_opened: z.object({ step: z.enum(LADDER_STEPS), from: z.enum(['card', 'me']) }).strict(),
  /** A row of the ladder sheet tapped: the unlock code and whether it is still locked for the member. */
  ustaad_unlock_tapped: z.object({ unlock: z.enum(LADDER_UNLOCKS), locked: z.boolean() }).strict(),
  /** "Open your workshop on MechDost" sheet opened (Garage Malik unlock). */
  ustaad_workshop_path_opened: z.object({ eligible: z.boolean() }).strict(),
  ustaad_feed_viewed: z.object({ tab: z.enum(['for_you', 'following']) }).strict(),
  ustaad_post_liked: z.object({ via: z.enum(['button', 'double_tap']) }).strict(),
  ustaad_post_saved: z.object({}).strict(),
  /** U2 (UI upgrade 2026-11-27): "Kaam ki baat / Useful" reaction, before/after toggle, composer tiles. */
  ustaad_post_useful: z.object({}).strict(),
  ustaad_before_after_toggled: z.object({ to: z.enum(['before', 'after']) }).strict(),
  /** Full-screen photo viewer (founder video 2026-11-30): how many photos the post has; never ids. */
  ustaad_photo_opened: z.object({ photos: z.number().int().min(1).max(10) }).strict(),
  /** In-app PDF viewer (decision 2026-11-30): how many pages the file has; never ids. */
  ustaad_pdf_opened: z.object({ pages: z.number().int().min(1).max(1000) }).strict(),
  ustaad_composer_more_opened: z.object({}).strict(),
  ustaad_camera_opened: z.object({ source: z.enum(['camera', 'gallery']) }).strict(),
  /** The shared Save control (2026-11-28): any kind saved or unsaved; ids never leave the browser. */
  ustaad_item_save_toggled: z.object({ kind: z.enum(USTAAD_SAVE_KINDS), saved: z.boolean() }).strict(),
  /** The Saved page (2026-11-28): which filter was picked (a kind code, a collection or all); never a collection name or id. */
  ustaad_saved_filter: z
    .object({ by: z.enum(['all', 'kind', 'collection']), kind: z.enum(USTAAD_SAVE_KINDS).optional() })
    .strict(),
  /** The collections sheet: created / renamed / deleted a collection, or put an item in or took it out. */
  ustaad_collection_changed: z
    .object({ action: z.enum(['created', 'renamed', 'deleted', 'item_added', 'item_removed']) })
    .strict(),
  ustaad_post_shared: z.object({ channel: z.enum(['whatsapp', 'copy_link', 'member']) }).strict(),
  ustaad_story_viewed: z.object({}).strict(),
  ustaad_video_played: z.object({ secondsBand: z.enum(['lt15', '15to60', '60to180', 'gt180']) }).strict(),
  ustaad_voice_played: z.object({}).strict(),
  /** Voice-note player (founder 2026-11-28): how the listener moved and to which whole second; never ids or text. */
  ustaad_voice_seeked: z
    .object({ via: z.enum(['tap', 'drag', 'key', 'skip']), seconds: z.number().int().min(0).max(3600) })
    .strict(),
  ustaad_voice_speed_changed: z.object({ rate: z.enum(['1', '1.5', '2']) }).strict(),
  /**
   * Voice first (founder 2026-12-08): the mic on a typing screen. `mode` dictation = speech to text into the field,
   * note = a recorded voice note. Screen codes and counts only, never the words.
   */
  ustaad_voice_started: z
    .object({
      screen: z.enum(USTAAD_VOICE_SCREENS),
      mode: z.enum(['dictation', 'note']),
      /** Who turns the speech into text (dictation only): the phone's own service or Sarvam AI via MechDost. */
      engine: z.enum(['browser', 'sarvam']).optional(),
    })
    .strict(),
  ustaad_voice_stopped: z
    .object({
      screen: z.enum(USTAAD_VOICE_SCREENS),
      mode: z.enum(['dictation', 'note']),
      reason: z.enum(['user', 'silence', 'max', 'error']),
      seconds: z.number().int().min(0).max(600),
      engine: z.enum(['browser', 'sarvam']).optional(),
    })
    .strict(),
  /** Dictated words were put in the field (`words` = count), or a recorded note was kept. */
  ustaad_voice_used: z
    .object({
      screen: z.enum(USTAAD_VOICE_SCREENS),
      mode: z.enum(['dictation', 'note']),
      words: count.optional(),
      engine: z.enum(['browser', 'sarvam']).optional(),
    })
    .strict(),
  /** The mic could not turn speech into text here: what the member got instead, and why. */
  ustaad_voice_fallback: z
    .object({
      screen: z.enum(USTAAD_VOICE_SCREENS),
      to: z.enum(['voice_note', 'keyboard']),
      reason: z.enum(['unsupported', 'denied', 'no_speech', 'error', 'limit']),
    })
    .strict(),
  /** The author sent a voice note or video with a typed summary and/or captions (founder 2026-11-27 night). */
  ustaad_media_text_added: z
    .object({ kind: z.enum(['audio', 'video']), summary: z.boolean(), captions: z.boolean() })
    .strict(),
  /** A pasted link was recognised as a video in the composer (spec 23 § 10b). */
  ustaad_video_link_added: z.object({ provider: z.enum(VIDEO_PROVIDERS) }).strict(),
  /** The facade was tapped and the embedded player loaded (spec 23 § 10b). */
  ustaad_video_link_played: z.object({ provider: z.enum(VIDEO_PROVIDERS) }).strict(),
  ustaad_discover_searched: z.object({ results: count }).strict(),
  /** The Discover autocomplete list opened with these rows (founder 2026-12-01). Never the typed text (it may be a name). */
  ustaad_discover_suggest_shown: z.object({ members: count, works: count, tags: count }).strict(),
  /** A suggestion was chosen: which kind, and its 1-based position in the list. Never the typed text or the member. */
  ustaad_discover_suggest_picked: z
    .object({ kind: z.enum(['member', 'work', 'tag', 'all']), position: count })
    .strict(),
  ustaad_tag_opened: z.object({}).strict(),
  /** A best answer opened from a member's Profile "Best answers" tab (2026-11-30). */
  ustaad_best_answer_opened: z.object({}).strict(),
  ustaad_promo_impression: z.object({ promo: z.uuid(), slot: z.enum(PROMOTION_SLOTS) }).strict(),
  ustaad_promo_click: z.object({ promo: z.uuid() }).strict(),
  ustaad_promo_hidden: z.object({ reason: code }).strict(),
  ustaad_correction_shown: z
    .object({
      engine: z.enum(['llm_anthropic', 'llm_gemini', 'wordlist']),
      mode: z.enum(['suggest', 'auto']),
      changes: count,
    })
    .strict(),
  ustaad_correction_choice: z.object({ choice: z.enum(['use', 'keep', 'edit']) }).strict(),
  ustaad_data_saver: z.object({ on: z.boolean() }).strict(),
  /** SIM-P18: the employer opened the applicants list of their job (how many were shown on the first page). */
  ustaad_job_applicants_viewed: z.object({ count }).strict(),
  ustaad_learn_completed: z.object({ resource: z.uuid() }).strict(),
  /** Spec 23 § 21i-L (N4): the story viewer's "auto next" switch (a played voice or video moves to the next item). */
  ustaad_story_autonext: z.object({ on: z.boolean() }).strict(),
  ustaad_join_step: z
    .object({ step: z.number().int().min(1).max(5), via: z.enum(['ustaad', 'partners_apply']) })
    .strict(),
  /** Bug 2026-12-08: an existing member opened the join (`open`: sent to the network home) or joined elsewhere meanwhile (`submit`). */
  ustaad_join_already_member: z
    .object({ via: z.enum(['ustaad', 'partners_apply']), at: z.enum(['open', 'submit']) })
    .strict(),
  tutorial_started: z.object({}).strict(),
  tutorial_step: z.object({ card: z.number().int().min(1).max(12), narrationPlayed: z.boolean() }).strict(),
  tutorial_completed: z.object({}).strict(),
  tutorial_skipped: z.object({ atCard: z.number().int().min(1).max(12) }).strict(),
  ustaad_coachmark_seen: z.object({ target: z.enum(COACHMARK_TARGETS) }).strict(),
  ustaad_coachmark_dismissed: z.object({ target: z.enum(COACHMARK_TARGETS) }).strict(),
  ustaad_help_replayed: z.object({}).strict(),
  /** The garage owner's page (SR-6): opened, location asked, answer sent (the decision itself is a server event). */
  ustaad_attest_opened: z.object({ valid: z.boolean() }).strict(),
  ustaad_attest_location: z.object({ outcome: z.enum(['found', 'denied', 'unavailable']) }).strict(),
  ustaad_attest_sent: z.object({ decision: z.enum(['confirmed', 'declined']), ok: z.boolean() }).strict(),
  /** Admin → Ustaad (G1): a settings save or a list change; area = `settings` or the list's id; never values. */
  admin_ustaad_change: z
    .object({
      area: z.enum([
        'settings',
        'levels',
        'badges',
        'tags',
        'reasons',
        'cities',
        'promotions',
        'cards',
        'coachmarks',
        'words_protected',
        'words_correction',
        'words_banned',
        'words_pii_pattern',
        'words_link_domain',
        'words_scam_phrase',
        'preview_testers',
      ]),
      action: z.enum(['save', 'create', 'update', 'merge', 'move', 'remove']),
      fields: count,
    })
    .strict(),
  /** Admin → Ustaad community console (G2): a section opened (codes only, never ids, names or text). */
  admin_ustaad_console_viewed: z
    .object({
      section: z.enum([
        'queue',
        'holds',
        'appeals',
        'verify',
        'members',
        'legal',
        'names',
        'audit',
        'settings',
        'analytics',
        'pinned',
        'month',
      ]),
    })
    .strict(),
  /** Admin → Ustaad community console (G2): a staff action and whether the API took it. */
  admin_ustaad_console_action: z
    .object({
      action: z.enum([
        'keep',
        'remove',
        'warn',
        'restrict',
        'ban',
        'ban_confirm',
        'appeal_link',
        'appeal_decide',
        'media_view',
        'thread_read',
        'verify_approve',
        'verify_reject',
        'owner_link',
        'sanction',
        'unban',
        'unban_confirm',
        'takedown',
        'takedown_search',
        'takedown_pick',
        'name_add',
        'name_toggle',
        'pin',
        'unpin',
        'feature',
        'unfeature',
      ]),
      outcome: z.enum(['ok', 'refused']),
    })
    .strict(),
  /**
   * Staff tools inside the network (founder 2026-12-02): the staff menu opened on an item, and a decision taken there
   * (codes only; the item id stays in `ustaad_events` / `audit_log`).
   */
  ustaad_staff_menu_opened: z
    .object({ target: z.enum(['post', 'story', 'comment', 'question', 'answer', 'member']) })
    .strict(),
  ustaad_staff_action: z
    .object({
      target: z.enum(['post', 'story', 'comment', 'question', 'answer', 'member']),
      action: z.enum(['keep', 'remove', 'warn', 'restrict', 'ban', 'pin', 'unpin', 'feature', 'unfeature']),
      outcome: z.enum(['ok', 'refused']),
    })
    .strict(),
  /** Admin → Ustaad → Analytics (founder 2026-12-02): opened with a range of N days; CSV downloaded. */
  admin_ustaad_analytics_viewed: z.object({ days: z.number().int().min(1).max(120) }).strict(),
  admin_ustaad_analytics_exported: z.object({ days: z.number().int().min(1).max(120) }).strict(),
  /** A member saw a pinned or featured post card (once per post per page view; codes only). */
  ustaad_pinned_post_seen: z.object({ kind: z.enum(['pinned', 'featured']) }).strict(),
  /** Shell navigation (A): which bottom tab was opened. */
  ustaad_tab_opened: z
    .object({ tab: z.enum(['home', 'ask', 'create', 'jobs', 'me', 'discover', 'learn']) })
    .strict(),
  /** UI upgrade U1 (design § 3.0, § 3.1, § 3.3): MechDost mark in the network header (back to the store). */
  ustaad_shell_home_logo: z.object({}).strict(),
  /**
   * "Back to MechDost" (founder 2026-12-03): the header logo with its back chevron, the desktop rail and the Me page
   * (the click's `path` tells which page). Replaces `ustaad_shell_home_logo` from 2026-12-03 (kept for old rows).
   */
  ustaad_back_to_site: z.object({}).strict(),
  /** Staff without a membership: the staff card's one action, the community console (founder 2026-12-03). */
  ustaad_staff_console: z.object({}).strict(),
  /** A staff reader (read-only staff view, Q-U-STAFF1): the read-only note's link to the community console. */
  ustaad_staff_read_console: z.object({}).strict(),
  /** A staff reader on a member's own page (Create, Me, Messages, Saved…): the card's one action, the network home. */
  ustaad_staff_read_home: z.object({}).strict(),
  /** Security review M2 (2026-12-03): once per page session in the read-only staff view; no ids, no text. */
  ustaad_staff_read_started: z.object({}).strict(),
  /** The pop-ups of 2026-12-26 (spec 23 § 4a-sexies): which one was shown, and what the person did with it. */
  mechanic_nudge_shown: z.object({ kind: z.enum(MECHANIC_NUDGE_KINDS) }).strict(),
  mechanic_nudge_choice: z
    .object({ kind: z.enum(MECHANIC_NUDGE_KINDS), choice: z.enum(['open', 'later', 'close']) })
    .strict(),
  /** A multi-city staff reader picked the city of the city lists (Q-U-STAFF2); the code is not sent. */
  ustaad_staff_read_city: z.object({}).strict(),
  /** The network's name in the header opens the network home (founder 2026-12-01). */
  ustaad_header_name: z.object({}).strict(),
  /** "See new posts" pill shown (once per check that found posts) and tapped. */
  ustaad_feed_new_pill_shown: z.object({}).strict(),
  ustaad_feed_new_pill_tapped: z.object({}).strict(),
  /** Home "More" sheet opened (the shortcuts beyond the first four). */
  ustaad_home_more_opened: z.object({}).strict(),
  /** Redesign 2026-11-30: "Not my line" on the waiting-question card (no question id), and pull to refresh fired. */
  ustaad_home_waiting_skipped: z.object({}).strict(),
  ustaad_home_pulled: z.object({}).strict(),
  /** A card in "Waiting for your answer" opened; position is 0-based. */
  ustaad_home_question_tapped: z.object({ position: z.number().int().min(0).max(50) }).strict(),
  /** Story viewer paused (button, or press and hold). */
  ustaad_story_paused: z.object({}).strict(),
  /** U4 (UI upgrade § 3.8): the level sheet opened from a level tag; `own` = my own tag. */
  ustaad_level_sheet_opened: z
    .object({
      level: z.enum(['apprentice', 'ustaad_pending', 'naya', 'pakka', 'bada', 'master']),
      own: z.boolean(),
    })
    .strict(),
  /** U4: my card sent from Me (WhatsApp teaser link). */
  ustaad_card_shared: z.object({ channel: z.enum(['whatsapp']) }).strict(),
  /** U4 (founder Q-UI-2): the weekly "you helped N mechanics" note was shown; a band, never names. */
  ustaad_helped_note_seen: z.object({ band: z.enum(['1', '2-5', '6+']) }).strict(),
  /** U4 (founder Q-UI-1): Learn and Discover reached from the Me shortcuts. */
  ustaad_me_shortcut: z
    .object({ to: z.enum(['learn', 'discover', 'saved', 'orders', 'services', 'my_posts', 'reactions']) })
    .strict(),
  /** Me → My posts (founder 2026-11-30): the kind tab picked (a code; never an id or words). */
  ustaad_my_posts_filter: z.object({ kind: z.enum(MY_CONTENT_FILTERS) }).strict(),
  /** Me → My posts: I deleted one of my posts from the list (the server event `hidden_by_author` keeps the id). */
  ustaad_my_post_deleted: z.object({}).strict(),
  /** Founder 2026-12-01 (Q-U-MINE1): the edit sheet opened (kind and where from; a saved edit is the server event `ustaad_content_edited`). */
  ustaad_edit_opened: z
    .object({
      kind: z.enum(['post', 'question', 'answer']),
      from: z.enum(['my_posts', 'post_menu', 'thread']),
    })
    .strict(),
  /** The edit was refused: a code, never the words. */
  ustaad_edit_refused: z
    .object({
      kind: z.enum(['post', 'question', 'answer']),
      reason: z.enum(['stale', 'blocked', 'poll_locked', 'other']),
    })
    .strict(),
  /** Me → Liked / Kaam ka: which tab was opened. */
  ustaad_my_reactions_viewed: z.object({ type: z.enum(MY_REACTION_TYPES) }).strict(),
  /** U4 (§ 3.5): "Continue" on a half-watched video. */
  ustaad_learn_continue_tapped: z.object({}).strict(),
  /** U4 (§ 3.6): the one-line scam warning on Jobs expanded. */
  ustaad_job_scam_line_opened: z.object({}).strict(),
  /** Redesign 2026-11-30: a held medal tapped on Me (plays the shine). */
  ustaad_medal_tapped: z.object({ badge: z.string().min(1).max(60) }).strict(),
  /** Redesign 2026-11-30: a full-screen moment shown (a real award or level change, once per device). */
  ustaad_moment_shown: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('badge'), badge: z.string().min(1).max(60) }).strict(),
    z
      .object({
        kind: z.literal('level'),
        level: z.enum(['apprentice', 'ustaad_pending', 'naya', 'pakka', 'bada', 'master']),
      })
      .strict(),
  ]),
  /** Redesign 2026-11-30: "Share on WhatsApp" from a moment. */
  ustaad_moment_shared: z.object({ kind: z.enum(['badge', 'level']) }).strict(),
  /** Area leaderboard opened or switched (founder 2026-12-08): which view, and whether the viewer is listed. */
  ustaad_leaderboard_viewed: z
    .object({
      period: z.enum(['month', 'all']),
      scope: z.enum(['city', 'area']),
      own_city: z.boolean(),
      listed: z.boolean(),
    })
    .strict(),
  /** "Show more" on a board: the 1-based page number. */
  ustaad_leaderboard_more: z.object({ page: count }).strict(),
  /** Past Ustaad of the Month winners page opened. */
  ustaad_month_history_viewed: z.object({ winners: count }).strict(),
  /** The winner's card on network home was shown (once per award and device). */
  ustaad_month_winner_card_shown: z.object({}).strict(),
  /** Admin → Ustaad of the Month: shortlist opened (counts only). */
  admin_ustaad_month_shortlist_viewed: z
    .object({ candidates: count, excluded: count, closed: z.boolean() })
    .strict(),
  /** Admin downloaded the Instagram image (format only). */
  admin_ustaad_month_image_downloaded: z.object({ format: z.enum(['portrait', 'square']) }).strict(),
  /** Admin copied the caption (language only, never the words). */
  admin_ustaad_month_caption_copied: z.object({ locale: z.enum(['en', 'hi']) }).strict(),
} as const;
