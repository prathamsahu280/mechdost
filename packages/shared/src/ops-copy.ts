/**
 * SERVER ONLY (reads the locale files): the words of an ops alert in the recipient's language, from the same
 * `opsHealth` keys the admin page shows (hard rule 10). Every phrase here becomes a WhatsApp template variable, so each
 * stays short, on one line, and is a fixed phrase or a number (never user text): `whatsAppParamProblem` must pass.
 */
import en from './i18n/en.json';
import hi from './i18n/hi.json';
import { OPS_MONITORS, type OpsAlertLevel, type OpsMonitorCode } from './ops-alerts';

type Locale = 'en' | 'hi';
type Copy = Record<string, string>;
const tree = (locale: Locale): Copy => (locale === 'hi' ? hi.opsHealth : en.opsHealth);
const fill = (s: string, vars: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

const ACTION: Record<OpsMonitorCode, string> = {
  resend_emails_month_pct: 'act_resend',
  resend_emails_day_pct: 'act_resend',
  supabase_db_pct: 'act_storage',
  supabase_storage_pct: 'act_storage',
  r2_storage_pct: 'act_storage',
  r2_class_a_ops_pct: 'act_limit',
  r2_class_b_ops_pct: 'act_limit',
  ai_assistant_cap_pct: 'act_ai',
  whatsapp_tier_pct: 'act_whatsapp_tier',
  server_disk_pct: 'act_disk',
  server_memory_pct: 'act_memory',
  server_load_pct: 'act_load',
  db_reachable_state: 'act_db_down',
  db_connections_pct: 'act_db_conn',
  worker_heartbeat_seconds: 'act_worker',
  worker_sweep_stuck_seconds: 'act_sweep',
  outbox_oldest_seconds: 'act_outbox',
  outbox_failed_hour_count: 'act_outbox_failed',
  whatsapp_quality_state: 'act_wa_quality',
  whatsapp_token_days: 'act_wa_token',
  api_5xx_rate_bp: 'act_5xx',
  api_p95_ms: 'act_p95',
  razorpay_webhook_failures_count: 'act_razorpay',
  tls_web_days: 'act_tls',
  tls_api_days: 'act_tls',
};

export function opsMonitorName(code: OpsMonitorCode, locale: Locale): string {
  return tree(locale)[`m_${code}`] ?? code;
}

export function opsActionText(code: OpsMonitorCode, locale: Locale, resolved = false): string {
  const c = tree(locale);
  return (resolved ? c.act_resolved : c[ACTION[code]]) ?? '';
}

export function opsLevelText(level: OpsAlertLevel | 'resolved', locale: Locale): string {
  return tree(locale)[`level_${level}`] ?? level;
}

const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

/** A reading for people: "92%", "15 min", "5 days left", "not answering", "yellow". Digits stay Latin (design system). */
export function opsValueText(code: OpsMonitorCode, value: number | null, locale: Locale): string {
  const c = tree(locale);
  if (value === null) return c.level_unknown ?? '-';
  const def = OPS_MONITORS[code];
  if (code === 'db_reachable_state') return (value >= 1 ? c.v_db_down : c.v_db_up) ?? '';
  if (code === 'whatsapp_quality_state')
    return c[`v_quality_${String(Math.min(2, Math.max(0, Math.round(value))))}`] ?? '';
  switch (def.unit) {
    case 'pct':
      return fill(c.v_pct ?? '{value}%', { value: num.format(value) });
    case 'seconds':
      return fill(c.v_seconds ?? '{value}', { value: num.format(Math.round(value / 60)) });
    case 'days':
      return fill(c.v_days ?? '{value}', { value: num.format(Math.floor(value)) });
    case 'ms':
      return fill(c.v_ms ?? '{value}', { value: num.format(Math.round(value)) });
    case 'bp':
      return fill(c.v_bp ?? '{value}', { value: num.format(value / 100) });
    case 'count':
    case 'state':
      return fill(c.v_count ?? '{value}', { value: num.format(value) });
  }
}

/** The four WhatsApp variables, in `{{1}}`..`{{4}}` order: level, what, reading, next step. */
export interface OpsMessage {
  level: string;
  what: string;
  value: string;
  action: string;
}

export function opsMessage(
  code: OpsMonitorCode,
  kind: { kind: 'alert'; level: OpsAlertLevel } | { kind: 'resolve' },
  value: number | null,
  locale: Locale,
): OpsMessage {
  const resolved = kind.kind === 'resolve';
  return {
    level: opsLevelText(resolved ? 'resolved' : kind.level, locale),
    what: opsMonitorName(code, locale),
    value: opsValueText(code, value, locale),
    action: opsActionText(code, locale, resolved),
  };
}

/**
 * The in-process outage watchdog's messages (incident 2026-12-11..12). Not a monitor code (those live in the database
 * and die with it): fixed phrases, sent by `apps/api/src/ops/outage-watchdog.ts` straight to Meta and Resend.
 */
export function opsOutageMessage(
  cause: 'errors' | 'db',
  kind: 'alert' | 'resolve',
  count: number,
  locale: Locale,
): OpsMessage {
  const c = tree(locale);
  const what = c[cause === 'db' ? 'outage_what_db' : 'outage_what_errors'] ?? '';
  if (kind === 'resolve')
    return {
      level: opsLevelText('resolved', locale),
      what,
      value: c.outage_value_ok ?? '',
      action: c.act_resolved ?? '',
    };
  return {
    level: opsLevelText('critical', locale),
    what,
    value:
      cause === 'db'
        ? (c.outage_value_db ?? '')
        : fill(c.outage_value_errors ?? '', { count: String(count) }),
    action: c.act_outage ?? '',
  };
}

/** The WhatsApp opt-out alerts (fixed phrases; review 2026-12-16): the index key is missing, an audit row could not be written, or most WhatsApp rows are being skipped as opted out. */
export const OPTOUT_ALERT_CODES = ['optout_key_missing', 'optout_audit_failed', 'optout_skip_spike'] as const;
/**
 * Every alert with fixed phrases that a process sends by itself (`apps/api/src/ops/fixed-alert.ts`). `code_reports_full`: the hourly
 * limit for everybody on "who asked for a code" is reached (spec 13), so the staff list may hold numbers of people who never asked.
 */
export const FIXED_ALERT_CODES = [...OPTOUT_ALERT_CODES, 'code_reports_full'] as const;
export type FixedAlertCode = (typeof FIXED_ALERT_CODES)[number];

export function opsFixedMessage(code: FixedAlertCode, locale: Locale): OpsMessage {
  const c = tree(locale);
  return {
    level: opsLevelText('critical', locale),
    what: c[`${code}_what`] ?? '',
    value: c[`${code}_value`] ?? '',
    action: c[`${code}_action`] ?? '',
  };
}

export type StatusProbe = 'web' | 'api' | 'catalogue' | 'pincode' | 'db';

/** The status report's `site` words: everything fine (with the slowest probe), or which checks failed. */
export function opsStatusSite(
  failed: readonly StatusProbe[],
  slowestMs: number | null,
  locale: Locale,
): string {
  const c = tree(locale);
  if (failed.length === 0)
    return fill(c.status_ok ?? '', { ms: slowestMs === null ? '-' : String(Math.round(slowestMs)) });
  const what = failed.map((p) => c[`status_p_${p}`] ?? p).join(', ');
  return fill(c.status_down ?? '', { what });
}

export function opsStatusDbDown(locale: Locale): string {
  return tree(locale).status_db_down ?? '';
}

export function opsStatusNoData(locale: Locale): string {
  return tree(locale).status_no_data ?? '-';
}
