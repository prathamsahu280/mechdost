/**
 * System health and ops alerts (founder 2026-12-02; spec 08 "System health", runbook monitoring.md "Ops alerts",
 * migration 0142). The measuring and the sending happen outside any transaction (`apps/api/src/ops`); this module:
 * - applies one round of readings in ONE short transaction under an advisory lock (`applyOpsReadings`): it reads each
 *   monitor's memory FOR UPDATE, runs the pure decision (`decideOpsAlert`) and stores the new memory, so two workers
 *   never send the same alert (the one that commits the change owns the send);
 * - stores what was sent (`recordOpsAlert`, append-only, no address or number) with the bell notice in the same
 *   transaction;
 * - the admin's thresholds, mutes and WhatsApp recipients (versioned, audited) and the page.
 */
import { and, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import {
  OPS_MONITORS,
  OPS_MONITOR_CODES,
  decideOpsAlert,
  defaultOpsSettings,
  initialOpsState,
  isOpsMonitorCode,
  maskPhone,
  opsPeriod,
  type OpsAction,
  type OpsAlertLevel,
  type OpsHealthViewDto,
  type OpsLevel,
  type OpsMonitorCode,
  type OpsMonitorState,
  type OpsSettings,
} from '@mechdost/shared/ops-alerts';
import { opsLevelText, opsMonitorName, opsValueText } from '@mechdost/shared/ops-copy';
import {
  auditLog,
  opsAlertConfig,
  opsAlerts,
  opsApiSamples,
  opsHeartbeats,
  opsMonitorSettings,
  opsMonitorState,
  roles,
  usageAlertConfig,
  userRoles,
  users,
  type OpsChannelOutcome,
} from '../schema';
import type { ActorContext } from './actor';
import { ConflictError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import { queueStaffNotice } from './notices';
import { OUTBOX_SKIPPED } from './notify';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

type Locale = 'en' | 'hi';

export interface OpsSettingsRow extends OpsSettings {
  version: number | null;
}

/** Limit monitors fed by Usage & limits follow its critical threshold (its own 70 % warning stays there) unless the admin set this monitor's own. */
function usageThresholds(
  code: OpsMonitorCode,
  usage: { warnPct: number; criticalPct: number } | null,
): Pick<OpsSettings, 'warn' | 'critical'> | null {
  const def = OPS_MONITORS[code];
  if (!usage || def.source !== 'usage' || def.kind !== 'limit') return null;
  return { warn: null, critical: usage.criticalPct };
}

export async function readOpsSettings(db: Tx): Promise<Map<OpsMonitorCode, OpsSettingsRow>> {
  const [rows, [usage]] = await Promise.all([
    db.select().from(opsMonitorSettings),
    db
      .select({ warnPct: usageAlertConfig.warnPct, criticalPct: usageAlertConfig.criticalPct })
      .from(usageAlertConfig)
      .where(eq(usageAlertConfig.id, 1))
      .limit(1),
  ]);
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const out = new Map<OpsMonitorCode, OpsSettingsRow>();
  for (const code of OPS_MONITOR_CODES) {
    const r = byCode.get(code);
    const base = { ...defaultOpsSettings(code), ...(usageThresholds(code, usage ?? null) ?? {}) };
    out.set(
      code,
      r
        ? {
            warn: r.warnValue,
            critical: r.criticalValue,
            enabled: r.enabled,
            mutedUntil: r.mutedUntil,
            version: r.version,
          }
        : { ...base, version: null },
    );
  }
  return out;
}

const toState = (r: typeof opsMonitorState.$inferSelect): OpsMonitorState => ({
  level: r.level as OpsLevel,
  value: r.value,
  badStreak: r.badStreak,
  goodStreak: r.goodStreak,
  openLevel: (r.openLevel as OpsAlertLevel | null) ?? null,
  openPeriod: r.openPeriod,
  lastAlertAt: r.lastAlertAt,
  windowStart: r.windowStart,
  sendsInWindow: r.sendsInWindow,
  held: r.held,
});

export interface OpsDecision {
  code: OpsMonitorCode;
  value: number | null;
  action: OpsAction;
  /** The incident's level before this reading (what a "resolved" message is about). */
  incidentLevel: OpsAlertLevel | null;
  period: string | null;
}

/**
 * One round of readings: decide and remember, in one transaction. Returns only the monitors with something to send or
 * to record as held back. `null` = could not measure (shown as "Not measured", never green).
 */
export async function applyOpsReadings(
  db: Tx,
  readings: readonly { code: OpsMonitorCode; value: number | null }[],
  now = new Date(),
): Promise<OpsDecision[]> {
  if (readings.length === 0) return [];
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mechdost_ops_readings'))`);
    const settings = await readOpsSettings(tx);
    await tx
      .insert(opsMonitorState)
      .values(readings.map((r) => ({ code: r.code })))
      .onConflictDoNothing();
    const rows = await tx
      .select()
      .from(opsMonitorState)
      .where(
        sql`${opsMonitorState.code} in (${sql.join(
          readings.map((r) => sql`${r.code}`),
          sql`, `,
        )})`,
      )
      .for('update');
    const byCode = new Map(rows.map((r) => [r.code, toState(r)]));
    const out: OpsDecision[] = [];
    for (const r of readings) {
      const prev = byCode.get(r.code) ?? initialOpsState();
      const s = settings.get(r.code) ?? { ...defaultOpsSettings(r.code), version: null };
      const { next, action } = decideOpsAlert({ code: r.code, settings: s, prev, value: r.value, now });
      await tx
        .update(opsMonitorState)
        .set({
          level: next.level,
          value: next.value,
          badStreak: next.badStreak,
          goodStreak: next.goodStreak,
          openLevel: next.openLevel,
          openPeriod: next.openPeriod,
          lastAlertAt: next.lastAlertAt,
          windowStart: next.windowStart,
          sendsInWindow: next.sendsInWindow,
          held: next.held,
          checkedAt: now,
        })
        .where(eq(opsMonitorState.code, r.code));
      if (action.kind !== 'none')
        out.push({
          code: r.code,
          value: r.value,
          action,
          incidentLevel: prev.openLevel,
          period: opsPeriod(r.code, now),
        });
    }
    return out;
  });
}

