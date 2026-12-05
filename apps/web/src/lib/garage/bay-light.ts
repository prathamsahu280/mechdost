/**
 * The garage bay's light (pull cord 8A, 2026-12-04): a visual preference kept on this device only, never account
 * data. On unless this device saved "off"; a browser that refuses storage simply starts lit.
 */
export const BAY_LIGHT_KEY = 'mechdost-garage-light';

export function readBayLight(): boolean {
  try {
    return window.localStorage.getItem(BAY_LIGHT_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveBayLight(on: boolean): void {
  try {
    window.localStorage.setItem(BAY_LIGHT_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode or storage full: the light still switches for this visit.
  }
}
