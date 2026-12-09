import { useSyncExternalStore } from 'react';
import {
  DEFAULT_MOTION_SWITCHES,
  readMotionSwitches,
  type MotionSwitches,
} from '@mechdost/shared/motion-switches';
import { DEMO_MOTION_KEY } from '@/lib/motion';

/**
 * Demo copy of the site-wide motion switches (hard rule 8; API settings `motion.*`, decision 2026-12-04). Every
 * animation is on by default; a value saved before a switch existed reads as on. The animations read the stored copy
 * at use time (`lib/motion.ts`); this module is only for the demo Admin → Settings screen.
 */
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: MotionSwitches } | null = null;

export function motionSwitches(): MotionSwitches {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(DEMO_MOTION_KEY);
  } catch {
    return DEFAULT_MOTION_SWITCHES;
  }
  if (cache?.raw === raw) return cache.value;
  let value: MotionSwitches;
  try {
    value = readMotionSwitches(raw ? JSON.parse(raw) : null);
  } catch {
    value = DEFAULT_MOTION_SWITCHES;
  }
  cache = { raw, value };
  return value;
}

/** Changes the given switches and keeps the others. False when the browser refused to save. */
export function saveMotionSwitches(next: Partial<MotionSwitches>): boolean {
  let saved = true;
  try {
    window.localStorage.setItem(DEMO_MOTION_KEY, JSON.stringify({ ...motionSwitches(), ...next }));
  } catch {
    saved = false;
  }
  for (const l of listeners) l();
  return saved;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === DEMO_MOTION_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useMotionSwitches(): MotionSwitches {
  return useSyncExternalStore(subscribe, motionSwitches, () => DEFAULT_MOTION_SWITCHES);
}