/**
 * Show a reading decided elsewhere (the database watch lives in the worker's memory, since the database cannot remember
 * an alarm about itself): level, value and time only, never the decision fields.
 */
export async function noteOpsReading(
  db: Tx,
  input: { code: OpsMonitorCode; level: OpsLevel; value: number | null; now?: Date },
): Promise<void> {
  const now = input.now ?? new Date();
  await db
    .insert(opsMonitorState)
    .values({ code: input.code, level: input.level, value: input.value, checkedAt: now })
    .onConflictDoUpdate({
      target: opsMonitorState.code,
      set: { level: input.level, value: input.value, checkedAt: now },
    });
}

/**
 * Store what was sent and ring the bell for staff with an all-cities `settings:read` (super admin, operations manager),
 * in one transaction. Returns how many bell notices were written.
 */
export async function recordOpsAlert(
  db: Tx,
  input: {
    decision: OpsDecision;
    whatsapp: OpsChannelOutcome;
    email: OpsChannelOutcome;
    bell: boolean;
    now?: Date;
  },
): Promise<number> {
  const { decision: d } = input;
  const now = input.now ?? new Date();
  const kind =
    d.action.kind === 'suppressed' ? 'suppressed' : d.action.kind === 'resolve' ? 'resolve' : 'alert';
  const level: OpsAlertLevel | null =
    d.action.kind === 'alert' || d.action.kind === 'suppressed' ? (d.action.level ?? null) : d.incidentLevel;
  return db.transaction(async (tx) => {
    let bell = 0;
    if (input.bell && kind !== 'suppressed')
      bell = await queueStaffNotice(tx, {
        kind: 'staff.ops_alert',
        cityId: null,
        entityId: `${d.code}:${kind}:${level ?? 'none'}`,
        version: now.getTime(),
        params: (locale: Locale) => ({
          what: opsMonitorName(d.code, locale),
          level: opsLevelText(kind === 'resolve' ? 'resolved' : (level ?? 'warn'), locale),
          value: opsValueText(d.code, d.value, locale),
        }),
      });
    await tx.insert(opsAlerts).values({
      monitorCode: d.code,
      kind,
      level,
      value: d.value,
      period: d.period,
      reason: d.action.kind === 'suppressed' ? d.action.reason : null,
      whatsappOutcome: input.whatsapp,
      emailOutcome: input.email,
      bellCount: bell,
      createdAt: now,
    });
    await recordServerEvent(tx, 'ops_alert_sent', {
      props: { monitor: d.code, kind, level, whatsapp: input.whatsapp, email: input.email, bell },
    });
    return bell;
  });
}

