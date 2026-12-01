/**
 * Mechanic Network WhatsApp holds (founder 2026-12-01; spec 23 § 12, spec 10): the work queue behind the anti-spam
 * cooldown (`@mechdost/shared/ustaad/whatsapp-policy`). One row is a notice that is counted but not sent yet: a chatty
 * kind keeps ONE aggregate row per member (`subject_key = 'agg'`, `pending_count` grows while it waits; one message with
 * the count goes out when `release_at` passes), an urgent kind holds one row per decision (`subject_key` = the decision
 * id) until the quiet hours end. The row is deleted when it is sent or skipped; the record of what went out is the
 * outbox row (`notification_outbox`, which the policy reads for the cooldown and the daily cap) and the server event
 * `ustaad_whatsapp_decision`. The API and the worker are the only readers (RLS on, no grants).
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { USTAAD_WA_KINDS } from '@mechdost/shared/ustaad/whatsapp-policy';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { users } from './identity';
import { oneOf } from './ustaad-common';

export const ustaadWhatsappHolds = pgTable(
  'ustaad_whatsapp_holds',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    /** `agg` for a chatty kind; the decision id for an urgent kind (idempotent per decision). */
    subjectKey: text().notNull(),
    pendingCount: integer().notNull().default(1),
    firstEventAt: ts().notNull().defaultNow(),
    lastEventAt: ts().notNull().defaultNow(),
    /** Earliest time the worker looks at it again. */
    releaseAt: ts().notNull(),
    /** Word codes for the template variable (`reason` or `notice` code), never free text. */
    params: jsonb()
      .notNull()
      .default(sql`'{}'::jsonb`),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('ustaad_whatsapp_holds_subject_uq').on(t.userId, t.kind, t.subjectKey),
    index('ustaad_whatsapp_holds_release_idx').on(t.releaseAt),
    check('ustaad_whatsapp_holds_kind_valid', oneOf(t.kind, USTAAD_WA_KINDS)),
    check('ustaad_whatsapp_holds_count_positive', sql`${t.pendingCount} >= 1`),
  ],
);
