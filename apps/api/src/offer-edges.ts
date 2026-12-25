import { safeError, type log as Log } from './logger';

/** How far a tick (one a minute) looks back and ahead: further than the time between two ticks, so a slow one misses nothing. */
export const OFFER_EDGE_WINDOW = { pastSeconds: 150, aheadSeconds: 90 } as const;
/** After the moment itself, so the page that is built then already reads the offer as over (or begun). */
const AFTER_MS = 25;

/**
 * Refreshes the website at the moment a public offer starts or ends (spec 03 "First order offer"). The website keeps the home
 * page, `/raipur` and `/offers` for a minute and answers the first visit after that from the old copy; every change staff make
 * refreshes it at once (`WRITE_RULES`), but an end date passes without anybody pressing anything. A moment is told once per
 * process; a restart tells the last two and a half minutes again, which costs one page build.
 */
export function offerEdgeWatch(deps: {
  edges: (window: typeof OFFER_EDGE_WINDOW) => Promise<{ at: string; inMs: number }[]>;
  refreshWebsite: () => Promise<void>;
  log: typeof Log;
}): { tick: () => Promise<void>; stop: () => void } {
  /** Moment → its timer; kept after it fired, so it is not told again. */
  const known = new Map<string, NodeJS.Timeout>();
  let running = false;
  return {
    async tick() {
      if (running) return;
      running = true;
      try {
        const edges = await deps.edges(OFFER_EDGE_WINDOW);
        const near = new Set(edges.map((e) => e.at));
        for (const [at, timer] of known)
          if (!near.has(at)) {
            // Long past, or staff moved the date meanwhile (their change refreshed the website itself).
            clearTimeout(timer);
            known.delete(at);
          }
        for (const { at, inMs } of edges) {
          if (known.has(at)) continue;
          const timer = setTimeout(
            () => {
              deps.log('info', 'offer_edge_website_refreshed', { at });
              void deps.refreshWebsite();
            },
            Math.max(0, inMs) + AFTER_MS,
          );
          timer.unref();
          known.set(at, timer);
        }
      } catch (err) {
        deps.log('error', 'offer_edges_failed', safeError(err));
      } finally {
        running = false;
      }
    },
    stop() {
      for (const timer of known.values()) clearTimeout(timer);
      known.clear();
    },
  };
}