// ── Recipients ───────────────────────────────────────────────────────────────────────────────────────────────

export interface OpsAlertConfigRow {
  whatsapp: string[];
  whatsappMinLevel: OpsAlertLevel;
  version: number;
}

export async function readOpsAlertConfig(db: Tx): Promise<OpsAlertConfigRow> {
  const [c] = await db.select().from(opsAlertConfig).where(eq(opsAlertConfig.id, 1)).limit(1);
  return c
    ? {
        whatsapp: c.whatsappRecipients,
        whatsappMinLevel: c.whatsappMinLevel === 'warn' ? 'warn' : 'critical',
        version: c.version,
      }
    : { whatsapp: [], whatsappMinLevel: 'critical', version: 1 };
}

/**
 * Email recipients typed on Usage & limits (in the language chosen there), else every active super admin with a
 * confirmed email (in their own language). The server's OPS_ALERT_EMAIL_TO list is added by the caller.
 */
export async function opsEmailRecipients(
  db: Tx,
): Promise<{ recipients: { email: string; locale: Locale }[]; locale: Locale }> {
  const [c] = await db
    .select({ recipients: usageAlertConfig.recipients, locale: usageAlertConfig.emailLocale })
    .from(usageAlertConfig)
    .where(eq(usageAlertConfig.id, 1))
    .limit(1);
  const locale: Locale = c?.locale === 'hi' ? 'hi' : 'en';
  if (c && c.recipients.length > 0)
    return { recipients: c.recipients.map((email) => ({ email, locale })), locale };
  const rows = await db
    .selectDistinct({ email: users.email, language: users.language })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(
      and(
        eq(roles.key, 'super_admin'),
        isNull(userRoles.cityId),
        isNull(userRoles.shopId),
        eq(users.status, 'active'),
        sql`${users.email} is not null and ${users.emailVerifiedAt} is not null`,
      ),
    );
  return {
    recipients: rows.flatMap((r) =>
      r.email ? [{ email: r.email, locale: r.language === 'hi' ? 'hi' : 'en' }] : [],
    ),
    locale,
  };
}

// ── Heartbeats and API samples ───────────────────────────────────────────────────────────────────────────────

export async function beatOpsHeartbeat(db: Tx, process: 'worker' | 'api', now = new Date()): Promise<void> {
  await db
    .insert(opsHeartbeats)
    .values({ process, seenAt: now })
    .onConflictDoUpdate({ target: opsHeartbeats.process, set: { seenAt: now } });
}

export async function readOpsHeartbeat(db: Tx, process: 'worker' | 'api'): Promise<Date | null> {
  const [r] = await db
    .select({ seenAt: opsHeartbeats.seenAt })
    .from(opsHeartbeats)
    .where(eq(opsHeartbeats.process, process))
    .limit(1);
  return r?.seenAt ?? null;
}

export interface OpsApiSample {
  instance: string;
  windowEnd: Date;
  requests: number;
  errors5xx: number;
  p95Ms: number;
  webhookFailures: number;
}

export async function insertOpsApiSample(db: Tx, s: OpsApiSample): Promise<void> {
  await db.insert(opsApiSamples).values(s);
}

