/**
 * Staff WhatsApp actions (founder 2026-12-10; migration 0157): the one-time tokens behind the Approve / Route buttons in
 * the staff alerts, and the append-only log of every tap. A token is issued when the alert is queued (one row per alert and
 * staff member), bound to that staff member, one entity at the version the alert showed, and an expiry. A tap claims it with
 * one conditional UPDATE (`issued` to `used`), so two taps (or a Meta retry) act once. Written only by
 * `repo/staff-wa-actions.ts`; RLS deny-all (API only). Codes come from `@mechdost/shared/staff-wa` (hard rule 16).
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import {
  STAFF_WA_ACTIONS,
  STAFF_WA_ACTION_STATUSES,
  STAFF_WA_EVENT_KINDS,
  STAFF_WA_RESULTS,
} from '@mechdost/shared/staff-wa';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { users } from './identity';
import { shops } from './catalogue';

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(','));

export const staffWhatsappActions = pgTable(
  'staff_whatsapp_actions',
  {
    id: id(),
    /** Random, unguessable, unique: the token carries it and the tap claims it. */
    nonce: text().notNull(),
    staffId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    action: text().notNull(),
    /** The partner application id (approve) or the order id (route). */
    entityId: uuid().notNull(),
    /** The version the alert showed; a tap on a changed entity is refused as `changed`. */
    entityVersion: integer().notNull(),
    /** Route only: the shop the alert suggested; null when no shop was eligible (the tap then says: open View). */
    shopId: uuid().references(() => shops.id, { onDelete: 'cascade' }),
    status: text().notNull().default('issued'),
    expiresAt: ts().notNull(),
    usedAt: ts(),
    /** The outcome code of the tap that claimed it (`StaffWaResult`). */
    resultCode: text(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('staff_whatsapp_actions_nonce_uq').on(t.nonce),
    check('staff_whatsapp_actions_action_valid', sql`${t.action} in (${inList(STAFF_WA_ACTIONS)})`),
    check('staff_whatsapp_actions_status_valid', sql`${t.status} in (${inList(STAFF_WA_ACTION_STATUSES)})`),
    check(
      'staff_whatsapp_actions_result_valid',
      sql`${t.resultCode} is null or ${t.resultCode} in (${inList(STAFF_WA_RESULTS)})`,
    ),
    check('staff_whatsapp_actions_used_has_time', sql`${t.status} = 'issued' or ${t.usedAt} is not null`),
    index().on(t.staffId, t.createdAt),
    index().on(t.entityId),
    index().on(t.shopId),
    index()
      .on(t.expiresAt)
      .where(sql`${t.status} = 'issued'`),
  ],
);

/**
 * Append-only history: one row per token issued and per tap, with the result code. No foreign keys on purpose (UPDATE and
 * DELETE are refused, so a cascade could never run; ids stay as history). `sender_hash` = first 16 hex of SHA-256 of the
 * WhatsApp number: it counts taps per phone for the rate limit without keeping the number here.
 */
export const staffWhatsappActionEvents = pgTable(
  'staff_whatsapp_action_events',
  {
    id: id(),
    actionId: uuid(),
    staffId: uuid(),
    senderHash: text().notNull(),
    kind: text().notNull(),
    /** `done` or a refusal code (`StaffWaResult`); null on `issued`. */
    result: text(),
    props: jsonb()
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    check('staff_whatsapp_action_events_kind_valid', sql`${t.kind} in (${inList(STAFF_WA_EVENT_KINDS)})`),
    check(
      'staff_whatsapp_action_events_result_valid',
      sql`${t.result} is null or ${t.result} in (${inList(STAFF_WA_RESULTS)})`,
    ),
    check('staff_whatsapp_action_events_sender_hash', sql`${t.senderHash} ~ '^[0-9a-f]{16}$'`),
    index().on(t.senderHash, t.createdAt),
    index().on(t.actionId),
    index().on(t.staffId, t.createdAt),
  ],
);
