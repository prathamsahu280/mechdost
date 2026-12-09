/**
 * System health and ops alerts (founder 2026-12-02: "warn me whenever Resend is about to hit its monthly limit or
 * anything else — warn me at 90% … a message sent to my WhatsApp and email both; I need warnings for anything that
 * might break our system, our website or API"). Spec 08 "System health", runbook monitoring.md "Ops alerts".
 *
 * One typed registry of what is watched (codes carry their unit, hard rule 16) and the pure decision of when to send:
 * - **limit** monitors (a free plan or a budget filling up) alert once per level per period (IST day or UTC month); no
 *   "resolved" message, a new period alerts again;
 * - **incident** monitors (something broken or about to break) open after `openAfter` consecutive bad readings (so a
 *   single spike never alerts), send a "resolved" message after `resolveAfter` good ones, and repeat an open critical
 *   incident as a reminder after `remindAfterHours`;
 * - every monitor is capped at `maxSendsPerWindow` messages per 6 hours, so a flapping value cannot spam;
 * - a muted monitor keeps its state but sends nothing; a switched-off one is not evaluated.
 * The admin edits thresholds, switches and mutes (table `ops_monitor_settings`, hard rule 8).
 */
import { VersionInt } from './version';
import { z } from 'zod';
import { istDateString } from './time';

export const OPS_LEVELS = ['ok', 'warn', 'critical', 'unknown', 'off'] as const;
export type OpsLevel = (typeof OPS_LEVELS)[number];
export type OpsAlertLevel = 'warn' | 'critical';
export const OPS_ALERT_LEVELS = ['warn', 'critical'] as const;

export const OPS_GROUPS = ['limits', 'server', 'database', 'messaging', 'api', 'providers'] as const;
export type OpsGroup = (typeof OPS_GROUPS)[number];

/** Where a reading comes from: the worker's own probes, or (`usage`) a free-plan usage metric. */
export type OpsSource = 'usage' | 'probe';

export interface OpsMonitorDef {
  group: OpsGroup;
  source: OpsSource;
  unit: 'pct' | 'seconds' | 'count' | 'days' | 'ms' | 'bp' | 'state';
  /** `above`: higher is worse; `below`: lower is worse (days left). */
  direction: 'above' | 'below';
  /** Default thresholds; `warn: null` = critical only. */
  warn: number | null;
  critical: number;
  kind: 'limit' | 'incident';
  /** limit monitors: the dedupe period. */
  period: 'day' | 'month' | null;
  openAfter: number;
  resolveAfter: number;
  /** Hours after which an open critical incident is sent again (null = never). */
  remindAfterHours: number | null;
  maxSendsPerWindow: number;
  /** Which process measures it. */
  runsIn: 'worker' | 'api';
}

const limit = (
  period: 'day' | 'month',
  extra: Partial<OpsMonitorDef> & Pick<OpsMonitorDef, 'group'>,
): OpsMonitorDef => ({
  source: 'usage',
  unit: 'pct',
  direction: 'above',
  // Usage & limits already sends the 70 % warning (bell + email); the ops alert is the 90 % critical one.
  warn: null,
  critical: 90,
  kind: 'limit',
  period,
  openAfter: 1,
  resolveAfter: 1,
  remindAfterHours: null,
  maxSendsPerWindow: 4,
  runsIn: 'worker',
  ...extra,
});

const incident = (
  d: Pick<OpsMonitorDef, 'group' | 'unit' | 'warn' | 'critical'> & Partial<OpsMonitorDef>,
): OpsMonitorDef => ({
  source: 'probe',
  direction: 'above',
  kind: 'incident',
  period: null,
  openAfter: 2,
  resolveAfter: 2,
  remindAfterHours: 12,
  maxSendsPerWindow: 6,
  runsIn: 'worker',
  ...d,
});

