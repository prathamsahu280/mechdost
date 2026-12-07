/**
 * Area leaderboard and Ustaad of the Month (founder 2026-12-08; spec 23 § 9.7, § 9.8; migration
 * `ustaad_leaderboard_month`).
 *
 * `ustaad_hunar_monthly` is a roll-up of the append-only Hunar (Izzat) ledger per member and IST month, kept by an
 * `AFTER INSERT` trigger on `ustaad_izzat_ledger` (one `INSERT … ON CONFLICT DO UPDATE points = points + delta`, no
 * read-then-write); reversals land in the month they are written. Never edited by the application.
 *
 * `ustaad_month_awards`: one winner per city and month (unique index), the Coins entry, the appreciation post and the
 * winner's public-name answer. Picked through `pickUstaadOfMonth` only (audited, conditional updates on `version`).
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
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { MONTH_PUBLIC_CONSENT } from '@mechdost/shared/ustaad/recognition';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { cities } from './geography';
import { users } from './identity';
import { coinLedger } from './loyalty';
import { ustaadPosts } from './ustaad-content';
import { ustaadMembers } from './ustaad-members';
import { oneOf } from './ustaad-common';

export const ustaadHunarMonthly = pgTable(
  'ustaad_hunar_monthly',
  {
    memberId: uuid()
      .notNull()
      .references(() => ustaadMembers.id, { onDelete: 'cascade' }),
    /** First day of the IST month. */
    month: date({ mode: 'string' }).notNull(),
    /** The city the points were earned in (security review 2026-12-08: each city's board counts only its own). */
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    points: integer().notNull().default(0),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.month, t.cityId] }),
    // The monthly board: one city and month, highest first.
    index('ustaad_hunar_monthly_board_idx').on(t.cityId, t.month, t.points.desc(), t.memberId),
    index().on(t.month),
    check('ustaad_hunar_monthly_first_day', sql`extract(day from ${t.month}) = 1`),
  ],
);

export const ustaadMonthAwards = pgTable(
  'ustaad_month_awards',
  {
    id: id(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    /** First day of the IST month. */
    month: date({ mode: 'string' }).notNull(),
    memberId: uuid()
      .notNull()
      .references(() => ustaadMembers.id, { onDelete: 'restrict' }),
    /** MechDost Coins granted (discount only, spec 20); 0 = badge and post only. */
    coins: integer().notNull(),
    coinEntryId: uuid().references(() => coinLedger.id, { onDelete: 'restrict' }),
    postId: uuid().references(() => ustaadPosts.id, { onDelete: 'set null' }),
    /** The winner's answer to "may MechDost show your name and photo" (DPDP purpose `ustaad_public_recognition`). */
    publicConsent: text().notNull().default('asked'),
    consentAt: ts(),
    /** The shortlist numbers at pick time (`schema_version`, rank, hunar, bestAnswers, helpfulPct, activeDays). */
    snapshot: jsonb().notNull(),
    pickedBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    note: text(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('ustaad_month_awards_city_month_uq').on(t.cityId, t.month),
    // One member never wins two cities in one month (security review 2026-12-08).
    uniqueIndex('ustaad_month_awards_member_month_uq').on(t.memberId, t.month),
    index().on(t.month),
    index().on(t.pickedBy),
    index().on(t.coinEntryId),
    index().on(t.postId),
    check('ustaad_month_awards_first_day', sql`extract(day from ${t.month}) = 1`),
    check('ustaad_month_awards_coins', sql`${t.coins} between 0 and 5000`),
    check('ustaad_month_awards_consent_valid', oneOf(t.publicConsent, MONTH_PUBLIC_CONSENT)),
    check('ustaad_month_awards_note_len', sql`${t.note} is null or char_length(${t.note}) <= 200`),
    check('ustaad_month_awards_snapshot_typed', sql`${t.snapshot} ? 'schema_version'`),
  ],
);
