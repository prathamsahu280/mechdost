/**
 * Mechanic network analytics (founder 2026-12-02; spec 23 § 21-AN; migration 0140).
 *
 * - `ustaad_member_active_days`: one row per member per IST day they used the network. Written by the existing
 *   last-active touch (at most one write a minute per member, same statement, no extra request); the source of
 *   DAU/WAU/MAU and retention. Append-only in practice (insert … on conflict do nothing); purged with the member.
 * - `ustaad_analytics_daily`: one row per IST day × city × metric × dimension value, written only by the nightly worker
 *   job (`rollupUstaadAnalyticsDay`), read only by `GET /v1/admin/ustaad/analytics`. City-scoped so a city manager or
 *   community manager sees their city only (the site-wide `analytics_daily` has no city).
 */
import { sql } from 'drizzle-orm';
import { bigint, check, date, index, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { USTAAD_ANALYTICS_DIMS } from '@mechdost/shared/ustaad/network-analytics';
import { createdAt, updatedAt, version } from './_common';
import { cities } from './geography';
import { oneOf } from './ustaad-common';
import { ustaadMembers } from './ustaad-members';

export const ustaadMemberActiveDays = pgTable(
  'ustaad_member_active_days',
  {
    day: date({ mode: 'string' }).notNull(),
    memberId: uuid()
      .notNull()
      .references(() => ustaadMembers.id, { onDelete: 'cascade' }),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.memberId] }),
    // The rollup counts one city's members over a day range; retention looks a member up by id.
    index().on(t.cityId, t.day),
    index().on(t.memberId, t.day),
  ],
);

export const ustaadAnalyticsDaily = pgTable(
  'ustaad_analytics_daily',
  {
    day: date({ mode: 'string' }).notNull(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'cascade' }),
    metric: text().notNull(),
    dim: text().notNull().default('all'),
    dimValue: text().notNull().default('all'),
    value: bigint({ mode: 'number' }).notNull(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The admin reads a day range of every metric: the primary key leads with the day.
    primaryKey({ columns: [t.day, t.cityId, t.metric, t.dim, t.dimValue] }),
    index().on(t.cityId, t.day),
    check('ustaad_analytics_daily_dim_valid', oneOf(t.dim, USTAAD_ANALYTICS_DIMS)),
    check('ustaad_analytics_daily_value_nonneg', sql`${t.value} >= 0`),
    check('ustaad_analytics_daily_metric_format', sql`${t.metric} ~ '^[a-z][a-z0-9_]{0,47}$'`),
    check('ustaad_analytics_daily_dim_value_len', sql`char_length(${t.dimValue}) between 1 and 64`),
  ],
);
