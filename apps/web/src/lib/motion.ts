import { useSyncExternalStore } from 'react';
import { motionListedOff, readMotionSwitches, type MotionSwitchName } from '@mechdost/shared/motion-switches';
import { DATA_MODE } from './data-mode';

/** Browser storage key of the demo's copy of the motion switches (written by Admin → Settings in the demo). */
export const DEMO_MOTION_KEY = 'mechdost-demo-motion';

/**
 * The admin switch itself. Real mode: the server listed the switched-off names on `<html>`. Demo: a value saved in this
 * browser wins (that list is only the demo's defaults, so a default-off touch like the Save tick could never be turned
 * on); without one, the list and then the default apply.
 */
function adminSwitchOn(name: MotionSwitchName): boolean {
  const listed = motionListedOff(document.documentElement.getAttribute('data-motion-off'), name);
  if (DATA_MODE === 'api') return !listed;
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(DEMO_MOTION_KEY) ?? 'null');
    if (typeof stored === 'object' && stored !== null && name in stored)
      return readMotionSwitches(stored)[name];
    return !listed && readMotionSwitches(stored)[name];
  } catch {
    return !listed;
  }
}

/**
 * May this site-wide animation play now (founder 2026-12-04 picks; `@mechdost/shared/motion-switches`)? False on the
 * server, under `prefers-reduced-motion: reduce`, when the admin switched it off (real mode: the server wrote it on
 * `<html data-motion-off>`; demo: the browser-stored copy). Read at use time, so it costs nothing until an animation
 * would run. Tiny on purpose: lazy code and the sign-in form import it.
 */
export function motionOn(name: MotionSwitchName): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return adminSwitchOn(name);
}

/**
 * Is the admin switch on, regardless of reduced motion? For touches whose reduced-motion form is the same state shown
 * at once (the "Saved" tick, the "Vehicle added" moment, the Undo toast): CSS drops their motion under
 * `prefers-reduced-motion`, the new state still shows. True on the server (the same HTML either way).
 */
export function motionSwitchOn(name: MotionSwitchName): boolean {
  if (typeof window === 'undefined') return true;
  return adminSwitchOn(name);
}

const noSubscribe = () => () => undefined;

/**
 * `motionSwitchOn` as a render value, for touches whose markup differs: the server and the first client render say on
 * (same HTML); right after hydration it reads the switch, so "off" renders the markup from before.
 */
export function useMotionSwitchOn(name: MotionSwitchName): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => motionSwitchOn(name),
    () => true,
  );
}
