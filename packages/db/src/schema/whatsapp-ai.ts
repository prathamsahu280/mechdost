/**
 * WhatsApp AI auto-reply (founder 2026-12-06; spec 18 "WhatsApp channel"; migration 0145).
 * - `whatsapp_ai_threads`: one row per WhatsApp number that reached the AI path. Holds the hand-off pause (no AI replies
 *   until `paused_until`) and the processing lease that keeps one reply at a time per number.
 * - `whatsapp_ai_replies`: the durable reply job and its log, one row per routed inbound message (`event_id` = the
 *   `webhook_events` id, unique: a redelivered message is never answered twice). The customer's text and the reply are
 *   kept only for the conversation context (cleared after 2 days); the row (codes) after `assistant.log_retention_days`.
 * The phone is operational data like `support_tickets.guest_phone`; it is never logged or sent to analytics.
 */
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { REPLY_STYLES } from '@mechdost/shared/assistant';
import {
  WA_AI_KINDS,
  WA_AI_OUTCOMES,
  WA_AI_STATUSES,
  WA_PAUSE_REASONS,
} from '@mechdost/shared/whatsapp-autoreply';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { users } from './identity';
import { nullOrOneOf, oneOf } from './ustaad-common';

export const whatsappAiThreads = pgTable(
  'whatsapp_ai_threads',
  {
    id: id(),
    phone: text().notNull(),
    lastInboundAt: ts().notNull(),
    pausedUntil: ts(),
    pauseReason: text(),
    /** A reply job holds the thread until this time (one reply at a time per number; expires if a worker dies). */
    leaseUntil: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('whatsapp_ai_threads_phone_uq').on(t.phone),
    index('whatsapp_ai_threads_inbound_idx').on(t.lastInboundAt),
    check('whatsapp_ai_threads_phone_valid', sql`${t.phone} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check('whatsapp_ai_threads_pause_reason_valid', nullOrOneOf(t.pauseReason, WA_PAUSE_REASONS)),
  ],
);

export const whatsappAiReplies = pgTable(
  'whatsapp_ai_replies',
  {
    id: id(),
    /** `webhook_events.id` of the inbound message (`wa:<wamid>`). */
    eventId: text().notNull(),
    threadId: uuid()
      .notNull()
      .references(() => whatsappAiThreads.id, { onDelete: 'cascade' }),
    /** The account whose `users.phone` is this number, when there is one (their own orders only). */
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    kind: text().notNull(),
    /** Meta's timestamp of the inbound message: the 24-hour window counts from here. */
    inboundAt: ts().notNull(),
    question: text(),
    /**
     * Photo lookup (2026-12-14): Meta's id of the photo to read (a code, not the photo; Meta keeps it 7 days). Cleared with
     * the texts after 2 days. The photo itself is never stored.
     */
    mediaId: text(),
    style: text(),
    status: text().notNull().default('pending'),
    outcome: text(),
    reply: text(),
    /** Meta's message id of the reply (delivery receipts). */
    providerId: text(),
    attempts: integer().notNull().default(0),
    leaseUntil: ts(),
    /** A code, never the message or Meta's response body. */
    error: text(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('whatsapp_ai_replies_event_uq').on(t.eventId),
    index('whatsapp_ai_replies_open_idx')
      .on(t.status, t.createdAt)
      .where(sql`${t.status} in ('pending','working','sending')`),
    index('whatsapp_ai_replies_thread_idx').on(t.threadId, t.createdAt),
    index().on(t.userId),
    index('whatsapp_ai_replies_created_idx').on(t.createdAt),
    check('whatsapp_ai_replies_kind_valid', oneOf(t.kind, WA_AI_KINDS)),
    check('whatsapp_ai_replies_status_valid', oneOf(t.status, WA_AI_STATUSES)),
    check('whatsapp_ai_replies_outcome_valid', nullOrOneOf(t.outcome, WA_AI_OUTCOMES)),
    check('whatsapp_ai_replies_style_valid', nullOrOneOf(t.style, REPLY_STYLES)),
    check(
      'whatsapp_ai_replies_text_len',
      sql`(${t.question} is null or char_length(${t.question}) <= 4096) and (${t.reply} is null or char_length(${t.reply}) <= 4096)`,
    ),
    check('whatsapp_ai_replies_attempts_valid', sql`${t.attempts} >= 0`),
    check(
      'whatsapp_ai_replies_media_id_valid',
      sql`${t.mediaId} is null or ${t.mediaId} ~ '^[A-Za-z0-9_-]{1,128}$'`,
    ),
  ],
);

/**
 * WhatsApp numbers that replied "STOP NOTIFICATIONS" (founder 2026-12-15, migration 0165). Only a KEYED index of the number is
 * kept (HMAC with the data index key, `repo/optout-key.ts`; never the number, no name, no text; an unkeyed hash of an Indian
 * mobile number could be reversed by trying every number). Written and cleared together with an account's
 * `notification_preferences` row (channel `whatsapp`, category `transactional`) for its own verified number, and alone for
 * a number with no account. `queueWhatsApp` and the dispatcher check it (`off`) as well as the account preference; an account that
 * gets this number starts with the switch off. A "START NOTIFICATIONS" sets `off` false (the row stays, with its time). RLS deny-all (worker and API only).
 */
export const whatsappOptouts = pgTable(
  'whatsapp_optouts',
  {
    /** Keyed index of the number (`blindIndex(digits, keyring, 'whatsapp_optout')`, base64url): never the number itself. */
    numberIndex: text().primaryKey(),
    /** True = no WhatsApp updates; false = switched back on (kept, with its time, so a late older message cannot undo it). */
    off: boolean().notNull(),
    /** When the choice was made (Meta's message time capped at the server clock): a choice applies only if newer; equal: off wins. */
    decidedAt: ts().notNull(),
    /**
     * No more offers or invites to this number since then (2026-12-25, migration 0183): a bare "STOP", or WhatsApp's own switch for
     * marketing messages. Updates go on (`off` decides about those). Only a marketing consent given later lifts it.
     */
    marketingOffAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [check('whatsapp_optouts_index_valid', sql`${t.numberIndex} ~ '^[A-Za-z0-9_-]{43}$'`)],
);
