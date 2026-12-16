/**
 * The worker's readings for one ops round (founder 2026-12-02; runbook monitoring.md "Ops alerts"). Every probe has
 * its own deadline and failure path: a failure is `null` ("Not measured", never green); a probe that is not set up on
 * this server (no WhatsApp keys, no TLS hosts, no AI cap) gives no reading at all. All database reads are indexed
 * counts or the latest Usage & limits snapshot; nothing here writes.
 */
import { cpus, loadavg } from 'node:os';
import {
  assistantSpendToday,
  countSentEmails,
  effectiveUsageLimit,
  globalIntSetting,
  opsDatabaseBytes,
  opsDbPing,
  opsDbConnectionsPct,
  opsOutboxFailedLastHour,
  opsOutboxOldestSeconds,
  opsWhatsAppRecipients24h,
  readOpsApiWindow,
  readUsageLimitOverrides,
  usageView,
  type Tx,
} from '@mechdost/db/repo';
import { usagePercent, type UsageMetricCode } from '@mechdost/shared/usage';
import type { OpsMonitorCode } from '@mechdost/shared/ops-alerts';
import { paiseToMicro } from '../assistant/runtime';
import { withDeadline } from '../notify/deadline';
import { measureServer, type ServerProbes } from '../usage/server';
import { cachedProbe, tlsDaysLeft, whatsAppHealth, type WhatsAppHealth } from './probes';
import type { OpsReading } from './runner';

export interface ReadingSources {
  db: Tx;
  diskPath: string;
  /** Channels the dispatcher sends (rows for a channel without its key wait by design). */
  outboxChannels: readonly string[];
  /** Longest in-flight time of the watched sweeps, ms (0 = none running). */
  sweepInFlightMs: () => number;
  whatsapp: { phoneNumberId: string; accessToken: string; apiVersion: string } | null;
  tlsHosts: readonly string[];
  fetchImpl?: typeof fetch;
  serverProbes?: ServerProbes;
  load?: () => { load5: number; cores: number };
}

/** The database answers `select 1` within 10 s. */
export async function probeDb(db: Tx, ms = 10_000): Promise<boolean> {
  try {
    await withDeadline(ms, 'ops_db_probe', () => opsDbPing(db));
    return true;
  } catch {
    return false;
  }
}

const USAGE_PCT: [OpsMonitorCode, UsageMetricCode][] = [
  ['supabase_storage_pct', 'supabase_storage_bytes'],
  ['r2_storage_pct', 'r2_storage_bytes'],
  ['r2_class_a_ops_pct', 'r2_class_a_ops_month_count'],
  ['r2_class_b_ops_pct', 'r2_class_b_ops_month_count'],
];

