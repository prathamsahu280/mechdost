'use client';

/**
 * Whether this viewer is a staff reader of the Mechanic Network (founder 2026-12-03, Q-U-STAFF1): set from
 * `GET /ustaad/me` (`member === null && staffReadOnly`). The network's API clients refuse a staff reader's member calls
 * before they go out (`staff-reader.ts`); the screens hide every write control (`useUstaadStaffReader`). The API is the
 * real gate (403 `USTAAD_STAFF_READ_ONLY`). A multi-city staff reader also picks the city of the city lists (Jobs, Top
 * posts, Discover tags; Q-U-STAFF2), kept for the tab in sessionStorage.
 */
import { useSyncExternalStore } from 'react';
import { track } from '@/lib/analytics';

const CITY_KEY = 'mechdost-ustaad-staff-city';
let reader = false;
let started = false;
let city: string | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const l of listeners) l();
};

export function setUstaadStaffReader(on: boolean): void {
  if (reader === on) return;
  reader = on;
  // One pseudonymous event per page session in the read-only view (security review M2; spec 12): no ids, no text.
  if (on && !started) {
    started = true;
    track('ustaad_staff_read_started', {});
  }
  notify();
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

/** The city code a staff reader picked for the city lists, or null (their first city). */
export function ustaadStaffCity(): string | null {
  if (!reader) return null;
  if (city === null && typeof window !== 'undefined') city = window.sessionStorage.getItem(CITY_KEY);
  return city;
}

export function setUstaadStaffCity(code: string | null): void {
  city = code;
  if (typeof window !== 'undefined') {
    if (code) window.sessionStorage.setItem(CITY_KEY, code);
    else window.sessionStorage.removeItem(CITY_KEY);
  }
  notify();
}

export function useUstaadStaffCity(): string | null {
  return useSyncExternalStore(subscribe, ustaadStaffCity, () => null);
}

/** `?city=XXX` (or `&city=`) for a staff reader's city lists; empty for members. */
export function staffCityQuery(sep: '?' | '&'): string {
  const c = ustaadStaffCity();
  return c ? `${sep}city=${encodeURIComponent(c)}` : '';
}