export const OPS_MONITORS = {
  // ── Free plans and budgets (percent of the limit on Usage & limits; the day/month resets the alert) ──
  resend_emails_month_pct: limit('month', { group: 'limits' }),
  resend_emails_day_pct: limit('day', { group: 'limits' }),
  supabase_db_pct: limit('month', { group: 'limits' }),
  supabase_storage_pct: limit('month', { group: 'limits' }),
  r2_storage_pct: limit('month', { group: 'limits' }),
  r2_class_a_ops_pct: limit('month', { group: 'limits' }),
  r2_class_b_ops_pct: limit('month', { group: 'limits' }),
  ai_assistant_cap_pct: limit('day', { group: 'limits', source: 'probe', warn: 70 }),
  whatsapp_tier_pct: limit('day', { group: 'messaging', source: 'probe', warn: 70 }),
  // ── The server (sustained, never one reading) ──
  server_disk_pct: incident({ group: 'server', unit: 'pct', warn: 80, critical: 90, source: 'usage' }),
  server_memory_pct: incident({
    group: 'server',
    unit: 'pct',
    warn: 85,
    critical: 95,
    openAfter: 3,
    resolveAfter: 3,
  }),
  /** 5-minute load average per CPU core, in percent (100 = every core busy). */
  server_load_pct: incident({
    group: 'server',
    unit: 'pct',
    warn: 150,
    critical: 300,
    openAfter: 3,
    resolveAfter: 3,
  }),
  // ── Database ──
  /** 1 = the database did not answer `select 1` within 10 s. */
  db_reachable_state: incident({ group: 'database', unit: 'state', warn: null, critical: 1 }),
  db_connections_pct: incident({ group: 'database', unit: 'pct', warn: 70, critical: 90 }),
  // ── The worker and the notification outbox ──
  /** Seconds since the worker's last heartbeat (measured by the API, so a dead worker is still reported). */
  worker_heartbeat_seconds: incident({
    group: 'server',
    unit: 'seconds',
    warn: 600,
    critical: 900,
    openAfter: 1,
    runsIn: 'api',
  }),
  /** The longest a watched sweep has been running (its own deadline is 60-120 s). */
  worker_sweep_stuck_seconds: incident({
    group: 'server',
    unit: 'seconds',
    warn: 180,
    critical: 300,
    openAfter: 1,
  }),
  /** Age of the oldest due notification on a channel the worker sends (email, WhatsApp, push, bell). */
  outbox_oldest_seconds: incident({ group: 'messaging', unit: 'seconds', warn: 600, critical: 1800 }),
  /** Notifications that failed for good in the last hour (Resend or Meta refusing). */
  outbox_failed_hour_count: incident({ group: 'messaging', unit: 'count', warn: 5, critical: 20 }),
  /** Meta's quality rating of the WhatsApp number: 0 green, 1 yellow, 2 red or not connected. */
  whatsapp_quality_state: incident({
    group: 'messaging',
    unit: 'state',
    warn: 1,
    critical: 2,
    openAfter: 1,
    resolveAfter: 1,
  }),
  whatsapp_token_days: incident({
    group: 'messaging',
    unit: 'days',
    direction: 'below',
    warn: 14,
    critical: 3,
    openAfter: 1,
    resolveAfter: 1,
    remindAfterHours: 24,
  }),
  // ── The API (all API instances' last 5 minutes) ──
  /** Share of 5xx answers in basis points (100 = 1 %); measured only with at least 20 requests. */
  api_5xx_rate_bp: incident({ group: 'api', unit: 'bp', warn: 200, critical: 1000 }),
  api_p95_ms: incident({
    group: 'api',
    unit: 'ms',
    warn: 1500,
    critical: 5000,
    openAfter: 3,
    resolveAfter: 3,
  }),
  /** Razorpay webhooks refused (bad signature) or failed to apply, last 5 minutes. */
  razorpay_webhook_failures_count: incident({
    group: 'providers',
    unit: 'count',
    warn: 3,
    critical: 10,
    openAfter: 1,
  }),
  // ── Certificates ──
  tls_web_days: incident({
    group: 'providers',
    unit: 'days',
    direction: 'below',
    warn: 14,
    critical: 7,
    openAfter: 1,
    resolveAfter: 1,
    remindAfterHours: 24,
  }),
  tls_api_days: incident({
    group: 'providers',
    unit: 'days',
    direction: 'below',
    warn: 14,
    critical: 7,
    openAfter: 1,
    resolveAfter: 1,
    remindAfterHours: 24,
  }),
} as const satisfies Record<string, OpsMonitorDef>;

