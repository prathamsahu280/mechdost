'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { isStaffAccount, useSession } from '@/demo/session-state';
import { useHydrated } from '@/demo/store';
import { useStaffSessionState, type StaffSessionState } from '@/lib/auth/staff-session';
import { writeStaffHint } from '@/lib/signed-in-hint';
import { useTabTitle } from '@/lib/use-tab-title';

/** Did the API answer about this staff session? Only then does the console outlive the account losing staff. */
export const keepsConsole = (state: StaffSessionState): boolean => state === 'ok' || state === 'expired';

/** Mounted only for a visitor the console is hidden from: the tab says "Page not found" and a stale hint is dropped. */
function Missing({ title, children }: { title: string; children: ReactNode }) {
  useTabTitle(title);
  useEffect(() => {
    writeStaffHint(false);
  }, []);
  return children;
}

/**
 * What the browser shows on an `/admin` address the server let through (founder 2026-12-22). The server only saw the
 * staff hint, a plain cookie anyone can set or that outlived the role, so until this browser's session is known nothing
 * here names the console: `pending` is a wordless skeleton. Then staff (an ended staff session included: the guard
 * inside shows its calm "sign in again" card) get the console, everyone else the site's own "Page not found".
 * A console the API confirmed keeps its frame when the session ends under it, so the guard can say so and offer sign-in.
 * Presentation only: the API checks every call.
 */
export function AdminGate({
  notFound,
  notFoundTitle,
  pending,
  children,
}: {
  notFound: ReactNode;
  notFoundTitle: string;
  pending: ReactNode;
  children: ReactNode;
}) {
  const hydrated = useHydrated();
  const staff = isStaffAccount(useSession());
  const state = useStaffSessionState();
  const checking = state === 'checking';
  const [opened, setOpened] = useState(false);
  // Only an answer keeps the console open. Without one (`unknown`: the API did not answer in time) staff still see it,
  // but if a late answer removes the role it gives way to "Page not found".
  if (hydrated && staff && keepsConsole(state) && !opened) setOpened(true);
  if (opened) return children;
  if (!hydrated || checking) return pending;
  return staff ? children : <Missing title={notFoundTitle}>{notFound}</Missing>;
}

/** A console page's own tab title: set here, not in the metadata, which the server sends before staff are confirmed. */
export function AdminTabTitle({ title }: { title: string }) {
  useTabTitle(title);
  return null;
}
