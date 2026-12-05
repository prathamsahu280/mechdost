import { useSyncExternalStore } from 'react';

/**
 * Demo copy of the My Garage switches the admin edits (hard rule 8). Mirrors the API setting `garage.bay_light_cord`
 * (2026-12-04, pull cord 8A): on by default; a value saved before the switch existed reads as on. Tiny and Zod-free.
 */
export interface GarageRules {
  /** The bay lamp is pulled by its cord and remembered on the device; off = the lamp as before. */
  bayLightCord: boolean;
}

export const DEFAULT_GARAGE_RULES: GarageRules = { bayLightCord: true };
const KEY = 'mechdost-demo-garage-rules';
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: GarageRules } | null = null;

export function garageRules(): GarageRules {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return DEFAULT_GARAGE_RULES;
  }
  if (cache?.raw === raw) return cache.value;
  let value = DEFAULT_GARAGE_RULES;
  try {
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (typeof v === 'object' && v !== null) {
      const r = v as Partial<GarageRules>;
      value = {
        bayLightCord:
          typeof r.bayLightCord === 'boolean' ? r.bayLightCord : DEFAULT_GARAGE_RULES.bayLightCord,
      };
    }
  } catch {
    value = DEFAULT_GARAGE_RULES;
  }
  cache = { raw, value };
  return value;
}

/** Changes the given rules and keeps the others. False when the browser refused to save. */
export function saveGarageRules(next: Partial<GarageRules>): boolean {
  let saved = true;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...garageRules(), ...next }));
  } catch {
    saved = false;
  }
  for (const l of listeners) l();
  return saved;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useGarageRules(): GarageRules {
  return useSyncExternalStore(subscribe, garageRules, () => DEFAULT_GARAGE_RULES);
}
