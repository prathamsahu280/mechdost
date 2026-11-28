/**
 * "Where you're signed in" must reload after something else on the Security screen changed the devices (a password change
 * that signed the others out, decision 2026-11-29). The change is announced on the window; the list listens. No Firebase,
 * no network: safe for any bundle.
 */
export const DEVICES_CHANGED_EVENT = 'mechdost:devices-changed';

export function announceDevicesChanged(): void {
  window.dispatchEvent(new Event(DEVICES_CHANGED_EVENT));
}
