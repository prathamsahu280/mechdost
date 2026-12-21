/**
 * Cart reminders and price / back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts", migration 0173).
 * - `engagement_sends`: one row per message STEP sent to a person (a cart reminder step, a fired alert). Its unique `dedupe_key`
 *   makes a step send once (`<event>:<entity>:<step>`), and the weekly fatigue budget counts its rows. Append-only.
 * - `price_alert_subscriptions`: a signed-in customer's own request to be told when one pack gets cheaper or orderable again,
 *   in one city. Written only by `repo/price-alerts.ts`; the customer's consent (purpose `price_alerts`) is in `consents`.
 * Both are API/worker only (RLS deny-all).
 */
import { sql } from 'drizzle-orm';
import { check, index, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { ALERT_KINDS, ALERT_SOURCES, ALERT_STATUSES, ENGAGEMENT_KINDS } from '@mechdost/shared/engagement';
import { createdAt, id, paise, ts, updatedAt, version } from './_common';
import { productVariants } from './catalogue';
import { cities } from './geography';
import { users } from './identity';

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
