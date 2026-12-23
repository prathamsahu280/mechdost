'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { useSession } from '@/demo/session-state';
import { mechanicModeFor, mechanicModeOn } from '@/lib/mechanic-mode';
import { partnerKindsOf } from '@/lib/partner-kinds';

export interface MechanicChipCopy {
  /** "{level} · {hunar} Hunar Points" (visible from 1024 px). */
  full: string;
  /** "{level} · {hunar} Hunar Points. Open My card" (the link's name at every width). */
  label: string;
  /** An approved mechanic who has not joined: "Join the network". */
  join: string;
  /** Phones: the short visible word ("Join"). */
  joinShort: string;
  levels: Record<string, string>;
}

interface ChipProps {
  locale: string;
  copy: MechanicChipCopy;
}

/**
 * The level chip beside the account avatar (founder 2026-12-08, PROPOSED; spec 23 § 4c): tells a signed-in mechanic at a
 * glance that this is their site. Phones (≥ 360 px) show the star and the Hunar Points; from 1024 px the level name too.
 * The slot is reserved before paint only in mechanic mode (CSS `.mx-only` around it in the header), so nobody else gets
 * a gap and the mechanic gets no shift. Data: the member's card, shared with the counter and the menu (one call).
 * The chip itself (`mechanic-chip-view.tsx`: card loading, level colours) is fetched for a mechanic only: every other
 * visitor's pages carry just this check (JS budget, spec 16, 2026-12-23).
 */
export function MechanicChip({ locale, copy }: ChipProps) {
  const on = mechanicModeFor(partnerKindsOf(useSession()), mechanicModeOn());
  const [View, setView] = useState<ComponentType<ChipProps> | null>(null);

  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    // A lost chunk leaves the reserved slot empty until the next page load; it is never an error for the page.
    void import('./mechanic-chip-view')
      .then((m) => {
        if (live) setView(() => m.MechanicChipView);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [on]);

  return on && View ? <View locale={locale} copy={copy} /> : null;
}
