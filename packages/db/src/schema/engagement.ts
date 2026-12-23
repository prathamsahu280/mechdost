/**
 * Cart reminders and price / back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts", migration 0173).
 * - `engagement_sends`: one row per message STEP sent to a person (a cart reminder step, a fired alert). Its unique `dedupe_key`
 *   makes a step send once (`<event>:<entity>:<step>`), and the weekly fatigue budget counts its rows. Append-only.
 * - `price_alert_subscriptions`: a signed-in customer's own request to be told when one pack gets cheaper or orderable again,
 *   in one city. Written only by `repo/price-alerts.ts`; the customer's consent (purpose `price_alerts`) is in `consents`.
 * - `review_requests` (migration 0178, growth item 10): one row per delivered checkout or paid workshop booking that may be asked for
 *   a review; written in the transaction of the delivery or payment, so nothing older than the feature is ever asked.
 * All are API/worker only (RLS deny-all).
 */
import { sql } from 'drizzle-orm';
import { check, index, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { ALERT_KINDS, ALERT_SOURCES, ALERT_STATUSES, ENGAGEMENT_KINDS } from '@mechdost/shared/engagement';
import {
  REVIEW_REQUEST_CLOSE_REASONS,
  REVIEW_REQUEST_KINDS,
  REVIEW_REQUEST_STATES,
} from '@mechdost/shared/review-request';
import { REVIEW_REQUEST_SOURCES } from '@mechdost/shared/reviews';
import { createdAt, id, paise, ts, updatedAt, version } from './_common';
import { productVariants } from './catalogue';
import { cities } from './geography';
import { users } from './identity';
import { orderGroups } from './orders';
import { serviceRequests } from './services';

const list = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(','));

export const engagementSends = pgTable(
  'engagement_sends',
  {
    id: id(),
    dedupeKey: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    /** The cart or the alert request this step belongs to. */
    refId: uuid().notNull(),
    step: smallint().notNull().default(1),
    /** Where it went: `in_app`, `email`, `whatsapp` (push rides with `in_app`). */
    channels: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sentAt: createdAt(),
  },
  (t) => [
    check('engagement_sends_kind_valid', sql`${t.kind} in (${list(ENGAGEMENT_KINDS)})`),
    check('engagement_sends_step', sql`${t.step} between 1 and 2`),
    uniqueIndex('engagement_sends_dedupe_uq').on(t.dedupeKey),
    index('engagement_sends_user_idx').on(t.userId, t.sentAt.desc()),
    index('engagement_sends_ref_idx').on(t.refId),
  ],
);

export const priceAlertSubscriptions = pgTable(
  'price_alert_subscriptions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    variantId: uuid()
      .notNull()
      .references(() => productVariants.id, { onDelete: 'cascade' }),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    kind: text().notNull(),
    status: text().notNull().default('active'),
    /** The customer price (paise) when they asked; a price drop is measured against it. Null for back in stock. */
    basePricePaise: paise(),
    source: text().notNull().default('product_page'),
    /** The wording version of the consent shown when they asked (the consent row has the same). */
    noticeVersion: text().notNull(),
    expiresAt: ts().notNull(),
    firedAt: ts(),
    firedPricePaise: paise(),
    cancelledAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('price_alert_kind_valid', sql`${t.kind} in (${list(ALERT_KINDS)})`),
    check('price_alert_status_valid', sql`${t.status} in (${list(ALERT_STATUSES)})`),
    check('price_alert_source_valid', sql`${t.source} in (${list(ALERT_SOURCES)})`),
    check(
      'price_alert_base_price',
      sql`(${t.kind} = 'price_drop' and ${t.basePricePaise} is not null and ${t.basePricePaise} > 0) or (${t.kind} = 'back_in_stock' and ${t.basePricePaise} is null)`,
    ),
    check('price_alert_fired_amount', sql`${t.firedPricePaise} is null or ${t.firedPricePaise} >= 0`),
    uniqueIndex('price_alert_one_active_uq')
      .on(t.userId, t.variantId, t.cityId, t.kind)
      .where(sql`${t.status} = 'active'`),
    index('price_alert_active_idx')
      .on(t.kind, t.variantId)
      .where(sql`${t.status} = 'active'`),
    index('price_alert_subs_active_visit_idx')
      .on(t.updatedAt, t.id)
      .where(sql`${t.status} = 'active'`),
    index('price_alert_user_idx').on(t.userId, t.createdAt.desc()),
    index('price_alert_expiry_idx')
      .on(t.expiresAt)
      .where(sql`${t.status} = 'active'`),
  ],
);

export type PriceAlertRow = typeof priceAlertSubscriptions.$inferSelect;

/**
 * The review request of one order or booking (spec 10 "Review request"). `due_at` is when the worker looks at it next. The status moves
 * through `reviewRequestMachine` as conditional UPDATEs; the messages themselves are rows of `engagement_sends` (`ref_id` = this id).
 */
export const reviewRequests = pgTable(
  'review_requests',
  {
    id: id(),
    kind: text().notNull(),
    orderGroupId: uuid().references(() => orderGroups.id, { onDelete: 'restrict' }),
    serviceRequestId: uuid().references(() => serviceRequests.id, { onDelete: 'restrict' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    status: text().notNull().default('waiting'),
    /** When the last part was delivered, or the booking was paid. */
    completedAt: ts().notNull(),
    dueAt: ts().notNull(),
    /** The bell went; the email went (null: that step was never sent). */
    bellSentAt: ts(),
    emailSentAt: ts(),
    /** The person opened the form from the bell or the email (first time only). */
    openedAt: ts(),
    openedFrom: text(),
    closedAt: ts(),
    closeReason: text(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('review_requests_kind_valid', sql`${t.kind} in (${list(REVIEW_REQUEST_KINDS)})`),
    check(
      'review_requests_one_purchase',
      sql`(${t.kind} = 'order' and ${t.orderGroupId} is not null and ${t.serviceRequestId} is null) or (${t.kind} = 'service' and ${t.serviceRequestId} is not null and ${t.orderGroupId} is null)`,
    ),
    check('review_requests_status_valid', sql`${t.status} in (${list(REVIEW_REQUEST_STATES)})`),
    check(
      'review_requests_closed_explained',
      sql`(${t.status} = 'closed') = (${t.closedAt} is not null and ${t.closeReason} is not null)`,
    ),
    check(
      'review_requests_close_reason_valid',
      sql`${t.closeReason} is null or ${t.closeReason} in (${list(REVIEW_REQUEST_CLOSE_REASONS)})`,
    ),
    check(
      'review_requests_opened_from',
      sql`(${t.openedAt} is null) = (${t.openedFrom} is null) and (${t.openedFrom} is null or ${t.openedFrom} in (${list(REVIEW_REQUEST_SOURCES)}))`,
    ),
    // One request per checkout and per booking, whatever the application does.
    uniqueIndex('review_requests_order_uq')
      .on(t.orderGroupId)
      .where(sql`${t.orderGroupId} is not null`),
    uniqueIndex('review_requests_service_uq')
      .on(t.serviceRequestId)
      .where(sql`${t.serviceRequestId} is not null`),
    index('review_requests_due_idx')
      .on(t.dueAt, t.id)
      .where(sql`${t.status} in ('waiting','asked')`),
    index('review_requests_user_idx').on(t.userId),
    index('review_requests_city_idx').on(t.cityId),
  ],
);
