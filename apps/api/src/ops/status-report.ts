/**
 * Periodic status report (founder 2026-12-13: "report to me on whatsapp every like 2 hours or so that the website is
 * properly working and how many visitors/new users signed up"). Every `hours` hours between 08:00 and 22:00 IST to the
 * owner WhatsApp numbers, plus an email summary at 22:00 IST. Numbers only, no personal data.
 *
 * It reads the database for the counts but never depends on it to speak: when the database does not answer within its
 * deadline, the report still goes out and says so ("database not answering"). Sent through the direct ops sender
 * (Meta and Resend), never the outbox. WhatsApp waits for Meta's approval of `ops_status_report` (the stored template
 * status): until then only the email is sent and `status_report_whatsapp_waiting` is logged. Deduplicated per slot.
 */
import { opsStatusDbDown, opsStatusNoData, opsStatusSite, type StatusProbe } from '@mechdost/shared/ops-copy';
import { istDateString, istParts, istStartOfDay } from '@mechdost/shared/time';
import { log } from '../logger';
import { withDeadline } from '../notify/deadline';
import type { OpsRecipients, OpsSender } from './sender';

export interface StatusCounts {
  visitors: number;
  signups: number;
  orders: number;
  roadside: number;
  applications: number;
}

export interface Slot {
  key: string;
  whatsapp: boolean;
  email: boolean;
  /** "HH:00" in IST. */
  label: string;
}

export const FIRST_HOUR = 8;
export const LAST_HOUR = 22;
/** A tick may land this many minutes after the hour (ticks are every 5 minutes; a restart may be late). */
const GRACE_MINUTES = 20;

/** The slot that is due at `now`, or null: WhatsApp at 08, 08+N, ... up to 22 IST; the daily email at 22. */
export function dueSlot(now: Date, hours: number, whatsappOn: boolean): Slot | null {
  const p = istParts(now);
  if (p.minute >= GRACE_MINUTES) return null;
  const onHour =
    p.hour >= FIRST_HOUR && p.hour <= LAST_HOUR && (p.hour - FIRST_HOUR) % Math.max(1, hours) === 0;
  const whatsapp = whatsappOn && onHour;
  const email = p.hour === LAST_HOUR;
  if (!whatsapp && !email) return null;
  return {
    key: `${istDateString(now)}-${String(p.hour)}`,
    whatsapp,
    email,
    label: `${String(p.hour).padStart(2, '0')}:00`,
  };
}

export interface ProbeResult {
  name: StatusProbe;
  ok: boolean;
  ms: number;
}

export interface StatusReportDeps {
  sender: Pick<OpsSender, 'send'>;
  recipients: () => Promise<OpsRecipients>;
  readSettings: () => Promise<{ enabled: boolean; hours: number }>;
  readCounts: (from: Date, to: Date) => Promise<StatusCounts>;
  /** Meta approval of `ops_status_report` (en), from the stored template status; null = not known. */
  templateApproved: () => Promise<boolean | null>;
  probes: () => Promise<ProbeResult[]>;
  now?: () => Date;
  dbDeadlineMs?: number;
}

export function createStatusReport(deps: StatusReportDeps) {
  const now = deps.now ?? (() => new Date());
  const deadline = deps.dbDeadlineMs ?? 15_000;
  let lastKey: string | null = null;
  let approved: boolean | null = null;
  let running = false;

  async function run(slot: Slot, hours: number, at: Date): Promise<boolean> {
    let counts: { last: StatusCounts; today: StatusCounts } | null = null;
    try {
      counts = await withDeadline(deadline, 'status_counts', async () => ({
        last: await deps.readCounts(new Date(at.getTime() - hours * 3_600_000), at),
        today: await deps.readCounts(istStartOfDay(istDateString(at)), at),
      }));
    } catch {
      counts = null;
    }
    const results = await deps.probes().catch(() => [] as ProbeResult[]);
    const failed: StatusProbe[] = results.filter((r) => !r.ok).map((r) => r.name);
    if (counts === null) failed.push('db');
    const slowest = results.length > 0 ? Math.max(...results.map((r) => r.ms)) : null;
    // WhatsApp approval is read when the database answers; when it does not, the last known value (default: try).
    if (counts !== null) approved = await deps.templateApproved().catch(() => approved);
    const channels = { whatsapp: slot.whatsapp && approved !== false, email: slot.email };
    if (slot.whatsapp && approved === false)
      log('info', 'status_report_whatsapp_waiting', { slot: slot.key });
    if (!channels.whatsapp && !channels.email) return false;
    const n = (v: number | undefined, l: 'en' | 'hi') =>
      counts === null ? opsStatusNoData(l) : String(v ?? 0);
    const recipients = await deps.recipients();
    const res = await deps.sender.send({
      code: 'status_report',
      template: 'report',
      channels,
      recipients,
      key: `status-${slot.key}`,
      message: (l) => ({
        when: slot.label,
        site:
          counts === null && results.length === 0 ? opsStatusDbDown(l) : opsStatusSite(failed, slowest, l),
        visitorsLast: n(counts?.last.visitors, l),
        signupsLast: n(counts?.last.signups, l),
        ordersLast: n(counts?.last.orders, l),
        roadsideLast: n(counts?.last.roadside, l),
        visitorsToday: n(counts?.today.visitors, l),
        signupsToday: n(counts?.today.signups, l),
        ordersToday: n(counts?.today.orders, l),
      }),
    });
    log('info', 'status_report_sent', { slot: slot.key, failed: failed.length, ...res });
    return true;
  }

  return {
    /** Every 5 minutes. Never throws; one report per slot. */
    async tick(): Promise<'sent' | 'none'> {
      if (running) return 'none';
      running = true;
      try {
        const at = now();
        const cfg = await withDeadline(5_000, 'status_settings', deps.readSettings).catch(() => ({
          enabled: true,
          hours: 2,
        }));
        if (!cfg.enabled) return 'none';
        const slot = dueSlot(at, cfg.hours, true);
        if (!slot || slot.key === lastKey) return 'none';
        lastKey = slot.key;
        return (await run(slot, cfg.hours, at)) ? 'sent' : 'none';
      } catch (err) {
        log('warn', 'status_report_failed', { reason: err instanceof Error ? err.name : 'error' });
        return 'none';
      } finally {
        running = false;
      }
    },
    start(everyMs = 300_000): () => void {
      const t = setInterval(() => {
        void this.tick();
      }, everyMs);
      t.unref();
      return () => {
        clearInterval(t);
      };
    },
  };
}