/** All API instances over the last `minutes`: totals, the worst instance's p95, webhook failures. */
export async function readOpsApiWindow(
  db: Tx,
  now: Date,
  minutes = 5,
): Promise<{ requests: number; errors5xx: number; p95Ms: number; webhookFailures: number; samples: number }> {
  const since = new Date(now.getTime() - minutes * 60_000);
  const [r] = await db
    .select({
      requests: sql<string>`coalesce(sum(${opsApiSamples.requests}), 0)::text`,
      errors: sql<string>`coalesce(sum(${opsApiSamples.errors5xx}), 0)::text`,
      // Only minutes with at least 20 requests: one slow call in a quiet minute is not a slow API.
      p95: sql<string>`coalesce(max(${opsApiSamples.p95Ms}) filter (where ${opsApiSamples.requests} >= 20), 0)::text`,
      webhooks: sql<string>`coalesce(sum(${opsApiSamples.webhookFailures}), 0)::text`,
      samples: sql<string>`count(*)::text`,
    })
    .from(opsApiSamples)
    .where(
      and(gte(opsApiSamples.windowEnd, since), lt(opsApiSamples.windowEnd, new Date(now.getTime() + 60_000))),
    );
  return {
    requests: Number(r?.requests ?? 0),
    errors5xx: Number(r?.errors ?? 0),
    p95Ms: Number(r?.p95 ?? 0),
    webhookFailures: Number(r?.webhooks ?? 0),
    samples: Number(r?.samples ?? 0),
  };
}

export async function purgeOpsApiSamples(db: Tx, before: Date): Promise<number> {
  const rows = await db
    .delete(opsApiSamples)
    .where(lt(opsApiSamples.windowEnd, before))
    .returning({ id: opsApiSamples.id });
  return rows.length;
}

// ── Database probes (cheap, indexed) ─────────────────────────────────────────────────────────────────────────

/** `select 1`: the database answers. */
export async function opsDbPing(db: Tx): Promise<void> {
  await db.execute(sql`select 1`);
}

/** `pg_database_size` of this database, bytes (the Supabase free plan counts it). */
export async function opsDatabaseBytes(db: Tx): Promise<number> {
  const [r] = rowsOf<{ bytes: number | string }>(
    await db.execute(sql`select pg_database_size(current_database()) as bytes`),
  );
  return Number(r?.bytes ?? 0);
}

/** Connections in use as a percent of `max_connections` (null when the role may not read it). */
export async function opsDbConnectionsPct(db: Tx): Promise<number | null> {
  const [r] = rowsOf<{ used: number | string; max: number | string }>(
    await db.execute(sql`
      select (select count(*) from pg_stat_activity) as used,
             current_setting('max_connections')::int as max`),
  );
  const max = Number(r?.max ?? 0);
  return max > 0 ? Math.round((Number(r?.used ?? 0) / max) * 1000) / 10 : null;
}

/**
 * Age in seconds of the oldest notification due on `channels` (the ones this worker sends), 0 when none is waiting.
 * Uses the dispatcher's own claim index (status, next_attempt_at).
 */
export async function opsOutboxOldestSeconds(
  db: Tx,
  channels: readonly string[],
  now: Date,
): Promise<number> {
  if (channels.length === 0) return 0;
  const [r] = rowsOf<{ oldest: Date | string | null }>(
    await db.execute(sql`
      select min(next_attempt_at) as oldest from notification_outbox
      where status = 'pending' and next_attempt_at <= ${now.toISOString()}::timestamptz
        and channel in (${sql.join(
          channels.map((c) => sql`${c}`),
          sql`, `,
        )})`),
  );
  if (!r?.oldest) return 0;
  return Math.max(0, Math.round((now.getTime() - new Date(r.oldest).getTime()) / 1000));
}

