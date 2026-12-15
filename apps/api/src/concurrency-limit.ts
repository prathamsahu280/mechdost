/**
 * A small limit on how many heavy reads run at once in this process (incident 2026-12-15, 17:05 to 17:37 IST: bursts of
 * about 20 different catalogue list requests within a second, each 2 to 4 s of database time, took the whole 10-connection
 * pool, so every other request and `/ready` waited for a connection: p95 up to 9 s, one 504 and one `/ready` 503 on a
 * server that was 93 % idle). Identical requests already share one run (the public cache's single flight); these were
 * all different (filters, sort, cursor), so each took its own connection.
 *
 * `run` starts the work at once while fewer than `max` are running, otherwise waits in order. A waiter gives up after
 * `maxWaitMs` (a little under the request deadline, so the caller answers a clear 503 and not the deadline's 504) and the
 * work then never starts. The pool settings are untouched: with `max` well below the pool size the rest of the API, and the
 * deep health check, always find a connection.
 */
export class BusyError extends Error {
  constructor() {
    super('Too many heavy reads at once');
    this.name = 'BusyError';
  }
}

export interface Limiter {
  run<T>(work: () => Promise<T>): Promise<T>;
  /** Heavy reads running now. */
  active(): number;
  /** Heavy reads waiting for a place. */
  waiting(): number;
  /** The most that ever ran at once (tests and logs). */
  peak(): number;
}

export function createLimiter(opts: { max: number; maxWaitMs: number }): Limiter {
  let running = 0;
  let peak = 0;
  const queue: { start: () => void; timer: NodeJS.Timeout }[] = [];

  const release = () => {
    running -= 1;
    const next = queue.shift();
    if (next) {
      clearTimeout(next.timer);
      next.start();
    }
  };

  const begin = async <T>(work: () => Promise<T>): Promise<T> => {
    running += 1;
    peak = Math.max(peak, running);
    try {
      return await work();
    } finally {
      release();
    }
  };

  return {
    run<T>(work: () => Promise<T>): Promise<T> {
      if (running < opts.max) return begin(work);
      return new Promise<T>((resolve, reject) => {
        const entry = {
          start: () => {
            begin(work).then(resolve, reject);
          },
          timer: setTimeout(() => {
            const i = queue.indexOf(entry);
            if (i >= 0) queue.splice(i, 1);
            reject(new BusyError());
          }, opts.maxWaitMs),
        };
        entry.timer.unref();
        queue.push(entry);
      });
    },
    active: () => running,
    waiting: () => queue.length,
    peak: () => peak,
  };
}

/** Heavy list reads allowed at once per process: 4 of the pool's 10 connections (the rest stay free for everything else). */
export const HEAVY_READS_MAX = 4;
/** How long one waits for a place: under the 10 s request deadline, so the answer is a 503 with a retry hint. */
export const HEAVY_READS_MAX_WAIT_MS = 8_000;
