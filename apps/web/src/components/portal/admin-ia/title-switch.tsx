'use client';

import { ChevronDown } from 'lucide-react';
import { MoreMenu, type MenuAction } from './more-menu';

/**
 * The name of what is open, as a button that opens a menu of the others: the category of Settings, and the part of a section
 * while the side menu is folded (2026-12-26). The name of the button says both: what the choice is and what is open.
 */
export function TitleSwitch({
  label,
  current,
  actions,
  heading = false,
}: {
  label: string;
  current: string;
  actions: readonly MenuAction[];
  /** Larger, for the title of a screen's part. */
  heading?: boolean;
}) {
  return (
    <MoreMenu
      actions={actions}
      align="left"
      label={`${current}. ${label}`}
      triggerClassName={`press inline-flex min-h-11 items-center gap-1.5 rounded-button px-2 text-left text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus ${
        heading ? 'font-heading text-lg font-extrabold' : 'border border-input-border text-sm font-bold'
      }`}
      trigger={
        <>
          {current}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted" />
        </>
      }
    />
  );
}
