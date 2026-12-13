'use client';

import { useSyncExternalStore } from 'react';
import { mechanicRoadsideOn } from './mechanic-mode';

const noSubscription = (): (() => void) => () => undefined;

/**
 * Render-safe form of `mechanicRoadsideOn` (React error #418, founder 2026-12-13). Reading `document` while rendering
 * made the server HTML (no document: false) differ from the first client render (attribute present: true), so React threw
 * a hydration error on every page with the Mechanic counter or the account menu. A `useSyncExternalStore` with a
 * server snapshot of `false` renders the server's answer during hydration and then re-renders with the real one.
 * Never call `mechanicRoadsideOn()` (or `mechanicModeOn()`) in a component body: use this hook.
 */
export function useMechanicRoadsideOn(): boolean {
  return useSyncExternalStore(noSubscription, mechanicRoadsideOn, () => false);
}