export type OpsMonitorCode = keyof typeof OPS_MONITORS;
export const OPS_MONITOR_CODES = Object.keys(OPS_MONITORS) as OpsMonitorCode[];
export const isOpsMonitorCode = (s: string): s is OpsMonitorCode => Object.hasOwn(OPS_MONITORS, s);
const defOf = (code: OpsMonitorCode): OpsMonitorDef => OPS_MONITORS[code];

/** The thresholds in force: the admin's (or the default), whether it is on, and a mute. */
export interface OpsSettings {
  warn: number | null;
  critical: number;
  enabled: boolean;
  mutedUntil: Date | null;
}

export function defaultOpsSettings(code: OpsMonitorCode): OpsSettings {
  const d = defOf(code);
  return { warn: d.warn, critical: d.critical, enabled: true, mutedUntil: null };
}

export function opsLevelFor(code: OpsMonitorCode, value: number | null, s: OpsSettings): OpsLevel {
  if (!s.enabled) return 'off';
  if (value === null || !Number.isFinite(value)) return 'unknown';
  const worse = (threshold: number) =>
    defOf(code).direction === 'above' ? value >= threshold : value <= threshold;
  if (worse(s.critical)) return 'critical';
  if (s.warn !== null && worse(s.warn)) return 'warn';
  return 'ok';
}

/** The dedupe period of a limit monitor: the IST day or the UTC month (like Usage & limits); null for incidents. */
export function opsPeriod(code: OpsMonitorCode, now: Date): string | null {
  const p = defOf(code).period;
  if (p === 'day') return istDateString(now);
  if (p === 'month') return now.toISOString().slice(0, 7);
  return null;
}

/** What the worker remembers per monitor between readings (table `ops_monitor_state`). */
export interface OpsMonitorState {
  level: OpsLevel;
  value: number | null;
  badStreak: number;
  goodStreak: number;
  /** The level already sent for the open incident or this period; null = nothing open. */
  openLevel: OpsAlertLevel | null;
  openPeriod: string | null;
  lastAlertAt: Date | null;
  windowStart: Date | null;
  sendsInWindow: number;
  /**
   * A message is owed but was held back (muted or over the flap limit). The open level is NOT advanced while held, so
   * the message goes out on the first reading after the mute ends or the window rolls; the hold is recorded once.
   */
  held: boolean;
}

export const initialOpsState = (): OpsMonitorState => ({
  level: 'unknown',
  value: null,
  badStreak: 0,
  goodStreak: 0,
  openLevel: null,
  openPeriod: null,
  lastAlertAt: null,
  windowStart: null,
  sendsInWindow: 0,
  held: false,
});

export type OpsAction =
  | { kind: 'none' }
  | { kind: 'alert'; level: OpsAlertLevel; reminder?: true }
  | { kind: 'resolve' }
  | { kind: 'suppressed'; reason: 'muted' | 'flapping'; would: 'alert' | 'resolve'; level?: OpsAlertLevel };

export const OPS_WINDOW_MS = 6 * 3_600_000;
const rank = (l: OpsAlertLevel | null) => (l === 'critical' ? 2 : l === 'warn' ? 1 : 0);

