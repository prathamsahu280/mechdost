/**
 * Ranking v2 (founder 2026-12-18; spec 02 "Ranking v2"; migration 0168). `product_popularity`: one row per product and
 * city, recomputed hourly by `refreshProductPopularity` (worker). `score` is the 0..1 popularity inside the city (null =
 * only reviews, no activity); no row = no history (the ranking uses a neutral prior). Never written by a request.
 */
import { sql } from 'drizzle-orm';
import { check, doublePrecision, index, integer, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core';
import { ts } from './_common';
import { products } from './catalogue';
import { cities } from './geography';

export const productPopularity = pgTable(
  'product_popularity',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'cascade' }),
    score: doublePrecision(),
    orders30d: integer('orders_30d').notNull().default(0),
    carts30d: integer('carts_30d').notNull().default(0),
    views30d: integer('views_30d').notNull().default(0),
    /** Approved-review average (1..5) of the product for this city's purchases; null = none. */
    ratingAvg: doublePrecision(),
    ratingCount: integer().notNull().default(0),
    computedAt: ts().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.cityId] }),
    index('product_popularity_city_id_idx').on(t.cityId),
    check('product_popularity_score_range', sql`${t.score} is null or (${t.score} >= 0 and ${t.score} <= 1)`),
    check(
      'product_popularity_counts_valid',
      sql`${t.orders30d} >= 0 and ${t.carts30d} >= 0 and ${t.views30d} >= 0 and ${t.ratingCount} >= 0`,
    ),
    check(
      'product_popularity_rating_range',
      sql`${t.ratingAvg} is null or (${t.ratingAvg} >= 1 and ${t.ratingAvg} <= 5)`,
    ),
  ],
);
