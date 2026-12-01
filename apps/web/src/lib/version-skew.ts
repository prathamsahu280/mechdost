/**
 * Version skew after a deploy (founder 2026-12-01, checkout error while paying). A page opened before a deploy still
 * runs the old build; when it later loads a code chunk or calls a Server Action, the new server no longer has it and
 * the error page appears, although a reload fixes it. `deploymentId` (next.config.ts) turns navigations into full
 * loads after a deploy; this covers what is loaded on the page already open: the error boundaries reload once.
 * Bundled into every route through the error boundaries, so it stays tiny (JS budget, spec 16).
 */
const SKEW = [
  /Loading (CSS )?chunk [\w-]+ failed/i,
  /dynamically imported module/i,
  /Importing a module script failed/i,
  /Failed to find Server Action/i,
];

export function isVersionSkewError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'ChunkLoadError') return true;
  return SKEW.some((re) => re.test(error.message));
}

const KEY = 'md-skew-reload';
/** A second skew error within this time means the file is really missing: show the error page, never loop. */
const WINDOW_MS = 60_000;

interface Deps {
  store: Pick<Storage, 'getItem' | 'setItem'>;
  reload: () => void;
  now: number;
}

/** Reload the page once for a skew error. Returns true when it reloaded. */
export function reloadOnceForNewVersion(error: unknown, deps: Deps): boolean {
  if (!isVersionSkewError(error)) return false;
  try {
    const last = deps.store.getItem(KEY);
    if (last !== null && deps.now - Number(last) < WINDOW_MS) return false;
    deps.store.setItem(KEY, String(deps.now));
  } catch {
    // Storage blocked: no way to tell a first try from a loop, so keep the error page.
    return false;
  }
  deps.reload();
  return true;
}

/** Browser wiring for the error boundaries. */
export function reloadIfNewVersion(error: unknown): boolean {
  if (typeof window === 'undefined') return false;
  let store: Deps['store'];
  try {
    store = window.sessionStorage;
  } catch {
    return false;
  }
  return reloadOnceForNewVersion(error, {
    store,
    reload: () => {
      window.location.reload();
    },
    now: Date.now(),
  });
}