export function createReadingCollector(src: ReadingSources) {
  const wa = src.whatsapp;
  const waHealth = wa
    ? cachedProbe<WhatsAppHealth>(3_600_000, () => whatsAppHealth(wa, new Date(), src.fetchImpl))
    : null;
  const tls = src.tlsHosts.map((host) => ({
    host,
    code: host.startsWith('api.') ? ('tls_api_days' as const) : ('tls_web_days' as const),
    // The value is "days left at the time it was read", corrected for the time since.
    read: cachedProbe(6 * 3_600_000, async () => ({
      days: await tlsDaysLeft(host, new Date()),
      at: Date.now(),
    })),
  }));
  const load =
    src.load ??
    (() => ({
      load5: loadavg()[1] ?? 0,
      cores: Math.max(1, cpus().length),
    }));

  /** One guarded probe: its readings, or `null` values for its codes when it fails or overruns. */
  const guard = async (codes: OpsMonitorCode[], ms: number, fn: () => Promise<OpsReading[]>) => {
    try {
      return await withDeadline(ms, 'ops_probe', fn);
    } catch {
      return codes.map((code) => ({ code, value: null }));
    }
  };

  return async function collect(now: Date): Promise<OpsReading[]> {
    const db = src.db;
    const parts = await Promise.all([
      // Free plans: Resend (fresh), the Supabase database (fresh), the rest from the last Usage & limits check.
      guard(['resend_emails_month_pct', 'resend_emails_day_pct', 'supabase_db_pct'], 15_000, async () => {
        const [sent, overrides, bytes] = await Promise.all([
          countSentEmails(db, now),
          readUsageLimitOverrides(db),
          opsDatabaseBytes(db),
        ]);
        const pct = (metric: UsageMetricCode, value: number) => {
          const row = overrides.get(metric);
          if (row && !row.alerts) return null;
          return usagePercent(value, effectiveUsageLimit(metric, row?.limitValue, null));
        };
        return [
          { code: 'resend_emails_month_pct' as const, value: pct('resend_emails_month_count', sent.month) },
          { code: 'resend_emails_day_pct' as const, value: pct('resend_emails_day_count', sent.day) },
          { code: 'supabase_db_pct' as const, value: pct('supabase_db_bytes', bytes) },
        ];
      }),
      guard(
        USAGE_PCT.map(([c]) => c),
        15_000,
        async () => {
          const view = await usageView(db, { canEdit: false, now });
          return USAGE_PCT.flatMap(([code, metric]) => {
            const m = view.metrics.find((x) => x.code === metric);
            // Not measured yet (R2 not set up, no daily check yet): no reading.
            const value = m?.alerts ? m.value : null;
            return value === null || !m ? [] : [{ code, value: m.percent }];
          });
        },
      ),
      // The server.
      guard(['server_disk_pct', 'server_memory_pct'], 5_000, async () => {
        const s = await measureServer(src.diskPath, src.serverProbes);
        return [
          {
            code: 'server_disk_pct' as const,
            value: s.disk ? usagePercent(s.disk.used, s.disk.total) : null,
          },
          {
            code: 'server_memory_pct' as const,
            value: s.memory ? usagePercent(s.memory.used, s.memory.total) : null,
          },
        ];
      }),
      Promise.resolve().then(() => {
        const l = load();
        return [{ code: 'server_load_pct' as const, value: Math.round((l.load5 / l.cores) * 1000) / 10 }];
      }),
      Promise.resolve([
        { code: 'worker_sweep_stuck_seconds' as const, value: Math.round(src.sweepInFlightMs() / 1000) },
      ]),
      // Database and outbox.
      guard(['db_connections_pct'], 10_000, async () => [
        { code: 'db_connections_pct', value: await opsDbConnectionsPct(db) },
      ]),
      guard(['outbox_oldest_seconds', 'outbox_failed_hour_count'], 10_000, async () => [
        { code: 'outbox_oldest_seconds', value: await opsOutboxOldestSeconds(db, src.outboxChannels, now) },
        { code: 'outbox_failed_hour_count', value: await opsOutboxFailedLastHour(db, now) },
      ]),
      // The API's own numbers, flushed by every API instance each minute.
      guard(['api_5xx_rate_bp', 'api_p95_ms', 'razorpay_webhook_failures_count'], 10_000, async () => {
        const w = await readOpsApiWindow(db, now, 5);
        if (w.samples === 0) return []; // the API is not reporting: the outage watchdog covers a dead API
        const enough = w.requests >= 20;
        return [
          { code: 'api_5xx_rate_bp', value: enough ? Math.round((w.errors5xx / w.requests) * 10_000) : 0 },
          { code: 'api_p95_ms', value: enough ? w.p95Ms : 0 },
          { code: 'razorpay_webhook_failures_count', value: w.webhookFailures },
        ];
      }),
      // The assistant's daily cost cap (Admin -> Settings; 0 = no cap, nothing to watch).
      guard(['ai_assistant_cap_pct'], 10_000, async () => {
        const capPaise = await globalIntSetting(db, 'assistant.daily_cost_cap_paise');
        if (capPaise <= 0) return [];
        const spentMicroPaise = await assistantSpendToday(db, now);
        return [
          { code: 'ai_assistant_cap_pct', value: usagePercent(spentMicroPaise, paiseToMicro(capPaise)) },
        ];
      }),
      // WhatsApp: the number's quality, today's unique recipients against the tier, the token's expiry.
      waHealth
        ? guard(['whatsapp_quality_state', 'whatsapp_tier_pct', 'whatsapp_token_days'], 20_000, async () => {
            const h = await waHealth();
            const out: OpsReading[] = [{ code: 'whatsapp_quality_state', value: h?.quality ?? null }];
            if (h?.tierLimit)
              out.push({
                code: 'whatsapp_tier_pct',
                value: usagePercent(await opsWhatsAppRecipients24h(db, now), h.tierLimit),
              });
            // A never-expiring System User token has no expiry to watch.
            if (h && h.tokenDays !== null) out.push({ code: 'whatsapp_token_days', value: h.tokenDays });
            return out;
          })
        : Promise.resolve([]),
      // Certificates: the soonest expiry per kind (website / API).
      ...tls.map((t) =>
        guard([t.code], 15_000, async () => {
          const r = await t.read();
          return [{ code: t.code, value: r ? r.days - (Date.now() - r.at) / 86_400_000 : null }];
        }),
      ),
    ]);
    // Several hosts of one kind: keep the worst (fewest days).
    const byCode = new Map<OpsMonitorCode, number | null>();
    for (const r of parts.flat()) {
      const prev = byCode.get(r.code);
      if (prev === undefined || prev === null) byCode.set(r.code, r.value);
      else if (r.value !== null)
        byCode.set(r.code, r.code.startsWith('tls_') ? Math.min(prev, r.value) : r.value);
    }
    return [...byCode].map(([code, value]) => ({ code, value }));
  };
}
