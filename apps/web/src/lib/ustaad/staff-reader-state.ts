'use client';

/**
 * Whether this viewer is a staff reader of the Mechanic Network (founder 2026-12-03, Q-U-STAFF1): set from
 * `GET /ustaad/me` (`member === null && staffReadOnly`). The network's API clients refuse a staff reader's member calls
 * before they go out (`staff-reader.ts`); the screens hide every write control (`useUstaadStaffReader`). The API is the
 * real gate (403 `USTAAD_STAFF_READ_ONLY`).
 */
import { useSyncExternalStore } from 'react';

let reader = false;
const listeners = new Set<() => void>();

export function setUstaadStaffReader(on: boolean): void {
  if (reader === on) return;
  reader = on;
  for (const l of listeners) l();
}

export function isUstaadStaffReaderNow(): boolean {
  return reader;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True for a staff reader: render no member write control (Create, like, save, answer, follow, message, apply). */
export function useUstaadStaffReader(): boolean {
  return useSyncExternalStore(subscribe, isUstaadStaffReaderNow, () => false);
}
