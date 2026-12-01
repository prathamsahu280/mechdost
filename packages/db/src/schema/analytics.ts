import { sql } from 'drizzle-orm';
import { bigint, check, date, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { GROWTH_DIMS, GROWTH_GRANULARITIES } from '@mechdost/shared/growth';
import { createdAt, updatedAt, version } from './_common';

const inList = (values: readonly string[]) => sql.raw(`(${values.map((v) => `'${v}'`).join(', ')})`);

/**
 * Growth analytics roll-up (founder 2026-12-01, migration 0135; `docs/research/startup-analytics.md`). One row per IST
 * period start × metric × dimension value, written only by the nightly worker job (`rollupGrowthDay`), read only by
 * `GET /v1/admin/analytics/growth`. Small (≈ 400 rows a day), so the admin never aggregates raw `events`.
 * `period` = day | week (row on the Monday) | month (row on the 1st). Metric keys: `GROWTH_METRICS`.
 */
export const analyticsDaily = pgTable(
  'analytics_daily',
  {
    period: text().notNull(),
    day: date({ mode: 'string' }).notNull(),
    metric: text().notNull(),
    dim: text().notNull().default('all'),
    dimValue: text().notNull().default('all'),
    value: bigint({ mode: 'number' }).notNull(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The admin reads a day range of a few metrics: the primary key leads with (period, day).
    primaryKey({ columns: [t.period, t.day, t.metric, t.dim, t.dimValue] }),
    check('analytics_daily_period_valid', sql`${t.period} in ${inList(GROWTH_GRANULARITIES)}`),
    check('analytics_daily_dim_valid', sql`${t.dim} in ${inList(GROWTH_DIMS)}`),
    check('analytics_daily_value_nonneg', sql`${t.value} >= 0`),
    check('analytics_daily_metric_format', sql`${t.metric} ~ '^[a-z][a-z0-9_]{0,47}$'`),
  ],
);
