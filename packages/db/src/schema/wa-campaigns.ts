/**
 * WhatsApp campaigns sent in batches (founder 2026-12-25; spec 10 "Campaigns"; migration 0183). Written only by `repo/wa-campaigns.ts`,
 * `repo/wa-campaign-batches.ts` and `repo/wa-campaign-list.ts`; RLS deny-all (API, worker and the import command only).
 *
 * - `wa_campaigns`: one message to one audience. `status` moves only through `waCampaignMachine`, as conditional updates on `version`.
 * - `wa_campaign_recipients`: one row per number, the phone being the only personal field (no name: the message cannot use one). The rows
 *   of an imported list are deleted some days after the end (`list_deleted_at`); their counts stay in `final_counts`.
 * - `wa_campaign_reached`: whom a deleted list had written to, as a keyed index of the number (never the number), so that nobody gets the
 *   same message from a later list. Deleted after a year.
 * - `wa_campaign_events`: what happened, append-only, codes and counts.
 */
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  CAMPAIGN_AUDIENCES,
  CAMPAIGN_BATCH_MAX,
  CAMPAIGN_BATCH_MIN,
  CAMPAIGN_CONSENT_BASES,
  CAMPAIGN_EVENT_KINDS,
  CAMPAIGN_HOLDS,
  CAMPAIGN_REASONS,
  CAMPAIGN_STATUSES,
  RECIPIENT_STATUSES,
} from '@mechdost/shared/whatsapp-campaign';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { users } from './identity';
import { notificationOutbox } from './platform';
import { nullOrOneOf, oneOf } from './ustaad-common';

