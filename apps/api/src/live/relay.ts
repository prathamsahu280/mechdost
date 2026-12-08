import {
  claimLiveBatch,
  claimLiveRevocations,
  liveRelayDue,
  markLiveRevocationsDone,
  markLiveSent,
  rearmRevocationsFor,
  oldestPendingLiveMs,
  purgeSentLive,
  resolveLiveRecipients,
  type Tx,
} from '@mechdost/db/repo';
import { log, safeError } from '../logger';
import type { LiveDelivery, LivePublisher } from './publisher';

/**
 * Live relay (decision 2026-11-01): claim → resolve recipients from Postgres → publish → mark sent. Runs in the
 * always-on worker, not in request handlers (the API stays stateless). At-least-once: if publishing fails the rows
 * stay unsent and come back when their lease lapses; clients drop duplicates with the version gate.
 */
/**
 * A publish may not run longer than this; the rows then stay unsent and are retried after the lease. Kept well
 * below REWIPE_SECONDS (120 s) so the second wipe pass always lands after any publish that started before an
 * access change.
 */
export const PUBLISH_TIMEOUT_MS = 20_000;

export class PublishTimeoutError extends Error {
  constructor() {
    super('live publish timed out');
    this.name = 'PublishTimeoutError';
  }
}

export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new PublishTimeoutError());
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export interface RelayResult {
  claimed: number;
  delivered: number;
}

/**
 * Wipes what people who lost access could still read (security review follow-ups). Each wipe repeats after
 * REWIPE_SECONDS (see `claimLiveRevocations`) so a ping published by an in-flight pass is removed as well.
 */
export async function revokeOnce(db: Tx, publisher: LivePublisher): Promise<number> {
  const rows = await claimLiveRevocations(db);
  if (rows.length === 0) return 0;
  await publisher.forget(rows.map((r) => ({ firebaseUid: r.firebaseUid, node: r.node })));
  await markLiveRevocationsDone(db, rows);
  return rows.length;
}

export async function relayOnce(db: Tx, publisher: LivePublisher, limit = 200): Promise<RelayResult> {
  await revokeOnce(db, publisher);
  const rows = await claimLiveBatch(db, { limit });
  if (rows.length === 0) return { claimed: 0, delivered: 0 };
  const byTopic = new Map<string, string[]>();
  for (const topic of new Set(rows.map((r) => r.topic))) {
    byTopic.set(
      topic,
      (await resolveLiveRecipients(db, topic)).map((r) => r.firebaseUid),
    );
  }
  const batch: LiveDelivery[] = rows.map((r) => ({ recipients: byTopic.get(r.topic) ?? [], ping: r.ping }));
  try {
    await withTimeout(publisher.publish(batch), PUBLISH_TIMEOUT_MS);
  } catch (err) {
    // The cap stops our wait, not Firebase's write, which may still land: re-arm the wipes that concern these
    // recipients so another pass runs after it could have arrived. Rows stay unsent and retry after the lease.
    if (err instanceof PublishTimeoutError) {
      await rearmRevocationsFor(
        db,
        batch.flatMap((d) => d.recipients),
      );
    }
    throw err;
  }
  // Access may have ended while this batch was in flight: wipe again after publishing (the second pass, two
  // minutes later, covers other workers).
  await revokeOnce(db, publisher);
  await markLiveSent(
    db,
    rows.map((r) => r.id),
  );
  return { claimed: rows.length, delivered: batch.reduce((n, d) => n + d.recipients.length, 0) };
}

/**
 * One relay pass. Egress (2026-12-08): it first asks `liveRelayDue` (one plain read) and stops there when no ping and
 * no wipe is due, which is almost every pass; before, every pass ran both claim UPDATEs and the lag read. When work
 * is due it runs exactly as before: claim batches until none is left, then read the lag.
 */
export async function relayTick(
  db: Tx,
  publisher: LivePublisher,
  isStopped: () => boolean = () => false,
): Promise<{ claimed: number; lagMs: number }> {
  const due = await liveRelayDue(db);
  if (!due.pings && !due.revocations) return { claimed: 0, lagMs: due.lagMs };
  let claimed = 0;
  let result: RelayResult;
  do {
    result = await relayOnce(db, publisher);
    claimed += result.claimed;
  } while (result.claimed > 0 && !isStopped());
  return { claimed, lagMs: await oldestPendingLiveMs(db) };
}

export interface RelayHandle {
  /** Run a pass now (called by the LISTEN wake-up). */
  wake(): void;
  stop(): Promise<void>;
}

/**
 * Loop: a pass on every wake-up (pg_notify) plus a sweep every `intervalMs` as the backstop (while the worker's LISTEN
 * is up only every 5th tick sweeps, `shouldSweep`; egress 2026-12-08); sent rows are purged
 * hourly; lag over 5 s is logged as an alert (research/realtime-alternatives.md §9).
 */
export function startRelay(opts: {
  db: Tx;
  publisher: LivePublisher;
  intervalMs?: number;
  alertLagMs?: number;
  /** Whether a timer tick runs a pass (wake-ups always do); default every tick. See `backstopGate`. */
  shouldSweep?: () => boolean;
}): RelayHandle {
  const interval = opts.intervalMs ?? 1000;
  const alertLag = opts.alertLagMs ?? 5000;
  let running: Promise<void> | null = null;
  // Mutable flags live in an object: wake() flips them while a pass awaits.
  const state = { again: false, stopped: false };
  const repeatRequested = () => state.again && !state.stopped;
  let lastPurge = 0;

  const pass = async () => {
    do {
      state.again = false;
      try {
        const { lagMs: lag } = await relayTick(opts.db, opts.publisher, () => state.stopped);
        if (lag > alertLag) log('warn', 'live_relay_lag', { lagMs: Math.round(lag) });
        if (Date.now() - lastPurge > 3_600_000) {
          lastPurge = Date.now();
          await purgeSentLive(opts.db);
        }
      } catch (err) {
        log('error', 'live_relay_failed', {
          transport: opts.publisher.name,
          ...safeError(err),
        });
      }
    } while (repeatRequested());
  };

  const wake = () => {
    if (state.stopped) return;
    if (running) {
      state.again = true;
      return;
    }
    running = pass().finally(() => {
      running = null;
    });
  };

  const sweep = opts.shouldSweep ?? (() => true);
  const timer = setInterval(() => {
    if (sweep()) wake();
  }, interval);
  timer.unref();
  wake();
  return {
    wake,
    async stop() {
      state.stopped = true;
      clearInterval(timer);
      await running;
    },
  };
}
