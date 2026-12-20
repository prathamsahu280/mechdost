'use client';

import { useSyncExternalStore } from 'react';

/**
 * The last delivery PIN the customer checked, kept on this device (founder 2026-12-21: "Deliver to [PIN]" is prefilled).
 * One place for the product page and the cart; a custom event keeps the two in step inside a tab. A PIN is a place, not a
 * person; it never leaves the device except in the quote request.
 */
export const PIN_KEY = 'mechdost-delivery-pin';
export const PIN_EVENT = 'mechdost:delivery-pin';
export const PIN_RE = /^[1-9]\d{5}$/;

export function readPin(): string | null {
  try {
    const v = window.localStorage.getItem(PIN_KEY);
    return v && PIN_RE.test(v) ? v : null;
  } catch {
    return null;
  }
}

const subscribe = (notify: () => void) => {
  window.addEventListener(PIN_EVENT, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(PIN_EVENT, notify);
    window.removeEventListener('storage', notify);
  };
};

/** The remembered PIN; `null` on the server and the first paint, then the device's value. */
export function usePin(): string | null {
  return useSyncExternalStore(subscribe, readPin, () => null);
}