export const waCampaigns = pgTable(
  'wa_campaigns',
  {
    id: id(),
    /** What the import command names it by. */
    key: text().notNull().unique('wa_campaigns_key_uq'),
    title: text().notNull(),
    /** A catalogue key with a `campaign` mark (`packages/shared/src/whatsapp.ts`). */
    templateKey: text().notNull(),
    /** `CampaignTemplate.once` of that message: nobody gets two messages of one group. */
    onceGroup: text().notNull(),
    /** Values of the message that are the same for everybody (codes and numbers, at most 60 characters each). */
    templateValues: jsonb()
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    audience: text().notNull(),
    consentBasis: text().notNull(),
    consentNote: text().notNull(),
    /** Language of an imported list; customers get their own. */
    language: text().notNull(),
    /** The tags of the message's button, as the Links report reads them ('' = the tag is not there). */
    linkSource: text().notNull(),
    linkMedium: text().notNull(),
    linkCampaign: text().notNull(),
    linkContent: text().notNull(),
    batchSize: integer().notNull(),
    windowFromHour: smallint().notNull(),
    windowToHour: smallint().notNull(),
    skipDates: date({ mode: 'string' })
      .array()
      .notNull()
      .default(sql`'{}'::date[]`),
    status: text().notNull().default('draft'),
    /** Why it is paused or ended (code), and the code behind it, for example `meta_131048`. */
    reason: text(),
    reasonCode: text(),
    /** Batches queued so far; the first is the pilot. */
    batches: integer().notNull().default(0),
    lastBatchAt: ts(),
    /** Failures of batches up to this one were looked at by the person who resumed: they do not pause it again. */
    resumedAfterBatch: integer().notNull().default(0),
    /** Why no batch went out although it was time: no room under Meta's daily limit, or Meta did not say its limit and our rating. */
    held: text(),
    /** People a day Meta allowed our number at the last look (`NO_DAILY_LIMIT` = no limit); null = never asked. */
    tierLimit: integer(),
    /** Tests an owner sent to themselves; the number is in the key of each message. */
    tests: integer().notNull().default(0),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    startedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    startedAt: ts(),
    endedAt: ts(),
    listDeletedAt: ts(),
    finalCounts: jsonb().$type<Record<string, number>>(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('wa_campaigns_key_format', sql`${t.key} ~ '^[a-z0-9][a-z0-9-]{2,39}$'`),
    check('wa_campaigns_title_length', sql`char_length(${t.title}) between 3 and 80`),
    check('wa_campaigns_note_length', sql`char_length(${t.consentNote}) between 5 and 300`),
    check('wa_campaigns_status_valid', oneOf(t.status, CAMPAIGN_STATUSES)),
    check('wa_campaigns_audience_valid', oneOf(t.audience, CAMPAIGN_AUDIENCES)),
    check('wa_campaigns_consent_valid', oneOf(t.consentBasis, CAMPAIGN_CONSENT_BASES)),
    // Our own consent record is the basis for accounts, and only for them.
    check(
      'wa_campaigns_consent_fits',
      sql`(${t.audience} = 'consenting_customers') = (${t.consentBasis} = 'marketing_consent')`,
    ),
    check('wa_campaigns_language_valid', sql`${t.language} in ('en','hi')`),
    check(
      'wa_campaigns_batch_range',
      sql`${t.batchSize} between ${sql.raw(String(CAMPAIGN_BATCH_MIN))} and ${sql.raw(String(CAMPAIGN_BATCH_MAX))}`,
    ),
    // Inside the day: the quiet hours are 21:00 to 09:00.
    check(
      'wa_campaigns_window_range',
      sql`${t.windowFromHour} >= 9 and ${t.windowToHour} <= 21 and ${t.windowFromHour} < ${t.windowToHour}`,
    ),
    check('wa_campaigns_skip_dates', sql`cardinality(${t.skipDates}) <= 31`),
    check('wa_campaigns_once_format', sql`${t.onceGroup} ~ '^[a-z][a-z0-9_]{2,39}$'`),
    check('wa_campaigns_held_valid', nullOrOneOf(t.held, CAMPAIGN_HOLDS)),
    check('wa_campaigns_counters', sql`${t.tests} >= 0 and (${t.tierLimit} is null or ${t.tierLimit} > 0)`),
    check('wa_campaigns_reason_valid', nullOrOneOf(t.reason, CAMPAIGN_REASONS)),
    check(
      'wa_campaigns_reason_given',
      sql`${t.status} not in ('paused','stopped') or ${t.reason} is not null`,
    ),
    check(
      'wa_campaigns_reason_code_format',
      sql`${t.reasonCode} is null or ${t.reasonCode} ~ '^[a-z][A-Za-z0-9_]{1,47}$'`,
    ),
    check(
      'wa_campaigns_batches',
      sql`${t.batches} >= 0 and ${t.resumedAfterBatch} between 0 and ${t.batches}`,
    ),
    check(
      'wa_campaigns_started',
      sql`${t.status} not in ('sending','paused','done') or ${t.startedAt} is not null`,
    ),
    check('wa_campaigns_ended', sql`(${t.status} in ('done','stopped')) = (${t.endedAt} is not null)`),
    check(
      'wa_campaigns_list_deleted',
      sql`${t.listDeletedAt} is null or (${t.endedAt} is not null and ${t.finalCounts} is not null)`,
    ),
    index('wa_campaigns_status_idx').on(t.status, t.endedAt),
    index('wa_campaigns_created_idx').on(t.createdAt, t.id),
    index('wa_campaigns_created_by_idx').on(t.createdBy),
    index('wa_campaigns_started_by_idx').on(t.startedBy),
  ],
);

export const waCampaignRecipients = pgTable(
  'wa_campaign_recipients',
  {
    id: id(),
    campaignId: uuid()
      .notNull()
      .references(() => waCampaigns.id, { onDelete: 'cascade' }),
    /** E.164. The only personal field. */
    phone: text().notNull(),
    /** The account behind the number: always for customers, for an imported number once it signed up. */
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    language: text().notNull(),
    status: text().notNull().default('pending'),
    /** Why it failed, was left out or stopped: `meta_131026`, `replied_stop`, `has_account` … */
    reason: text(),
    batchNo: integer(),
    outboxId: uuid().references(() => notificationOutbox.id, { onDelete: 'set null' }),
    queuedAt: ts(),
    sentAt: ts(),
    deliveredAt: ts(),
    readAt: ts(),
    failedAt: ts(),
    optedOutAt: ts(),
    /** Who imported the list or had it made. */
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('wa_campaign_recipients_phone_format', sql`${t.phone} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check('wa_campaign_recipients_language_valid', sql`${t.language} in ('en','hi')`),
    check('wa_campaign_recipients_status_valid', oneOf(t.status, RECIPIENT_STATUSES)),
    check(
      'wa_campaign_recipients_reason_format',
      sql`${t.reason} is null or ${t.reason} ~ '^[a-z][A-Za-z0-9_]{1,47}$'`,
    ),
    check(
      'wa_campaign_recipients_explained',
      sql`${t.status} not in ('failed','opted_out','skipped') or ${t.reason} is not null`,
    ),
    // Still to go: in no batch and with no message, so a second message can only follow from a row that says so.
    check(
      'wa_campaign_recipients_pending_clean',
      sql`${t.status} <> 'pending' or (${t.batchNo} is null and ${t.outboxId} is null and ${t.queuedAt} is null and ${t.sentAt} is null)`,
    ),
    /** Nobody is on a campaign twice. */
    uniqueIndex('wa_campaign_recipients_once_uq').on(t.campaignId, t.phone),
    index('wa_campaign_recipients_next_idx').on(t.campaignId, t.status, t.id),
    index('wa_campaign_recipients_batch_idx')
      .on(t.campaignId, t.batchNo)
      .where(sql`${t.batchNo} is not null`),
    index('wa_campaign_recipients_phone_idx').on(t.phone),
    index('wa_campaign_recipients_user_idx')
      .on(t.userId)
      .where(sql`${t.userId} is not null`),
    index('wa_campaign_recipients_created_by_idx')
      .on(t.createdBy)
      .where(sql`${t.createdBy} is not null`),
    uniqueIndex('wa_campaign_recipients_outbox_uq')
      .on(t.outboxId)
      .where(sql`${t.outboxId} is not null`),
  ],
);

export const waCampaignReached = pgTable(
  'wa_campaign_reached',
  {
    onceGroup: text().notNull(),
    /** `numberIndex(phone, 'wa_campaign')`: another purpose than the opt-out list, so the two cannot be laid side by side. */
    numberIndex: text().notNull(),
    /**
     * The person on a list whose message this stands for. Only with it can the entry be taken back, when the message certainly never went
     * out; it is empty once the list is deleted.
     */
    recipientId: uuid().references(() => waCampaignRecipients.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    check('wa_campaign_reached_once_format', sql`${t.onceGroup} ~ '^[a-z][a-z0-9_]{2,39}$'`),
    uniqueIndex('wa_campaign_reached_recipient_uq')
      .on(t.recipientId)
      .where(sql`${t.recipientId} is not null`),
    primaryKey({ name: 'wa_campaign_reached_pk', columns: [t.onceGroup, t.numberIndex] }),
    check('wa_campaign_reached_index_format', sql`${t.numberIndex} ~ '^[A-Za-z0-9_-]{43}$'`),
    index('wa_campaign_reached_created_idx').on(t.createdAt),
  ],
);

export const waCampaignEvents = pgTable(
  'wa_campaign_events',
  {
    id: id(),
    campaignId: uuid()
      .notNull()
      .references(() => waCampaigns.id, { onDelete: 'restrict' }),
    kind: text().notNull(),
    fromStatus: text(),
    toStatus: text(),
    reason: text(),
    code: text(),
    batchNo: integer(),
    count: integer(),
    /** Null = the system. No foreign key: history keeps the id (like `product_boost_events`). */
    actorUserId: uuid(),
    createdAt: createdAt(),
  },
  (t) => [
    check('wa_campaign_events_kind_valid', oneOf(t.kind, CAMPAIGN_EVENT_KINDS)),
    check('wa_campaign_events_from_valid', nullOrOneOf(t.fromStatus, CAMPAIGN_STATUSES)),
    check('wa_campaign_events_to_valid', nullOrOneOf(t.toStatus, CAMPAIGN_STATUSES)),
    check('wa_campaign_events_reason_valid', nullOrOneOf(t.reason, CAMPAIGN_REASONS)),
    check(
      'wa_campaign_events_code_format',
      sql`${t.code} is null or ${t.code} ~ '^[a-z][A-Za-z0-9_]{1,47}$'`,
    ),
    check('wa_campaign_events_count', sql`${t.count} is null or ${t.count} >= 0`),
    index('wa_campaign_events_campaign_idx').on(t.campaignId, t.createdAt, t.id),
  ],
);