export function decideOpsAlert(input: {
  code: OpsMonitorCode;
  settings: OpsSettings;
  prev: OpsMonitorState;
  value: number | null;
  now: Date;
}): { next: OpsMonitorState; action: OpsAction } {
  const { code, settings, prev, value, now } = input;
  const def = defOf(code);
  const level = opsLevelFor(code, value, settings);
  if (level === 'off') return { next: { ...prev, level, value }, action: { kind: 'none' } };
  if (level === 'unknown') return { next: { ...prev, level, value: null }, action: { kind: 'none' } };
  const bad = level === 'warn' || level === 'critical';
  const next: OpsMonitorState = {
    ...prev,
    level,
    value,
    badStreak: bad ? prev.badStreak + 1 : 0,
    goodStreak: bad ? 0 : prev.goodStreak + 1,
  };
  if (next.windowStart === null || now.getTime() - next.windowStart.getTime() >= OPS_WINDOW_MS) {
    next.windowStart = now;
    next.sendsInWindow = 0;
  }
  let wanted: OpsAction = { kind: 'none' };
  if (def.kind === 'limit') {
    const period = opsPeriod(code, now);
    if (next.openPeriod !== period) {
      next.openLevel = null;
      next.openPeriod = period;
    }
  }
  // What is open before this reading changes it (restored when the message is held back).
  const openBefore = next.openLevel;
  if (def.kind === 'limit') {
    if (bad && next.badStreak >= def.openAfter && rank(level) > rank(next.openLevel)) {
      wanted = { kind: 'alert', level };
      next.openLevel = level;
    }
  } else if (bad && next.badStreak >= def.openAfter) {
    if (rank(level) > rank(next.openLevel)) {
      wanted = { kind: 'alert', level };
      next.openLevel = level;
    } else if (
      next.openLevel === 'critical' &&
      def.remindAfterHours !== null &&
      prev.lastAlertAt !== null &&
      now.getTime() - prev.lastAlertAt.getTime() >= def.remindAfterHours * 3_600_000
    ) {
      wanted = { kind: 'alert', level: 'critical', reminder: true };
    }
  } else if (!bad && next.openLevel !== null && next.goodStreak >= def.resolveAfter) {
    wanted = { kind: 'resolve' };
    next.openLevel = null;
  }
  if (wanted.kind === 'none') {
    // Nothing owed any more (back to normal with nothing open): a hold ends.
    if (!bad && next.openLevel === null) next.held = false;
    return { next, action: wanted };
  }
  const would = wanted.kind === 'alert' ? 'alert' : 'resolve';
  const lvl = wanted.kind === 'alert' ? { level: wanted.level } : {};
  const muted = settings.mutedUntil !== null && settings.mutedUntil.getTime() > now.getTime();
  if (muted || next.sendsInWindow >= def.maxSendsPerWindow) {
    next.openLevel = openBefore;
    const first = !prev.held;
    next.held = true;
    return {
      next,
      action: first
        ? { kind: 'suppressed', reason: muted ? 'muted' : 'flapping', would, ...lvl }
        : { kind: 'none' },
    };
  }
  next.held = false;
  next.sendsInWindow += 1;
  // A reminder restarts the clock too: the next one comes `remindAfterHours` later.
  next.lastAlertAt = now;
  return { next, action: wanted };
}

/**
 * Which channels carry a message. Critical (or warnings when the admin chose `warn`) go to WhatsApp; email and the bell
 * always. A "resolved" message goes to WhatsApp only when the incident had reached that level.
 */
export function opsChannelsFor(
  action: Extract<OpsAction, { kind: 'alert' } | { kind: 'resolve' }>,
  incidentLevel: OpsAlertLevel,
  whatsappMinLevel: OpsAlertLevel,
): { whatsapp: boolean; email: boolean; bell: boolean } {
  const level = action.kind === 'alert' ? action.level : incidentLevel;
  return { whatsapp: rank(level) >= rank(whatsappMinLevel), email: true, bell: true };
}

// ── API shapes (`/v1/admin/ops-health`) ──────────────────────────────────────────────────────────────────────

const Threshold = z.number().min(0).max(1_000_000);

export const OpsMonitorSettingsInput = z
  .object({
    code: z.enum(OPS_MONITOR_CODES as [OpsMonitorCode, ...OpsMonitorCode[]]),
    /** Null = critical only. */
    warn: Threshold.nullable(),
    critical: Threshold,
    enabled: z.boolean(),
    /** Null when no settings row exists yet. */
    expectedVersion: VersionInt.nullable(),
  })
  .strict()
  .refine(
    (v) =>
      v.warn === null ||
      (OPS_MONITORS[v.code].direction === 'above' ? v.warn < v.critical : v.warn > v.critical),
    { path: ['warn'], error: 'OPS_THRESHOLD_ORDER' },
  );