/** Notifications created in the last hour that failed for good (index outbox_failed_created_idx), not counting rows skipped because the person opted out. */
export async function opsOutboxFailedLastHour(db: Tx, now: Date): Promise<number> {
  const [r] = rowsOf<{ n: number | string }>(
    await db.execute(sql`
      select count(*) as n from notification_outbox
      where status = 'failed' and created_at >= ${new Date(now.getTime() - 3_600_000).toISOString()}::timestamptz
        -- A person who opted out is not a delivery failure (WhatsApp updates switch, 2026-12-16), nor is a held-post alert
        -- dropped because the post was edited or decided first (2026-12-22). A campaign watches its own failures and pauses by itself
        -- (2026-12-25): numbers that are not on WhatsApp are no outage.
        and coalesce(last_error, '') not in ${OUTBOX_SKIPPED} and payload->>'campaign' is null`),
  );
  return Number(r?.n ?? 0);
}

/**
 * WhatsApp rows resolved in the last hour and how many of them the send-time check skipped because the person opted out. A bug
 * that makes every check say "not wanted" shows as most rows skipped (`optout_skip_spike`, apps/api/src/ops/fixed-alert.ts).
 */
export async function opsWhatsAppSkipStats(
  db: Tx,
  now: Date,
): Promise<{ total: number; optedOut: number; welcomeSkipped: number }> {
  const [r] = rowsOf<{ total: number | string; opted: number | string; welcome: number | string }>(
    await db.execute(sql`
      select count(*) as total,
        count(*) filter (where last_error = 'recipient_opted_out') as opted,
        count(*) filter (where last_error = 'welcome_not_allowed') as welcome
      from notification_outbox
      where channel = 'whatsapp' and status in ('sent', 'failed') and created_at >= ${new Date(now.getTime() - 3_600_000).toISOString()}::timestamptz`),
  );
  return {
    total: Number(r?.total ?? 0),
    optedOut: Number(r?.opted ?? 0),
    welcomeSkipped: Number(r?.welcome ?? 0),
  };
}

/**
 * Distinct WhatsApp numbers messaged in the last 24 h. Meta's limit is the number of people it can DELIVER to in 24 h, so a message it
 * refused uses no room (founder 2026-12-26: 59 of 200 invites were held back and still filled the day). One not answered yet counts.
 */
export async function opsWhatsAppRecipients24h(db: Tx, now: Date): Promise<number> {
  const [r] = rowsOf<{ n: number | string }>(
    await db.execute(sql`
      select count(distinct recipient) as n from notification_outbox
      where channel = 'whatsapp' and status <> 'failed' and sent_at >= ${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz`),
  );
  return Number(r?.n ?? 0);
}

// ── The admin page ───────────────────────────────────────────────────────────────────────────────────────────

export async function opsHealthView(
  db: Tx,
  input: {
    canEdit: boolean;
    envWhatsapp: number;
    envEmail: number;
    channels: { whatsapp: boolean; email: boolean };
  },
): Promise<OpsHealthViewDto> {
  const [settings, states, config, worker, recent] = await Promise.all([
    readOpsSettings(db),
    db.select().from(opsMonitorState),
    readOpsAlertConfig(db),
    readOpsHeartbeat(db, 'worker'),
    db.select().from(opsAlerts).orderBy(desc(opsAlerts.createdAt)).limit(20),
  ]);
  const stateBy = new Map(states.map((s) => [s.code, s]));
  const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
  return {
    workerSeenAt: iso(worker),
    monitors: OPS_MONITOR_CODES.map((code) => {
      const def = OPS_MONITORS[code];
      const s = settings.get(code) ?? { ...defaultOpsSettings(code), version: null };
      const st = stateBy.get(code);
      return {
        code,
        group: def.group,
        unit: def.unit,
        direction: def.direction,
        kind: def.kind,
        level: !s.enabled ? 'off' : ((st?.level as OpsLevel | undefined) ?? 'unknown'),
        value: st?.value ?? null,
        checkedAt: iso(st?.checkedAt),
        openLevel: (st?.openLevel as OpsAlertLevel | null | undefined) ?? null,
        lastAlertAt: iso(st?.lastAlertAt),
        warn: s.warn,
        critical: s.critical,
        defaultWarn: def.warn,
        defaultCritical: def.critical,
        enabled: s.enabled,
        mutedUntil: s.mutedUntil && s.mutedUntil.getTime() > Date.now() ? iso(s.mutedUntil) : null,
        settingsVersion: s.version,
      };
    }),
    config: {
      whatsapp: input.canEdit ? config.whatsapp : config.whatsapp.map(maskPhone),
      whatsappMinLevel: config.whatsappMinLevel,
      version: config.version,
      envWhatsapp: input.envWhatsapp,
      envEmail: input.envEmail,
      channels: input.channels,
    },
    recent: recent.flatMap((r) =>
      isOpsMonitorCode(r.monitorCode)
        ? [
            {
              code: r.monitorCode,
              kind: r.kind as 'alert' | 'resolve' | 'suppressed',
              level: (r.level as OpsAlertLevel | null) ?? null,
              whatsapp: r.whatsappOutcome,
              email: r.emailOutcome,
              at: new Date(r.createdAt).toISOString(),
            },
          ]
        : [],
    ),
    canEdit: input.canEdit,
  };
}

