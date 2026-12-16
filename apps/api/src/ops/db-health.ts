/**
 * Deep database health through the SAME pool the requests use (incident 2026-12-11..12: every database route answered 504
 * for ~30 h while the cheap /health stayed 200, so the deploy gate, Docker and monitoring saw nothing).
 *
 * - `check()` runs one trivial query with a hard deadline, cached for `cacheMs` and shared by concurrent callers, so
 *   /ready cannot be used to hammer the database.
 * - A failing check feeds the pool guard (3 in a minute swap the pool); a good one clears it.
 * - `suspect()` is called when a request timed out: it forces a fresh check, at most once per `minGapMs`.
 * - `start()` also probes on a timer, so a dead pool is found and replaced even with no traffic and nobody calling /ready.
 */
export type DbState = 'ok' | 'timeout' | 'error';

export interface DbHealthDeps {
  ping: () => Promise<unknown>;
  onFailure?: (reason: string) => void;
  onSuccess?: () => void;
  now?: () => number;
  timeoutMs?: number;
  cacheMs?: number;
  minGapMs?: number;
  /**
   * True while this process has heavy reads running or waiting (the pool may be briefly full of them). A first timeout
   * then gets one more try before it counts: a ping stuck behind our own queued work is not an outage, while a real one
   * (nothing answers) fails both tries, 2 s later at most. Without heavy work in flight a timeout counts at once.
   */
  busy?: () => boolean;
}

export function createDbHealth(deps: DbHealthDeps) {
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? 2000;
  const cacheMs = deps.cacheMs ?? 5000;
  const minGapMs = deps.minGapMs ?? 2000;
  let last: { at: number; state: DbState } | null = null;
  let inflight: Promise<DbState> | null = null;
  let lastStarted = Number.NEGATIVE_INFINITY;

  const run = (): Promise<DbState> => {
    lastStarted = now();
    inflight = new Promise<DbState>((resolve) => {
      let done = false;
      let timer: NodeJS.Timeout | undefined;
      let tries = 0;
      const finish = (state: DbState) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        last = { at: now(), state };
        inflight = null;
        if (state === 'ok') deps.onSuccess?.();
        else deps.onFailure?.(`health_ping_${state}`);
        resolve(state);
      };
      const attempt = () => {
        tries += 1;
        timer = setTimeout(() => {
          if (tries === 1 && deps.busy?.() === true) attempt();
          else finish('timeout');
        }, timeoutMs);
        Promise.resolve()
          .then(deps.ping)
          .then(
            () => {
              finish('ok');
            },
            () => {
              finish('error');
            },
          );
      };
      attempt();
    });
    return inflight;
  };

  return {
    /** Cached for `cacheMs`; concurrent callers share one query. */
    check(): Promise<DbState> {
      if (inflight) return inflight;
      if (last && now() - last.at < cacheMs) return Promise.resolve(last.state);
      return run();
    },
    /** A request timed out: look again now (rate-limited). */
    suspect(): void {
      if (inflight || now() - lastStarted < minGapMs) return;
      void run();
    },
    get last(): DbState | null {
      return last?.state ?? null;
    },
    /** Probe on a timer (unref'd). Returns the stop function. */
    start(everyMs = 10_000): () => void {
      const t = setInterval(() => {
        if (!inflight) void run();
      }, everyMs);
      t.unref();
      return () => {
        clearInterval(t);
      };
    },
  };
}

export type DbHealth = ReturnType<typeof createDbHealth>;
