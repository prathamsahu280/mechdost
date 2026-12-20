import { PIN_EVENT, PIN_KEY, PIN_RE } from './pin-store';

/** Remember a checked PIN on this device (its own file: only the lazy panel writes, so pages that just read stay small). */
export function savePin(pin: string): void {
  if (!PIN_RE.test(pin)) return;
  try {
    window.localStorage.setItem(PIN_KEY, pin);
  } catch {
    // Storage blocked: the PIN simply is not remembered.
  }
  window.dispatchEvent(new Event(PIN_EVENT));
}
