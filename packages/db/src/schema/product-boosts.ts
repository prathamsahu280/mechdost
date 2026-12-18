/**
 * Product ranking boosts (founder 2026-12-18, spec 02 "Boosts and Sponsored"; migration 0169). Staff lift or pin a product
 * for a period, in one city or all (`city_id` null). A PAID placement is `sponsored` (and has the reason code `sponsored`):
 * the customer sees a "Sponsored" tag on it. Written only by `repo/product-boosts.ts`; RLS deny-all (API only). Removing
 * a boost is soft (`deleted_at`). `product_boost_events` is the append-only history (no foreign keys, like `audit_log`).
 */
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import {
  BOOST_EVENT_KINDS,
  BOOST_KINDS,
  BOOST_NOTE_MAX,
  BOOST_REASONS,
  BOOST_SPONSOR_NOTE_MAX,
  BOOST_WEIGHT_MAX,
  BOOST_WEIGHT_MIN,
} from '@mechdost/shared/product-boost-limits';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { cities } from './geography';
import { users } from './identity';
import { products } from './catalogue';

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(','));

export const productBoosts = pgTable(
  'product_boosts',
  {
    id: id(),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    cityId: uuid().references(() => cities.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    weight: integer().notNull(),
    sponsored: boolean().notNull().default(false),
    sponsorNote: text(),
    startsAt: ts().notNull(),
    endsAt: ts().notNull(),
    reasonCode: text().notNull(),
    note: text(),
    deletedAt: ts(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('product_boosts_kind_valid', sql`${t.kind} in (${inList(BOOST_KINDS)})`),
    check(
      'product_boosts_weight_range',
      sql`${t.weight} between ${sql.raw(String(BOOST_WEIGHT_MIN))} and ${sql.raw(String(BOOST_WEIGHT_MAX))}`,
    ),
    check('product_boosts_reason_valid', sql`${t.reasonCode} in (${inList(BOOST_REASONS)})`),
    check('product_boosts_window_valid', sql`${t.endsAt} > ${t.startsAt}`),
    check('product_boosts_sponsored_reason', sql`${t.sponsored} = (${t.reasonCode} = 'sponsored')`),
    check('product_boosts_sponsor_note_needed', sql`not ${t.sponsored} or ${t.sponsorNote} is not null`),
    check(
      'product_boosts_sponsor_note_len',
      sql`${t.sponsorNote} is null or char_length(${t.sponsorNote}) between 2 and ${sql.raw(String(BOOST_SPONSOR_NOTE_MAX))}`,
    ),
    check(
      'product_boosts_note_len',
      sql`${t.note} is null or char_length(${t.note}) between 1 and ${sql.raw(String(BOOST_NOTE_MAX))}`,
    ),
    check(
      'product_boosts_pin_weight',
      sql`${t.kind} <> 'pin' or ${t.weight} = ${sql.raw(String(BOOST_WEIGHT_MAX))}`,
    ),
    index('product_boosts_city_ends_idx')
      .on(t.cityId, t.endsAt)
      .where(sql`${t.deletedAt} is null`),
    index('product_boosts_product_idx')
      .on(t.productId, t.endsAt)
      .where(sql`${t.deletedAt} is null`),
    index('product_boosts_created_by_idx').on(t.createdBy),
  ],
);

export const productBoostEvents = pgTable(
  'product_boost_events',
  {
    id: id(),
    // No foreign keys on purpose: append-only (UPDATE and DELETE refused), ids stay as history (hard rule 16).
    boostId: uuid().notNull(),
    productId: uuid().notNull(),
    actorUserId: uuid(),
    kind: text().notNull(),
    props: jsonb()
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    check('product_boost_events_kind_valid', sql`${t.kind} in (${inList(BOOST_EVENT_KINDS)})`),
    index('product_boost_events_boost_idx').on(t.boostId, t.createdAt),
    index('product_boost_events_actor_idx').on(t.actorUserId),
  ],
);
