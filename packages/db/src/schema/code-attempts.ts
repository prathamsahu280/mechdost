/**
 * Who asked for a sign-in code and how far they got (founder 2026-12-24, migration 0182, spec 01 "Who asked for a code"). One open
 * row per number and kind; the browser's reports update it, our own sign-in finishes it. The numbers of people who never finish
 * are personal data: a row keeps its number only until its owner is signed in (then the account has it), and no row outlives
 * `CODE_ATTEMPT_KEEP_DAYS`. Written only by `repo/code-attempts.ts`; read by staff with `signups:follow_up` through the API only.
 */
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import {
  CODE_ATTEMPT_FAIL_PATTERN,
  CODE_ATTEMPT_KINDS,
  CODE_ATTEMPT_MARKS,
  CODE_ATTEMPT_NOTES,
  CODE_ATTEMPT_STATES,
} from '@mechdost/shared/code-attempts';
import { DEVICE_KINDS } from '@mechdost/shared/devices';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { users } from './identity';
import { nullOrOneOf, oneOf } from './ustaad-common';

export const authCodeAttempts = pgTable(
  'auth_code_attempts',
  {
    id: id(),
    /** E.164 Indian mobile. Null once its owner is signed in: the account has it. */
    phone: text(),
    kind: text().notNull(),
    /** The furthest step known (`codeAttemptMachine`). */
    status: text().notNull(),
    /** Later reports for this number and kind belong here. Closed by the sign-in, or by a request after the window. */
    open: boolean().notNull().default(true),
    language: text().notNull(),
    deviceKind: text().notNull(),
    /** Codes asked for, and codes typed that were refused. */
    requestCount: integer().notNull().default(1),
    wrongCodeCount: integer().notNull().default(0),
    /** The last failure: at which step, and Google's or the browser's code (never a text). */
    failStep: text(),
    failCode: text(),
    /** The first request; every other time is the latest of its kind. */
    requestedAt: ts().notNull().defaultNow(),
    sentAt: ts(),
    sendFailedAt: ts(),
    confirmFailedAt: ts(),
    confirmedAt: ts(),
    finishedAt: ts(),
    lastEventAt: ts().notNull().defaultNow(),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    /** Staff follow-up. `markVersion` guards it: `version` also moves with every report of the browser. */
    mark: text(),
    markNote: text(),
    markedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    markedAt: ts(),
    markVersion: integer().notNull().default(0),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('auth_code_attempts_open_uq')
      .on(t.phone, t.kind)
      .where(sql`${t.open}`),
    // One number's rows in order of time (uuid v7; read backwards): the sign-in that finishes them, and "a newer attempt exists" in the staff list.
    index('auth_code_attempts_phone_idx')
      .on(t.phone, t.id)
      .where(sql`${t.phone} is not null`),
    index('auth_code_attempts_unfinished_idx')
      .on(t.id)
      .where(sql`${t.kind} = 'signup' and ${t.phone} is not null`),
    index('auth_code_attempts_requested_idx').on(t.requestedAt),
    index('auth_code_attempts_user_idx').on(t.userId),
    index('auth_code_attempts_marked_by_idx').on(t.markedBy),
    check('auth_code_attempts_phone_format', sql`${t.phone} is null or ${t.phone} ~ '^\\+91[6-9][0-9]{9}$'`),
    check('auth_code_attempts_kind_valid', oneOf(t.kind, CODE_ATTEMPT_KINDS)),
    check('auth_code_attempts_status_valid', oneOf(t.status, CODE_ATTEMPT_STATES)),
    check('auth_code_attempts_language_valid', oneOf(t.language, ['en', 'hi'])),
    check('auth_code_attempts_device_kind_valid', oneOf(t.deviceKind, DEVICE_KINDS)),
    check('auth_code_attempts_counts', sql`${t.requestCount} >= 1 and ${t.wrongCodeCount} >= 0`),
    check('auth_code_attempts_fail_step_valid', nullOrOneOf(t.failStep, ['send', 'confirm'])),
    check(
      'auth_code_attempts_fail_code_format',
      sql`${t.failCode} is null or ${t.failCode} ~ ${sql.raw(`'${CODE_ATTEMPT_FAIL_PATTERN}'`)}`,
    ),
    check('auth_code_attempts_fail_pair', sql`(${t.failCode} is null) = (${t.failStep} is null)`),
    check('auth_code_attempts_someone', sql`${t.phone} is not null or ${t.userId} is not null`),
    check('auth_code_attempts_open_has_phone', sql`not ${t.open} or ${t.phone} is not null`),
    check(
      'auth_code_attempts_finished_complete',
      sql`(${t.status} = 'finished') = (${t.finishedAt} is not null) and (${t.status} <> 'finished' or ${t.phone} is null)`,
    ),
    check('auth_code_attempts_mark_valid', nullOrOneOf(t.mark, CODE_ATTEMPT_MARKS)),
    check('auth_code_attempts_mark_note_valid', nullOrOneOf(t.markNote, CODE_ATTEMPT_NOTES)),
    check(
      'auth_code_attempts_mark_complete',
      sql`(${t.mark} is null) = (${t.markNote} is null) and (${t.mark} is null) = (${t.markedAt} is null) and ${t.markVersion} >= 0`,
    ),
  ],
);
