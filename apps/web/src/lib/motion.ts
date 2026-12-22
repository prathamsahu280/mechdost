import { useSyncExternalStore } from 'react';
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
  // Real mode: the server wrote the switched-off names on <html>. Demo: the browser copy below is the only truth (the
  // <html> list is the demo defaults, so it would keep a switched-on default-off touch such as the Save tick off).
  if (DATA_MODE === 'api')
    return !motionListedOff(document.documentElement.getAttribute('data-motion-off'), name);
  try {
    return readMotionSwitches(JSON.parse(window.localStorage.getItem(DEMO_MOTION_KEY) ?? 'null'))[name];
  } catch {
    return true;
  }
}

/**
 * Is the admin switch on, regardless of reduced motion? For touches whose reduced-motion form is the same state shown
 * at once (the "Saved" tick, the "Vehicle added" moment, the Undo toast): CSS drops their motion under
 * `prefers-reduced-motion`, the new state still shows. True on the server (the same HTML either way).
 */
export function motionSwitchOn(name: MotionSwitchName): boolean {
  if (typeof window === 'undefined') return true;
  // Real mode: the server wrote the switched-off names on <html>. Demo: the browser copy below is the only truth (the
  // <html> list is the demo defaults, so it would keep a switched-on default-off touch such as the Save tick off).
  if (DATA_MODE === 'api')
    return !motionListedOff(document.documentElement.getAttribute('data-motion-off'), name);
  try {
    return readMotionSwitches(JSON.parse(window.localStorage.getItem(DEMO_MOTION_KEY) ?? 'null'))[name];
  } catch {
    return true;
  }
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
