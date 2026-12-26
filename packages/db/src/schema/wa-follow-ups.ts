/**
 * Follow-ups inside WhatsApp's free 24 hour window (founder 2026-12-27; spec 18 "Follow-ups"; migration 0187). API and
 * worker only (RLS deny-all). The phone is operational data like `whatsapp_ai_threads.phone`: never logged, never sent to
 * analytics, never in a link.
 */
import { sql } from 'drizzle-orm';
import { check, index, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { WA_FOLLOW_UP_REASONS, WA_FOLLOW_UP_TOPICS } from '@mechdost/shared/wa-follow-up';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { nullOrOneOf, oneOf } from './ustaad-common';
import { whatsappAiThreads } from './whatsapp-ai';

const FOLLOW_UP_STATUSES = ['claimed', 'sending', 'sent', 'skipped', 'failed'] as const;

/** One row per follow-up slot that was taken: the unique key is what lets only one worker have it. */
export const waFollowUps = pgTable(
  'wa_follow_ups',
  {
    id: id(),
    threadId: uuid()
      .notNull()
      .references(() => whatsappAiThreads.id, { onDelete: 'cascade' }),
    phone: text().notNull(),
    /** The person's last message when the slot was taken: a newer one starts a new cycle. */
    cycleAt: ts().notNull(),
    number: smallint().notNull(),
    status: text().notNull().default('claimed'),
    reason: text(),
    topic: text(),
    /** What was sent, for the assistant's context: cleared after 2 days like the other WhatsApp texts. */
    body: text(),
    providerId: text(),
    /** The worker's clock (the database's own time is `created_at`): the limits count from here. */
    claimedAt: ts().notNull(),
    sentAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('wa_follow_ups_slot_uq').on(t.threadId, t.cycleAt, t.number),
    index('wa_follow_ups_phone_idx').on(t.phone, t.claimedAt),
    index('wa_follow_ups_sent_idx').on(t.sentAt),
    index('wa_follow_ups_claimed_idx').on(t.claimedAt),
    check('wa_follow_ups_number_valid', sql`${t.number} in (1, 2)`),
    check('wa_follow_ups_status_valid', oneOf(t.status, FOLLOW_UP_STATUSES)),
    check('wa_follow_ups_reason_valid', nullOrOneOf(t.reason, WA_FOLLOW_UP_REASONS)),
    check('wa_follow_ups_topic_valid', nullOrOneOf(t.topic, WA_FOLLOW_UP_TOPICS)),
    check('wa_follow_ups_body_len', sql`${t.body} is null or char_length(${t.body}) <= 4096`),
  ],
);

/** The random code in a link we sent, and when the person's own browser first opened it. */
export const waLinkCodes = pgTable(
  'wa_link_codes',
  {
    code: text().primaryKey(),
    phone: text().notNull(),
    /** `join` = the mechanic form, `part` = a product page. */
    purpose: text().notNull(),
    expiresAt: ts().notNull(),
    issuedAt: ts().notNull(),
    firstOpenedAt: ts(),
    landingPath: text(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('wa_link_codes_phone_idx').on(t.phone, t.issuedAt),
    index('wa_link_codes_expires_idx').on(t.expiresAt),
    check('wa_link_codes_code_valid', sql`${t.code} ~ '^[A-Za-z0-9_-]{22}$'`),
    check('wa_link_codes_purpose_valid', oneOf(t.purpose, ['join', 'part'])),
    check('wa_link_codes_path_len', sql`${t.landingPath} is null or char_length(${t.landingPath}) <= 200`),
  ],
);

/** The last product the assistant showed in a thread: what a part follow-up is about. */
export const waShownProducts = pgTable('wa_shown_products', {
  threadId: uuid()
    .primaryKey()
    .references(() => whatsappAiThreads.id, { onDelete: 'cascade' }),
  productSlug: text().notNull(),
  shownAt: ts().notNull(),
  version: version(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
