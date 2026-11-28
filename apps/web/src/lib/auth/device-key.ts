import { DEVICE_KEY_STORAGE } from '@mechdost/shared/devices';

/**
 * The device session key (decision 2026-11-29): the key behind this browser's row in "Where you're signed in". Firebase
 * puts it in the token claim `mds` at every password sign-in; the browser keeps a copy next to Firebase's own saved
 * session so that, when a password change ended the Firebase session but the person chose to keep this device signed
 * in, `POST /v1/auth/resume` can hand out a new one. Treat it like a refresh token: only this file touches the
 * storage, it is dropped on every sign-out and whenever the server refuses it, and it rotates on every use.
 * Storage that is blocked just means "no key": the device signs in again with the password, as before.
 */
export function readDeviceKey(): string | null {
  try {
    const v = window.localStorage.getItem(DEVICE_KEY_STORAGE);
    return v && /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function saveDeviceKey(key: string | null): void {
  try {
    if (key && /^[A-Za-z0-9_-]{43}$/.test(key)) window.localStorage.setItem(DEVICE_KEY_STORAGE, key);
    else window.localStorage.removeItem(DEVICE_KEY_STORAGE);
  } catch {
    // Storage blocked: nothing saved, nothing to resume.
  }
}

export function forgetDeviceKey(): void {
  saveDeviceKey(null);
}
