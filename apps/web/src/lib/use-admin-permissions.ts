'use client';

import { useLocale } from 'next-intl';
import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AdminAction, AdminPanel, AdminPanelSection } from '@mechdost/shared/admin-access';
import { AUTH_MODE } from './auth/mode';
import {
  ACCESS_LOADING,
  ACCESS_UNKNOWN,
  accessOf,
  canDo,
  panelsFor,
  type AdminAccessState,
} from './admin-nav-permissions';

const AccessContext = createContext<AdminAccessState | null>(null);

/** One `GET /v1/me` for the whole admin frame (real sign-in only); the demo is `unknown` (everything listed). */
function useLoadAccess(enabled: boolean): AdminAccessState {
  const locale = useLocale();
  const [access, setAccess] = useState<AdminAccessState>(
    enabled && AUTH_MODE === 'firebase' ? ACCESS_LOADING : ACCESS_UNKNOWN,
  );
  useEffect(() => {
    if (!enabled || AUTH_MODE !== 'firebase') return;
    let live = true;
    void import('./admin-api').then(async ({ adminApi }) => {
      const res = await adminApi(locale, '/me', {
        safeParse: (v: unknown) => ({ success: true as const, data: accessOf(v) }),
      });
      if (!live) return;
      setAccess(res.ok && res.data ? { status: 'ready', view: res.data } : ACCESS_UNKNOWN);
    });
    return () => {
      live = false;
    };
  }, [enabled, locale]);
  return access;
}

/** Wraps the admin frame: menus, tabs and buttons below read the same answer. */
export function AdminAccessProvider({ children }: { children: ReactNode }) {
  const access = useLoadAccess(true);
  return createElement(AccessContext.Provider, { value: access }, children);
}

/**
 * The signed-in staff member's admin access (audit batch B 2026-12-02). Inside the admin frame it is the frame's one
 * `/v1/me` answer; outside it (a component rendered alone) it loads its own. Never an authorization check.
 */
export function useAdminAccess(): AdminAccessState {
  const shared = useContext(AccessContext);
  const own = useLoadAccess(shared === null);
  return shared ?? own;
}

/** The live permissions, or `null` while loading, in the demo and on any failure (the API refuses as before). */
export function useAdminPermissions(): string[] | null {
  const access = useAdminAccess();
  return access.status === 'ready' ? [...access.view.permissions] : null;
}

/** The panels of a section this person can open (table order). */
export function useAdminPanels<S extends AdminPanelSection>(section: S): AdminPanel<S>[] {
  return panelsFor(section, useAdminAccess());
}

/** May this person use the action (button)? */
export function useAdminCan(action: AdminAction): boolean {
  return canDo(action, useAdminAccess());
}
