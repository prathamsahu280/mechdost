/**
 * Demo mode only: inspections saved in this browser tab, keyed by the demo request code, so the demo job card can
 * show what the workshop recorded. Real sign-in never reads this; it posts to the API instead.
 */
import { useSyncExternalStore } from 'react';
import type { InspectionBody } from './inspection';

const saved = new Map<string, InspectionBody & { savedAt: string }>();
const listeners = new Set<() => void>();
let version = 0;

export function saveDemoInspection(requestCode: string, body: InspectionBody): void {
  saved.set(requestCode, { ...body, savedAt: new Date().toISOString() });
  version += 1;
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The saved inspection for one demo request (null when none). */
export function useDemoInspection(requestCode: string): (InspectionBody & { savedAt: string }) | null {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
  return saved.get(requestCode) ?? null;
}