/** Thresholds and the switch of one monitor. Conditional on the version; audited. */
export async function saveOpsMonitorSettings(
  db: Tx,
  input: {
    code: string;
    warn: number | null;
    critical: number;
    enabled: boolean;
    expectedVersion: number | null;
    actor: ActorContext;
  },
): Promise<{ version: number }> {
  if (!isOpsMonitorCode(input.code)) throw new ValidationError('Unknown monitor', 'OPS_MONITOR');
  const code = input.code;
  const below = OPS_MONITORS[code].direction === 'below';
  if (input.warn !== null && (below ? input.warn <= input.critical : input.warn >= input.critical))
    throw new ValidationError('The warning must come before critical', 'OPS_THRESHOLD_ORDER');
  const warn = input.warn === null ? null : Math.round(input.warn);
  const critical = Math.round(input.critical);
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(opsMonitorSettings).where(eq(opsMonitorSettings.code, code));
    let saved: { version: number } | undefined;
    if (input.expectedVersion === null) {
      [saved] = await tx
        .insert(opsMonitorSettings)
        .values({
          code,
          warnValue: warn,
          criticalValue: critical,
          enabled: input.enabled,
          updatedBy: input.actor.userId ?? null,
        })
        .onConflictDoNothing()
        .returning({ version: opsMonitorSettings.version });
    } else {
      [saved] = await tx
        .update(opsMonitorSettings)
        .set({
          warnValue: warn,
          criticalValue: critical,
          enabled: input.enabled,
          updatedBy: input.actor.userId ?? null,
        })
        .where(and(eq(opsMonitorSettings.code, code), eq(opsMonitorSettings.version, input.expectedVersion)))
        .returning({ version: opsMonitorSettings.version });
    }
    if (!saved) throw new ConflictError('Someone else changed this check; reload and try again', 'STALE_OPS');
    await tx.insert(auditLog).values({
      actorUserId: input.actor.userId ?? null,
      actorRole: 'staff',
      action: 'ops.monitor_saved',
      entity: 'ops_monitor',
      entityId: code,
      before: before
        ? {
            warn: before.warnValue,
            critical: before.criticalValue,
            enabled: before.enabled,
            version: before.version,
          }
        : null,
      after: { warn, critical, enabled: input.enabled, version: saved.version },
    });
    await recordServerEvent(tx, 'admin_ops_monitor_saved', {
      userId: input.actor.userId ?? null,
      props: { monitor: code, warn, critical, enabled: input.enabled },
    });
    return saved;
  });
}

