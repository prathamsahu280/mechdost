'use client';

import { useSyncExternalStore } from 'react';
import { AUTH_MODE } from '@/lib/auth/mode';

/**
 * Admin IA proposal (founder 2026-12-10): a DEMO-ONLY switch between today's admin (`off`) and two proposed
 * information architectures (`a` task-first, `b` workspaces). Read from `?admin_ui=a|b|off` once, then kept in
 * localStorage; real sign-in builds (`AUTH_MODE === 'firebase'`) always get `off`, so production is untouched.
 */
export type AdminUi = 'off' | 'a' | 'b';

const KEY = 'md-admin-ui';
const EVENT = 'md-admin-ui-change';
export const ADMIN_UI_AVAILABLE = AUTH_MODE !== 'firebase';

const isUi = (v: unknown): v is AdminUi => v === 'off' || v === 'a' || v === 'b';

function read(): AdminUi {
  if (!ADMIN_UI_AVAILABLE) return 'off';
  const fromUrl = new URLSearchParams(window.location.search).get('admin_ui');
  if (isUi(fromUrl)) {
    window.localStorage.setItem(KEY, fromUrl);
    return fromUrl;
  }
  const stored = window.localStorage.getItem(KEY);
  return isUi(stored) ? stored : 'off';
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function useAdminUi(): AdminUi {
  return useSyncExternalStore(subscribe, read, () => 'off');
}

export function setAdminUi(next: AdminUi) {
  window.localStorage.setItem(KEY, next);
  window.dispatchEvent(new Event(EVENT));
}
