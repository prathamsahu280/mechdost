'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { AdminSection } from '@/lib/sections';
import { claimHeaderMenu, HeaderMenu } from './admin-ia/header-menu';
import type { MenuAction } from './admin-ia/more-menu';
import { AdminSectionHeader } from './admin-ia/section-header';

/** Id of the heading every admin section's landmark points at (`aria-labelledby`). */
export const ADMIN_PAGE_TITLE_ID = 'admin-page-title';
export const ACTIONS_SLOT_ID = 'admin-header-actions';

/**
 * The one header every admin section starts with (design 2026-11-25, admin round 2): the section's name (the same
 * words as the side bar), one line of what it is for (`portal.adminHeader_<section>`, en + hi) and, on the right, the
 * screen's single primary action when it has one (a section puts it there with `AdminHeaderActions`). Filters and
 * search go below it in `AdminToolbar`. Long Hindi words wrap inside the header instead of pushing the action away.
 */
export function AdminPageHeader({ section }: { section: AdminSection }) {
  return <AdminSectionHeader section={section} />;
}

/**
 * Puts a section's single primary action into the header's right-hand slot. The children stay part of the section's
 * React tree (state, handlers, focus), only their place in the page changes. Renders nothing until the header is
 * mounted. `menu` = the screen's secondary actions: they open the header's one "…" menu, which also holds how this person
 * likes to read the admin (`admin-ia/header-menu.tsx`).
 */
export function AdminHeaderActions({
  children,
  menu,
}: {
  children?: ReactNode;
  menu?: readonly MenuAction[];
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const claims = menu !== undefined;
  useEffect(() => {
    setSlot(document.getElementById(ACTIONS_SLOT_ID));
  }, []);
  useEffect(() => (claims ? claimHeaderMenu() : undefined), [claims]);
  return slot
    ? createPortal(
        <>
          {children}
          {menu ? <HeaderMenu actions={menu} /> : null}
        </>,
        slot,
      )
    : null;
}

/** Filters and search under the header: one wrapping row, controls at the portal's field height. */
export function AdminToolbar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      data-admin-toolbar
      role="group"
      aria-label={label}
      className="flex flex-wrap items-end gap-x-3 gap-y-2"
    >
      {children}
    </div>
  );
}