export type OpsMonitorSettingsInputDto = z.infer<typeof OpsMonitorSettingsInput>;

export const OpsMuteInput = z
  .object({
    code: z.enum(OPS_MONITOR_CODES as [OpsMonitorCode, ...OpsMonitorCode[]]),
    /** 0 = unmute. */
    hours: z.number().int().min(0).max(168),
    expectedVersion: VersionInt.nullable(),
  })
  .strict();
export type OpsMuteInputDto = z.infer<typeof OpsMuteInput>;

/** E.164 (users.phone format). The founder's numbers live only in the database and the server env, never in code. */
export const E164 = z.string().regex(/^\+[1-9][0-9]{7,14}$/);

export const OpsAlertConfigInput = z
  .object({
    whatsapp: z.array(E164).max(5),
    whatsappMinLevel: z.enum(OPS_ALERT_LEVELS),
    expectedVersion: VersionInt,
  })
  .strict();
export type OpsAlertConfigInputDto = z.infer<typeof OpsAlertConfigInput>;

export const OpsMonitorView = z.object({
  code: z.enum(OPS_MONITOR_CODES as [OpsMonitorCode, ...OpsMonitorCode[]]),
  group: z.enum(OPS_GROUPS),
  unit: z.enum(['pct', 'seconds', 'count', 'days', 'ms', 'bp', 'state']),
  direction: z.enum(['above', 'below']),
  kind: z.enum(['limit', 'incident']),
  level: z.enum(OPS_LEVELS),
  value: z.number().nullable(),
  checkedAt: z.string().nullable(),
  openLevel: z.enum(OPS_ALERT_LEVELS).nullable(),
  lastAlertAt: z.string().nullable(),
  warn: z.number().nullable(),
  critical: z.number(),
  defaultWarn: z.number().nullable(),
  defaultCritical: z.number(),
  enabled: z.boolean(),
  mutedUntil: z.string().nullable(),
  settingsVersion: z.number().int().nullable(),
});
export type OpsMonitorViewDto = z.infer<typeof OpsMonitorView>;

export const OpsHealthView = z.object({
  /** Last worker heartbeat (null = never seen). */
  workerSeenAt: z.string().nullable(),
  monitors: z.array(OpsMonitorView),
  config: z.object({
    /** Masked (+91•••••0001): the full numbers are only sent back to people who can edit them. */
    whatsapp: z.array(z.string()),
    whatsappMinLevel: z.enum(OPS_ALERT_LEVELS),
    version: z.number().int(),
    /** Recipients also come from the server (OPS_ALERT_* env); counts only. */
    envWhatsapp: z.number().int(),
    envEmail: z.number().int(),
    channels: z.object({ whatsapp: z.boolean(), email: z.boolean() }),
  }),
  recent: z.array(
    z.object({
      code: z.enum(OPS_MONITOR_CODES as [OpsMonitorCode, ...OpsMonitorCode[]]),
      kind: z.enum(['alert', 'resolve', 'suppressed']),
      level: z.enum(OPS_ALERT_LEVELS).nullable(),
      whatsapp: z.string(),
      email: z.string(),
      at: z.string(),
    }),
  ),
  canEdit: z.boolean(),
});
export type OpsHealthViewDto = z.infer<typeof OpsHealthView>;

/** A versioned save. */
export const OpsSaved = z.object({ version: z.number().int() });
/** A mute saved: the version and when it ends (null = unmuted). */
export const OpsMuteSaved = OpsSaved.extend({ mutedUntil: z.string().nullable() });

/** `+919876500001` → `+91•••••0001` (pages and logs never show a whole number). */
export function maskPhone(e164: string): string {
  return e164.length > 7 ? `${e164.slice(0, 3)}•••••${e164.slice(-4)}` : '•••';
}
/** `founder@example.com` → `f•••@example.com`. */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  return at > 0 ? `${email.slice(0, 1)}•••${email.slice(at)}` : '•••';
}
