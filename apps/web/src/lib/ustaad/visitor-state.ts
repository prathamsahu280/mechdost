'use client';

/**
 * The web side of the read-only view of an approved mechanic who has not joined (founder 2026-12-26; spec 23
 * § 4a-quinquies). The API is the boundary (403 `USTAAD_JOIN_NEEDED`); this only turns that answer into the one-screen
 * join sheet and, once joined, lets the same call go out again, so nothing the person typed is lost.
 */
import { useSyncExternalStore } from 'react';
import { VISITOR_PROMPT_AFTER_MS } from '@mechdost/shared/ustaad/visitor';

/** Writes the screens make by themselves: they never open the sheet. */
const QUIET_WRITES = [
  /^\/ustaad\/stories\/[^/]+\/view$/,
  /^\/ustaad\/onboarding(\/|$)/,
  /^\/ustaad\/threads\/[^/]+\/read$/,
  /^\/ustaad\/learn\/[^/]+\/progress$/,
  /^\/ustaad\/promotions\//,
];

/** True when a refused call was something the person tapped (a write that is not one of the quiet ones). */
export function opensJoinSheet(method: string, path: string): boolean {
  if (method.toUpperCase() === 'GET' || !path.startsWith('/ustaad/')) return false;
  const bare = path.split('?')[0] ?? '';
  return !QUIET_WRITES.some((re) => re.test(bare));
}

/** Network pages a visitor reads (no locale prefix); every other one asks them to join. */
const READABLE = /^\/ustaad(\/?$|\/(ask\/?$|q\/|p\/|tags\/|s\/|join|notifications|orders|services))/;
export const visitorCanSee = (path: string): boolean => READABLE.test(path);

/** Seconds of reading in a visible tab before the sheet comes by itself. */
export const PROMPT_AFTER_SECONDS = VISITOR_PROMPT_AFTER_MS / 1000;

export type JoinAsk = 'sheet_action' | 'sheet_time';

let visitor = false;
let asking: { source: JoinAsk; done: (joined: boolean) => void } | null = null;
let waiting: Promise<boolean> | null = null;
let hosts = 0;
const listeners = new Set<() => void>();
const notify = () => {
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function setUstaadVisitor(on: boolean): void {
  if (visitor === on) return;
  visitor = on;
  notify();
}

export const useUstaadVisitor = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => visitor,
    () => false,
  );

export const useJoinAsk = (): JoinAsk | null =>
  useSyncExternalStore(
    subscribe,
    () => asking?.source ?? null,
    () => null,
  );

/** The sheet's host says it is on the page: without one there is nothing to open. */
export function joinSheetHost(): () => void {
  hosts += 1;
  return () => {
    hosts -= 1;
    if (hosts === 0) answerJoin(false);
  };
}

/** Opens the sheet (one at a time: a second caller waits for the same answer). */
export function requestJoin(source: JoinAsk): Promise<boolean> {
  if (hosts === 0) return Promise.resolve(false);
  waiting ??= new Promise<boolean>((resolve) => {
    asking = {
      source,
      done: (joined) => {
        asking = null;
        waiting = null;
        if (joined) visitor = false;
        notify();
        resolve(joined);
      },
    };
    notify();
  });
  return waiting;
}

export function answerJoin(joined: boolean): void {
  asking?.done(joined);
}

/**
 * Counts reading seconds, only while the tab is visible, and calls `due` once when the total reaches the limit and
 * nothing else is open. `addSeconds` keeps the total across pages. Returns the stop function.
 */
export function watchReading(deps: {
  visible: () => boolean;
  busy: () => boolean;
  addSeconds: (n: number) => number;
  due: () => void;
}): () => void {
  const id = setInterval(() => {
    if (!deps.visible()) return;
    if (deps.addSeconds(1) < PROMPT_AFTER_SECONDS) return;
    // Never two pop-ups together: wait while anything else is open.
    if (deps.busy()) return;
    clearInterval(id);
    deps.due();
  }, 1000);
  return () => {
    clearInterval(id);
  };
}
