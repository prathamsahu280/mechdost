/**
 * In-process outage watchdog (incident 2026-12-11..12: 11,253 x 504 over ~30 h and nobody was told, because the ops
 * monitor read its numbers from the database that was the thing failing).
 *
 * Everything here is memory: request counts come from the request log (`requestWindow`), the database state from the
 * deep health probe (`ops/db-health.ts`), and the message goes DIRECTLY to Meta and Resend through `ops/sender.ts`
 * (never the notification outbox, never a table). One alert per incident, one recovery message.
 *   - errors: more than 20 x 504 in 5 minutes, or more than 30 % of at least 20 requests answered 5xx;
 *   - db: the deep health check failing on 2 ticks in a row.
 * Recovery: 2 ticks in a row with no 504 and no 5xx spike in the last 2 minutes and a healthy database.
 */
import { opsOutageMessage } from '@mechdost/shared/ops-copy';
import { log } from '../logger';
import type { DbState } from './db-health';
import type { OpsRecipients, OpsSender } from './sender';

const MINUTE = 60_000;

export function createRequestWindow(now: () => number = Date.now) {
  const buckets = new Map<number, { total: number; e504: number; e5xx: number }>();
  const prune = (minute: number) => {
    for (const k of buckets.keys()) if (k < minute - 6) buckets.delete(k);
  };
  return {
    record(status: number) {
      const m = Math.floor(now() / MINUTE);
      const b = buckets.get(m) ?? { total: 0, e504: 0, e5xx: 0 };
      b.total += 1;
      if (status >= 500) b.e5xx += 1;
      if (status === 504) b.e504 += 1;
      buckets.set(m, b);
      prune(m);
    },
    /** The last `minutes` minutes including the current one. */
    sum(minutes: number) {
      const m = Math.floor(now() / MINUTE);
      const out = { total: 0, e504: 0, e5xx: 0 };
      for (const [k, b] of buckets)
        if (k > m - minutes) {
          out.total += b.total;
          out.e504 += b.e504;
          out.e5xx += b.e5xx;
        }
      return out;
    },
  };
}

/** The process-wide window the request log writes to. */
export const requestWindow = createRequestWindow();

export const OUTAGE_504_LIMIT = 20;
export const OUTAGE_5XX_SHARE = 0.3;
export const OUTAGE_MIN_REQUESTS = 20;

export function createOutageWatchdog(deps: {
  window: ReturnType<typeof createRequestWindow>;
  dbState: () => DbState | null;
  sender: Pick<OpsSender, 'send'>;
  recipients: OpsRecipients;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  let open: 'errors' | 'db' | null = null;
  let dbBad = 0;
  let calm = 0;
  let sending = false;

  async function notify(kind: 'alert' | 'resolve', cause: 'errors' | 'db', count: number) {
    sending = true;
    try {
      const res = await deps.sender.send({
        code: `outage_${cause}`,
        message: (locale) => opsOutageMessage(cause, kind, count, locale),
        channels: { whatsapp: true, email: true },
        recipients: deps.recipients,
        key: `outage-${cause}-${kind}-${String(now())}`,
      });
      log(kind === 'alert' ? 'error' : 'warn', 'outage_watchdog_notified', { cause, kind, ...res });
    } catch {
      log('warn', 'outage_watchdog_notify_failed', { cause, kind });
    } finally {
      sending = false;
    }
  }

  return {
    /** Once a minute. Never throws. */
    async tick(): Promise<void> {
      if (sending) return;
      const five = deps.window.sum(5);
      const two = deps.window.sum(2);
      const state = deps.dbState();
      dbBad = state !== null && state !== 'ok' ? dbBad + 1 : 0;
      const bad = (w: { total: number; e504: number; e5xx: number }) =>
        w.e504 > 0 || (w.total >= OUTAGE_MIN_REQUESTS && w.e5xx / w.total > OUTAGE_5XX_SHARE);
      // The 5 minute numbers decide, but only while the last 2 minutes still show errors (no re-alert for a storm that ended).
      const errorSpike =
        (five.e504 > OUTAGE_504_LIMIT ||
          (five.total >= OUTAGE_MIN_REQUESTS && five.e5xx / five.total > OUTAGE_5XX_SHARE)) &&
        bad(two);
      const cause = dbBad >= 2 ? 'db' : errorSpike ? 'errors' : null;
      if (!open) {
        if (cause) {
          open = cause;
          calm = 0;
          await notify('alert', cause, five.e504 || five.e5xx);
        }
        return;
      }
      // Open incident: recovery is judged on the last 2 minutes only (the 5 minute window still holds the storm).
      const quiet = !bad(two);
      calm = quiet && dbBad === 0 ? calm + 1 : 0;
      if (calm >= 2) {
        const was = open;
        open = null;
        calm = 0;
        await notify('resolve', was, 0);
      }
    },
    get open() {
      return open;
    },
    start(everyMs = MINUTE): () => void {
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
