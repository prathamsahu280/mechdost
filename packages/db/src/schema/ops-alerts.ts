/**
 * System health and ops alerts (founder 2026-12-02; spec 08 "System health", migration 0142). Monitor codes, defaults
 * and the decision rules live in `@mechdost/shared/ops-alerts` (single source). The admin's thresholds, switches and
 * mutes are versioned and audited (hard rule 8); the worker's per-monitor memory is its own table so a reading never
 * conflicts with an admin edit; every message sent (or held back) is one append-only `ops_alerts` row with each
 * channel's outcome (ML-ready: monitor code with its unit, level, value, UTC time).
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  smallint,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { OPS_ALERT_LEVELS, OPS_LEVELS, OPS_MONITOR_CODES } from '@mechdost/shared/ops-alerts';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { users } from './identity';
import { oneOf } from './ustaad-common';

const OPS_ALERT_KINDS = ['alert', 'resolve', 'suppressed'] as const;
/** What happened on one channel: sent, failed, not needed for this level, no provider keys, nobody to send to. */
export const OPS_CHANNEL_OUTCOMES = ['sent', 'failed', 'skipped', 'not_configured', 'no_recipients'] as const;
export type OpsChannelOutcome = (typeof OPS_CHANNEL_OUTCOMES)[number];

/** The worker's memory per monitor (written only by the ops runner, under a row lock). */
export const opsMonitorState = pgTable(
  'ops_monitor_state',
  {
    code: text().primaryKey(),
    level: text().notNull().default('unknown'),
    value: doublePrecision(),
    badStreak: integer().notNull().default(0),
    goodStreak: integer().notNull().default(0),
    openLevel: text(),
    openPeriod: text(),
    lastAlertAt: ts(),
    windowStart: ts(),
    sendsInWindow: integer().notNull().default(0),
    /** A message is owed but held back (muted or flap limit); sent on the first reading after (shared decideOpsAlert). */
    held: boolean().notNull().default(false),
    checkedAt: ts(),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('ops_monitor_state_code_valid', oneOf(t.code, OPS_MONITOR_CODES)),
    check('ops_monitor_state_level_valid', oneOf(t.level, OPS_LEVELS)),
    check(
      'ops_monitor_state_open_valid',
      sql`${t.openLevel} is null or ${t.openLevel} in ('warn','critical')`,
    ),
    check(
      'ops_monitor_state_counts',
      sql`${t.badStreak} >= 0 and ${t.goodStreak} >= 0 and ${t.sendsInWindow} >= 0`,
    ),
  ],
);

/** Admin overrides per monitor (no row = the registry default, on, not muted). */
export const opsMonitorSettings = pgTable(
  'ops_monitor_settings',
  {
    code: text().primaryKey(),
    warnValue: integer(),
    criticalValue: integer().notNull(),
    enabled: boolean().notNull().default(true),
    mutedUntil: ts(),
    version: version(),
    updatedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.updatedBy),
    check('ops_monitor_settings_code_valid', oneOf(t.code, OPS_MONITOR_CODES)),
    check(
      'ops_monitor_settings_numbers',
      sql`${t.criticalValue} >= 0 and (${t.warnValue} is null or ${t.warnValue} >= 0)`,
    ),
  ],
);

/** The one row of who gets WhatsApp alerts (email recipients are Usage & limits' list). */
export const opsAlertConfig = pgTable(
  'ops_alert_config',
  {
    id: smallint().primaryKey().default(1),
    /** E.164 numbers typed by a super admin (OPS_ALERT_WHATSAPP_TO on the server adds to them). */
    whatsappRecipients: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    whatsappMinLevel: text().notNull().default('critical'),
    version: version(),
    updatedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.updatedBy),
    check('ops_alert_config_single', sql`${t.id} = 1`),
    check('ops_alert_config_recipients', sql`cardinality(${t.whatsappRecipients}) <= 5`),
    check('ops_alert_config_level', oneOf(t.whatsappMinLevel, OPS_ALERT_LEVELS)),
  ],
);

/** One row per message sent or held back (append-only). No address or number is ever stored here. */
export const opsAlerts = pgTable(
  'ops_alerts',
  {
    id: id(),
    monitorCode: text().notNull(),
    kind: text().notNull(),
    level: text(),
    value: doublePrecision(),
    period: text(),
    /** Why a message was held back (`muted`, `flapping`). */
    reason: text(),
    whatsappOutcome: text().notNull(),
    emailOutcome: text().notNull(),
    bellCount: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index('ops_alerts_created_idx').on(t.createdAt),
    index('ops_alerts_monitor_created_idx').on(t.monitorCode, t.createdAt),
    check('ops_alerts_monitor_valid', oneOf(t.monitorCode, OPS_MONITOR_CODES)),
    check('ops_alerts_kind_valid', oneOf(t.kind, OPS_ALERT_KINDS)),
    check('ops_alerts_level_valid', sql`${t.level} is null or ${t.level} in ('warn','critical')`),
    check('ops_alerts_reason_valid', sql`${t.reason} is null or ${t.reason} in ('muted','flapping')`),
    check('ops_alerts_whatsapp_valid', oneOf(t.whatsappOutcome, OPS_CHANNEL_OUTCOMES)),
    check('ops_alerts_email_valid', oneOf(t.emailOutcome, OPS_CHANNEL_OUTCOMES)),
    check('ops_alerts_bell', sql`${t.bellCount} >= 0`),
  ],
);

/** Last time each long-running process said it is alive (the API reads the worker's; a dead worker is reported). */
export const opsHeartbeats = pgTable(
  'ops_heartbeats',
  {
    process: text().primaryKey(),
    seenAt: ts().notNull().defaultNow(),
    version: version(),
    updatedAt: updatedAt(),
  },
  (t) => [check('ops_heartbeats_process_valid', oneOf(t.process, ['worker', 'api']))],
);

/**
 * Each API instance's last minute of requests (flushed from memory by a timer, never on the request path): the worker
 * reads all instances' last 5 minutes for the 5xx rate, p95 and Razorpay webhook failures. Kept 2 days.
 */
export const opsApiSamples = pgTable(
  'ops_api_samples',
  {
    id: id(),
    instance: text().notNull(),
    windowEnd: ts().notNull(),
    requests: integer().notNull(),
    errors5xx: integer('errors_5xx').notNull(),
    p95Ms: integer().notNull(),
    webhookFailures: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('ops_api_samples_window_idx').on(t.windowEnd),
    check(
      'ops_api_samples_numbers',
      sql`${t.requests} >= 0 and ${t.errors5xx} >= 0 and ${t.errors5xx} <= ${t.requests} and ${t.p95Ms} >= 0 and ${t.webhookFailures} >= 0`,
    ),
    check('ops_api_samples_instance', sql`char_length(${t.instance}) between 1 and 64`),
  ],
);
