import { motionListedOff, readMotionSwitches, type MotionSwitchName } from '@mechdost/shared/motion-switches';
import { DATA_MODE } from './data-mode';

/** Browser storage key of the demo's copy of the motion switches (written by Admin → Settings in the demo). */
export const DEMO_MOTION_KEY = 'mechdost-demo-motion';

/**
 * May this site-wide animation play now (founder 2026-12-04 picks; `@mechdost/shared/motion-switches`)? False on the
 * server, under `prefers-reduced-motion: reduce`, when the admin switched it off (real mode: the server wrote it on
 * `<html data-motion-off>`; demo: the browser-stored copy). Read at use time, so it costs nothing until an animation
 * would run. Tiny on purpose: lazy code and the sign-in form import it.
 */
export function motionOn(name: MotionSwitchName): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (motionListedOff(document.documentElement.getAttribute('data-motion-off'), name)) return false;
  if (DATA_MODE === 'api') return true;
  try {
    return readMotionSwitches(JSON.parse(window.localStorage.getItem(DEMO_MOTION_KEY) ?? 'null'))[name];
  } catch {
    return true;
  }
}
