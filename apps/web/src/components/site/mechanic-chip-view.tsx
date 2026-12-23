'use client';

import Link from 'next/link';
import { Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LevelEmblem } from './level-emblem';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { loadMechanicCard, type MechanicCard } from '@/lib/mechanic-counter';
import type { MechanicChipCopy } from './mechanic-chip';

const VIEWED = 'md-mx-viewed';

/**
 * What the mechanic's level chip shows (`mechanic-chip.tsx` decides who gets it and loads this part): the level and the
 * Hunar Points from the member's card, or "Join the network" for an approved mechanic. Also sends `mechanic_mode_viewed`
 * once per tab (analytics, spec 12).
 */
export function MechanicChipView({ locale, copy }: { locale: string; copy: MechanicChipCopy }) {
  const [card, setCard] = useState<MechanicCard | null | 'none'>(null);

  useEffect(() => {
    let live = true;
    void loadMechanicCard(locale).then((c) => {
      if (!live) return;
      setCard(c ?? 'none');
      try {
        if (sessionStorage.getItem(VIEWED) !== '1') {
          sessionStorage.setItem(VIEWED, '1');
          track('mechanic_mode_viewed', {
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
  }, [locale]);

  if (card === null) return null;
  if (card === 'none')
    return (
      <Link
        prefetch={false}
        data-prefetch="intent"
        href={localePath('/ustaad', locale)}
        data-track="header_level_chip_join"
        className="press inline-flex h-10 max-w-full items-center gap-2 rounded-xl bg-navy-raised pl-1.5 pr-3 text-[13px] font-bold whitespace-nowrap text-white ring-1 ring-white/15 hover:brightness-125 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span
          aria-hidden="true"
          className="grid size-7 place-items-center rounded-full bg-accent-button text-white"
        >
          <Star className="size-3.5" strokeWidth={2.4} fill="currentColor" />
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
      prefetch={false}
      data-prefetch="intent"
      href={localePath('/ustaad/me', locale)}
      aria-label={copy.label.replace('{level}', level).replace('{hunar}', hunar)}
      data-track="header_level_chip"
      className="press inline-flex h-10 max-w-full items-center gap-2 rounded-xl bg-navy-raised pl-1.5 pr-3 text-[13px] font-bold whitespace-nowrap text-white ring-1 ring-white/15 hover:brightness-125 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent tabular-nums"
    >
      <LevelEmblem level={card.level} sizeClass="size-7" />
      <span aria-hidden="true" className="nav:hidden">
        {hunar}
      </span>
      <span aria-hidden="true" className="hidden truncate nav:inline">
        {copy.full.replace('{level}', level).replace('{hunar}', hunar)}
      </span>
    </Link>
  );
}
