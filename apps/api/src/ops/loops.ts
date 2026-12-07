/**
 * The timers of the ops alerts (founder 2026-12-02; runbook monitoring.md "Ops alerts").
 * - Worker: a heartbeat every minute, and one round every 5 minutes (first one 60 s after start).
 * - API: its request numbers flushed every minute, and the worker's heartbeat checked every 5 minutes, so a dead
 *   worker is still reported (the worker cannot report its own death; the GitHub watchdog covers a dead server).
 * Every step runs one at a time, with deadlines, and never throws into the process.
 */
import {
  beatOpsHeartbeat,
  insertOpsApiSample,
  purgeOpsApiSamples,
  readOpsHeartbeat,
} from '@mechdost/db/repo';
import { log, safeError } from '../logger';
import { withDeadline } from '../notify/deadline';
import type { ApiMetrics } from './api-metrics';
import { probeDb } from './readings';
import {
  createDbReachableWatch,
  deliverOpsDecisions,
  runOpsRound,
  type OpsReading,
  type OpsRunnerDeps,
} from './runner';
import type { OpsRecipients } from './sender';
import { applyOpsReadings } from '@mechdost/db/repo';

const MINUTE = 60_000;

/**
 * Counts failures in a row and calls `onStuck` once when they reach `limit` (founder 2026-12-07: after a deploy the
 * worker's connections broke and nothing ran until a manual restart). A success starts the count again.
 */
export function createStuckCounter(limit: number, onStuck: () => void) {
  let failures = 0;
  let fired = false;
  return {
    ok() {
      failures = 0;
    },
    fail() {
      failures += 1;
      if (failures >= limit && !fired) {
        fired = true;
        onStuck();
      }
    },
  };
}

export function startWorkerOps(
  deps: OpsRunnerDeps & {
    collect: (now: Date) => Promise<OpsReading[]>;
    roundMs?: number;
    /** The database did not answer: swap the pool for a fresh one before the next round. */
    onDbUnreachable?: () => Promise<void>;
    /** The heartbeat's own database (live 2026-12-07: behind the round's ~10 readings on a 1-connection pool it timed out). */
    heartbeatDb?: () => OpsRunnerDeps['db'];
    /** A heartbeat failed: swap the heartbeat's own pool (never the round's, mid-round). */
    onHeartbeatFailed?: () => Promise<void>;
    /** The heartbeat failed `stuckAfter` times in a row (default 3, one a minute): the process should restart. */
    onHeartbeatStuck?: () => void;
    stuckAfter?: number;
  },
) {
  const dbWatch = createDbReachableWatch();
  const lastRecipients: { value: OpsRecipients | undefined } = { value: undefined };
  let running = false;
  let lastPurge = 0;
  const round = async () => {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      const reachable = await probeDb(deps.db);
      if (!reachable) await deps.onDbUnreachable?.().catch(() => undefined);
      const readings = reachable ? await deps.collect(now) : [];
      const r = await runOpsRound(deps, { readings, dbReachable: reachable, dbWatch, lastRecipients });
      log('info', 'ops_round', { readings: readings.length, ...r });
      if (reachable && now.getTime() - lastPurge > 6 * 3_600_000) {
        lastPurge = now.getTime();
        await withDeadline(30_000, 'ops_purge', () =>
          purgeOpsApiSamples(deps.db, new Date(now.getTime() - 2 * 86_400_000)),
        );
      }
    } catch (err) {
      log('error', 'ops_round_failed', safeError(err));
    } finally {
      running = false;
    }
  };
  const stuck = createStuckCounter(deps.stuckAfter ?? 3, () => deps.onHeartbeatStuck?.());
  const beat = () => {
    void withDeadline(15_000, 'ops_heartbeat', () =>
      beatOpsHeartbeat(deps.heartbeatDb?.() ?? deps.db, 'worker'),
    ).then(
      () => {
        stuck.ok();
      },
      (err: unknown) => {
        log('warn', 'ops_heartbeat_failed', safeError(err));
        stuck.fail();
        // A dead connection is swapped for a fresh one before the next beat (live 2026-12-07); a restart is the last resort.
        void deps.onHeartbeatFailed?.().catch(() => undefined);
      },
    );
  };
  beat();
  const beatTimer = setInterval(beat, MINUTE);
  const start = setTimeout(() => void round(), MINUTE);
  const timer = setInterval(() => void round(), deps.roundMs ?? 5 * MINUTE);
  for (const t of [beatTimer, start, timer]) t.unref();
  return {
    round,
    stop() {
      clearInterval(beatTimer);
      clearTimeout(start);
      clearInterval(timer);
    },
  };
}

export function startApiOps(deps: OpsRunnerDeps & { metrics: ApiMetrics; checkMs?: number }) {
  let flushing = false;
  const flush = () => {
    if (flushing) return;
    const sample = deps.metrics.take(new Date());
    if (!sample) return;
    flushing = true;
    void withDeadline(15_000, 'ops_flush', () => insertOpsApiSample(deps.db, sample))
      .catch((err: unknown) => {
        log('warn', 'ops_api_flush_failed', safeError(err));
      })
      .finally(() => {
        flushing = false;
      });
  };
  let checking = false;
  const checkWorker = async () => {
    if (checking) return;
    checking = true;
    try {
      const now = new Date();
      const seen = await withDeadline(15_000, 'ops_worker_seen', () => readOpsHeartbeat(deps.db, 'worker'));
      // Never seen (a fresh database): nothing to compare yet.
      if (!seen) return;
      const age = Math.max(0, Math.round((now.getTime() - seen.getTime()) / 1000));
      const decisions = await withDeadline(20_000, 'ops_apply', () =>
        applyOpsReadings(deps.db, [{ code: 'worker_heartbeat_seconds', value: age }], now),
      );
      await deliverOpsDecisions(deps, decisions);
    } catch (err) {
      log('warn', 'ops_worker_check_failed', safeError(err));
    } finally {
      checking = false;
    }
  };
  const flushTimer = setInterval(flush, MINUTE);
  const checkTimer = setInterval(() => void checkWorker(), deps.checkMs ?? 5 * MINUTE);
  flushTimer.unref();
  checkTimer.unref();
  return {
    checkWorker,
    stop() {
      clearInterval(flushTimer);
      clearInterval(checkTimer);
      flush();
    },
  };
}
