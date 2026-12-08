'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { useSession } from '@/demo/session-state';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { loadMechanicCard, type MechanicCard } from '@/lib/mechanic-counter';
import { activeVariant, mechanicModeFor } from '@/lib/mechanic-mode';
import { partnerKindsOf } from '@/lib/partner-space';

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

const VIEWED = 'md-mx-viewed';

/**
 * The level chip beside the account avatar (founder 2026-12-08, PROPOSED; spec 23 § 4c): tells a signed-in mechanic at a
 * glance that this is their site. Phones (≥ 360 px) show the star and the Hunar Points; from 1024 px the level name too.
 * The slot is reserved before paint only in mechanic mode (CSS `.mx-only` around it in the header), so nobody else gets
 * a gap and the mechanic gets no shift. Data: the member's card, shared with the counter and the menu (one call).
 * Also sends `mechanic_mode_viewed` once per tab (analytics, spec 12).
 */
export function MechanicChip({
  locale,
  copy,
  star,
}: {
  locale: string;
  copy: MechanicChipCopy;
  star: ReactNode;
}) {
  const session = useSession();
  const kinds = partnerKindsOf(session);
  const on = mechanicModeFor(kinds, activeVariant());
  const [card, setCard] = useState<MechanicCard | null | 'none'>(null);

  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    void loadMechanicCard(locale).then((c) => {
      if (!live) return;
      setCard(c ?? 'none');
      const variant = activeVariant();
      try {
        if (variant && sessionStorage.getItem(VIEWED) !== '1') {
          sessionStorage.setItem(VIEWED, '1');
          track('mechanic_mode_viewed', {
            variant,
            state: c ? 'member' : 'approved',
            path: window.location.pathname,
          });
        }
      } catch {
        // storage refused: no view event, nothing else changes
      }
    });
    return () => {
      live = false;
    };
  }, [on, locale]);

  if (!on || card === null) return null;
  if (card === 'none')
    return (
      <Link
        href={localePath('/ustaad', locale)}
        data-track="header_level_chip_join"
        className="press inline-flex h-10 max-w-full items-center gap-1.5 rounded-xl bg-accent-soft px-3 text-[13px] font-bold whitespace-nowrap text-accent-soft-text hover:bg-accent-soft/70"
      >
        <span aria-hidden="true" className="flex">
          {star}
        </span>
        <span aria-hidden="true" className="nav:hidden">
          {copy.joinShort}
        </span>
        <span className="truncate max-nav:sr-only">{copy.join}</span>
      </Link>
    );
  const level = copy.levels[card.level] ?? '';
  const hunar = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(card.hunar);
  return (
    <Link
      href={localePath('/ustaad/me', locale)}
      aria-label={copy.label.replace('{level}', level).replace('{hunar}', hunar)}
      data-track="header_level_chip"
      className="press inline-flex h-10 max-w-full items-center gap-1.5 rounded-xl bg-accent-soft px-3 text-[13px] font-bold whitespace-nowrap text-accent-soft-text tabular-nums hover:bg-accent-soft/70"
    >
      <span aria-hidden="true" className="flex">
        {star}
      </span>
      <span aria-hidden="true" className="nav:hidden">
        {hunar}
      </span>
      <span aria-hidden="true" className="hidden truncate nav:inline">
        {copy.full.replace('{level}', level).replace('{hunar}', hunar)}
      </span>
    </Link>
  );
}
