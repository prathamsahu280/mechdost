'use client';

import { useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import { track } from '@/lib/analytics';
import { setCalm, setCompact, useCalm, useCompact } from './calm';
import { MoreMenu, type MenuAction } from './more-menu';

/**
 * The one "…" menu of a screen's header (spec 08 "Admin usability, stage 2"): the screen's own secondary actions first,
 * then how this person likes to read the admin: long explanations folded or not, and tighter rows. Both switches stood as
 * two buttons on nearly every screen until 2026-12-25. Their words say what a press does, so no state hangs on colour and
 * nothing carries a tick.
 */
export function HeaderMenu({ actions = [] }: { actions?: readonly MenuAction[] }) {
  const s = useTranslations('adminShell');
  const calm = useCalm();
  const compact = useCompact();
  const press = (id: string, change: () => void) => () => {
    track('click', { id, path: window.location.pathname });
    change();
  };
  const view: MenuAction[] = [
    {
      id: 'view-details',
      label: s(calm ? 'viewDetailsShow' : 'viewDetailsHide'),
      separated: actions.length > 0,
      onSelect: press(calm ? 'admin_view_details_on' : 'admin_view_details_off', () => {
        setCalm(!calm);
      }),
    },
    {
      id: 'view-compact',
      label: s(compact ? 'viewCompactOff' : 'viewCompactOn'),
      onSelect: press(compact ? 'admin_view_compact_off' : 'admin_view_compact_on', () => {
        setCompact(!compact);
      }),
    },
  ];
  return <MoreMenu actions={[...actions, ...view]} />;
}

/**
 * How many screens have put a menu of their own into the header. The header draws its menu only while there is none, so two
 * "…" buttons never stand side by side.
 */
let owners = 0;
const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};

/** Called by a screen that brings its own menu actions; the answer takes them out again. */
export function claimHeaderMenu(): () => void {
  owners += 1;
  tell();
  return () => {
    owners -= 1;
    tell();
  };
}

export function useHeaderMenuClaimed(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => owners > 0,
    () => false,
  );
}
