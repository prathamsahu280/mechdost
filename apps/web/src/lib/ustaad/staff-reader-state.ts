'use client';

/**
 * Whether this viewer is a staff reader of the Mechanic Network (founder 2026-12-03, Q-U-STAFF1): set from
 * `GET /ustaad/me` (`member === null && staffReadOnly`). The network's API clients refuse a staff reader's member calls
 * before they go out (`staff-reader.ts`); the screens hide every write control (`useUstaadStaffReader`). The API is the
 * real gate (403 `USTAAD_STAFF_READ_ONLY`). A multi-city staff reader also picks the city of the city lists (Jobs, Top
 * posts, Discover tags; Q-U-STAFF2), kept for the tab in sessionStorage.
 */
import { createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { track } from '@/lib/analytics';

const CITY_KEY = 'mechdost-ustaad-staff-city';
/**
 * "This browser's account is a staff reader" as a cookie the server can read (founder 2026-12-15: the menu showed
 * Create and Me for a moment, then shrank to the staff menu, differently on each page). `GET /ustaad/me` is the truth;
 * the cookie only lets the first paint match it. It carries no identity and is never an access check (the API is).
 */
export const USTAAD_READER_HINT = 'md-ustaad-reader';
let reader = false;
/** True once `GET /ustaad/me` has answered this page load; until then the cookie's guess is what screens show. */
let known = false;
let started = false;
let city: string | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const l of listeners) l();
};

function writeReaderHint(on: boolean): void {
  if (typeof document === 'undefined') return;
  document.cookie = on
    ? `${USTAAD_READER_HINT}=1; path=/; max-age=2592000; samesite=lax; secure`
    : `${USTAAD_READER_HINT}=; path=/; max-age=0; samesite=lax; secure`;
}

/**
 * What a `GET /ustaad/me` answer says about the viewer: a staff reader, someone else, or nothing yet (a failed request,
 * a rate limit, a server error says nothing about who the viewer is, so the menu must not change on it).
 */
export function readerFromMe(
  r: { ok: true; data: { member: unknown; staffReadOnly?: boolean } } | { ok: false; status: number },
): boolean | null {
  if (r.ok) return r.data.member === null && r.data.staffReadOnly === true;
  return r.status === 403 || r.status === 404 ? false : null;
}

/** Forget the guess (sign-out, a session that ended): the next account starts from the plain member menu. */
export function forgetUstaadReaderHint(): void {
  writeReaderHint(false);
}

/** Call with a definitive answer only (a member, a staff reader, or "not eligible"); never with a failed request. */
export function setUstaadStaffReader(on: boolean): void {
  writeReaderHint(on);
  if (known && reader === on) return;
  known = true;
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

const ReaderHint = createContext(false);

/** The server's reading of the cookie, for the first render of everything below it (the layout wraps the shell in this). */
export function UstaadReaderHint({ reader: guess, children }: { reader: boolean; children: ReactNode }) {
  return createElement(ReaderHint.Provider, { value: guess }, children);
}

/** True for a staff reader: render no member write control (Create, like, save, answer, follow, message, apply). */
export function useUstaadStaffReader(): boolean {
  const guess = useContext(ReaderHint);
  const answered = useSyncExternalStore(
    subscribe,
    () => (known ? reader : null),
    () => null,
  );
  return answered ?? guess;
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