/** Mute a monitor for `hours` (0 = unmute). Creates the settings row with the thresholds in force if none exists. */
export async function muteOpsMonitor(
  db: Tx,
  input: { code: string; hours: number; expectedVersion: number | null; actor: ActorContext; now?: Date },
): Promise<{ version: number; mutedUntil: string | null }> {
  if (!isOpsMonitorCode(input.code)) throw new ValidationError('Unknown monitor', 'OPS_MONITOR');
  const code = input.code;
  if (!Number.isInteger(input.hours) || input.hours < 0 || input.hours > 168)
    throw new ValidationError('Mute for 0 to 168 hours', 'OPS_MUTE_HOURS');
  const now = input.now ?? new Date();
  const until = input.hours === 0 ? null : new Date(now.getTime() + input.hours * 3_600_000);
  return db.transaction(async (tx) => {
    const current = (await readOpsSettings(tx)).get(code) ?? { ...defaultOpsSettings(code), version: null };
    let saved: { version: number } | undefined;
    if (input.expectedVersion === null) {
      [saved] = await tx
        .insert(opsMonitorSettings)
        .values({
          code,
          warnValue: current.warn,
          criticalValue: current.critical,
          enabled: current.enabled,
          mutedUntil: until,
          updatedBy: input.actor.userId ?? null,
        })
        .onConflictDoNothing()
        .returning({ version: opsMonitorSettings.version });
    } else {
      [saved] = await tx
        .update(opsMonitorSettings)
        .set({ mutedUntil: until, updatedBy: input.actor.userId ?? null })
        .where(and(eq(opsMonitorSettings.code, code), eq(opsMonitorSettings.version, input.expectedVersion)))
        .returning({ version: opsMonitorSettings.version });
    }
    if (!saved) throw new ConflictError('Someone else changed this check; reload and try again', 'STALE_OPS');
    await tx.insert(auditLog).values({
      actorUserId: input.actor.userId ?? null,
      actorRole: 'staff',
      action: input.hours === 0 ? 'ops.monitor_unmuted' : 'ops.monitor_muted',
      entity: 'ops_monitor',
      entityId: code,
      before: { mutedUntil: current.mutedUntil ? current.mutedUntil.toISOString() : null },
      after: { mutedUntil: until ? until.toISOString() : null, hours: input.hours, version: saved.version },
    });
    await recordServerEvent(tx, 'admin_ops_monitor_muted', {
      userId: input.actor.userId ?? null,
      props: { monitor: code, hours: input.hours },
    });
    return { version: saved.version, mutedUntil: until ? until.toISOString() : null };
  });
}

/** WhatsApp numbers and the level from which WhatsApp is used. Conditional on the version; audited (numbers masked). */
export async function saveOpsAlertConfig(
  db: Tx,
  input: {
    whatsapp: readonly string[];
    whatsappMinLevel: OpsAlertLevel;
    expectedVersion: number;
    actor: ActorContext;
  },
): Promise<{ version: number }> {
  const numbers = [...new Set(input.whatsapp.map((n) => n.trim()).filter((n) => n !== ''))];
  if (numbers.length > 5) throw new ValidationError('At most 5 numbers', 'OPS_RECIPIENTS');
  if (numbers.some((n) => !/^\+[1-9][0-9]{7,14}$/.test(n)))
    throw new ValidationError('Numbers must be in +91… form', 'OPS_PHONE');
  return db.transaction(async (tx) => {
    const before = await readOpsAlertConfig(tx);
    const [saved] = await tx
      .update(opsAlertConfig)
      .set({
        whatsappRecipients: numbers,
        whatsappMinLevel: input.whatsappMinLevel,
        updatedBy: input.actor.userId ?? null,
      })
      .where(and(eq(opsAlertConfig.id, 1), eq(opsAlertConfig.version, input.expectedVersion)))
      .returning({ version: opsAlertConfig.version });
    if (!saved)
      throw new ConflictError('Someone else changed these settings; reload and try again', 'STALE_OPS');
    await tx.insert(auditLog).values({
      actorUserId: input.actor.userId ?? null,
      actorRole: 'staff',
      action: 'ops.recipients_saved',
      entity: 'ops_alert_config',
      entityId: '1',
      before: {
        whatsapp: before.whatsapp.map(maskPhone),
        whatsappMinLevel: before.whatsappMinLevel,
        version: before.version,
      },
      after: {
        whatsapp: numbers.map(maskPhone),
        whatsappMinLevel: input.whatsappMinLevel,
        version: saved.version,
      },
    });
    await recordServerEvent(tx, 'admin_ops_recipients_saved', {
      userId: input.actor.userId ?? null,
      props: { whatsapp: numbers.length, whatsappMinLevel: input.whatsappMinLevel },
    });
    return saved;
  });
}
