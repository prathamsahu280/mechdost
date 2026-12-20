'use client';

import { useSyncExternalStore } from 'react';

/**
 * The last delivery PIN the customer checked, kept on this device (founder 2026-12-21: "Deliver to [PIN]" is prefilled).
 * One place for the product page and the cart; a custom event keeps the two in step inside a tab. A PIN is a place, not a
 * person; it never leaves the device except in the quote request.
 */
const KEY = 'mechdost-delivery-pin';
const EVENT = 'mechdost:delivery-pin';
const PIN = /^[1-9]\d{5}$/;

export function readPin(): string | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return v && PIN.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function savePin(pin: string): void {
  if (!PIN.test(pin)) return;
  try {
    window.localStorage.setItem(KEY, pin);
  } catch {
    // Storage blocked: the PIN simply is not remembered.
  }
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (notify: () => void) => {
  window.addEventListener(EVENT, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(EVENT, notify);
    window.removeEventListener('storage', notify);
  };
};

/** The remembered PIN; `null` on the server and the first paint, then the device's value. */
export function usePin(): string | null {
  return useSyncExternalStore(subscribe, readPin, () => null);
}
