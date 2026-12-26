'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import { useHashId } from '@/lib/admin-hash-target';
import { adminCard } from '../admin-ui';

/** Settings whose key starts with one of these are tuning knobs: their cards start collapsed ("Advanced"). */
const ADVANCED_PREFIXES: readonly string[] = ['api', 'assistant', 'garage_ai', 'staff'];
/** At most this many fields in one card. */
const CARD_SIZE = 6;

/** The key's group: `api-setting-orders.cod` or `setting-orders.cod` -> `orders`; anything else -> `other`. */
export function settingGroup(itemId: string): string {
  const key = itemId.replace(/^(api-)?setting-/, '');
  const dot = key.indexOf('.');
  return dot > 0 ? key.slice(0, dot) : 'other';
}

export interface CardItem {
  id: string;
  value: string;
  saved: string;
  error?: string | undefined;
}

/**
 * Settings as small titled cards (founder 2026-12-13): the rows of a category grouped by the key's prefix (one real
 * topic per card, such as "Checkout"), split at 6 fields; tuning groups are collapsed under "Advanced" and open by
 * themselves when a field in them changed or has an error, so nothing is hidden from a save or a validation message.
 */
export function SettingsCards<T extends CardItem>({
  items,
  renderRow,
}: {
  items: readonly T[];
  renderRow: (item: T) => ReactNode;
}) {
  const s = useTranslations('adminShell');
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const g = settingGroup(item.id);
    groups.set(g, [...(groups.get(g) ?? []), item]);
  }
  const title = (g: string, part: number, parts: number) => {
    const key = `card_${g}`;
    const base = s.has(key as 'card_orders') ? s(key as 'card_orders') : s('card_other');
    return parts > 1 ? `${base} (${String(part)}/${String(parts)})` : base;
  };
  const cards: { id: string; heading: string; rows: T[]; advanced: boolean }[] = [];
  const singles = new Map<boolean, T[]>();
  for (const [g, rows] of groups) {
    const advanced = ADVANCED_PREFIXES.includes(g);
    // A group of one gets no card of its own (founder 2026-12-26: "this page has too much in one").
    if (rows.length === 1) {
      singles.set(advanced, [...(singles.get(advanced) ?? []), ...rows]);
      continue;
    }
    const parts = Math.ceil(rows.length / CARD_SIZE);
    for (let p = 0; p < parts; p += 1)
      cards.push({
        id: `settings-card-${g}-${String(p)}`,
        heading: title(g, p + 1, parts),
        rows: rows.slice(p * CARD_SIZE, (p + 1) * CARD_SIZE),
        advanced,
      });
  }
  const plain = singles.get(false);
  if (plain)
    cards.unshift({ id: 'settings-card-single', heading: s('card_other'), rows: plain, advanced: false });
  const tuning = singles.get(true);
  if (tuning)
    cards.push({
      id: 'settings-card-single-advanced',
      heading: s('card_other'),
      rows: tuning,
      advanced: true,
    });
  return (
    <>
      {cards.map((card, at) => {
        const list = <ul className="divide-y divide-line">{card.rows.map((r) => renderRow(r))}</ul>;
        return card.advanced ? (
          <AdvancedCard
            key={card.id}
            id={card.id}
            heading={card.heading}
            touched={card.rows.some((r) => r.value !== r.saved || r.error)}
            holds={card.rows.map((r) => r.id)}
            label={s('advanced')}
          >
            {list}
          </AdvancedCard>
        ) : (
          <section
            key={card.id}
            aria-labelledby={card.id}
            className={`${adminCard} ${at === 0 ? '!pt-0 !pb-1' : '!py-1'}`}
          >
            {/* The first card starts with its first setting: the screen is already named above it. */}
            <h4 id={card.id} className={at === 0 ? 'sr-only' : 'pt-3 text-sm font-extrabold text-ink'}>
              {card.heading}
            </h4>
            {list}
          </section>
        );
      })}
    </>
  );
}

/**
 * A collapsed group of tuning knobs. It opens by itself when a field in it changed or has an error and then stays open
 * (state, not a controlled attribute), so a save or a validation message never closes it under the keyboard.
 */
function AdvancedCard({
  id,
  heading,
  touched,
  holds,
  label,
  children,
}: {
  id: string;
  heading: string;
  touched: boolean;
  /** The settings inside: a link to one of them opens the group. */
  holds: readonly string[];
  label: string;
  children: ReactNode;
}) {
  // Read while drawing for the first time: the frame looks for the linked row as soon as it is in the page.
  const [expanded, setExpanded] = useState(() => touched || holds.includes(window.location.hash.slice(1)));
  const wanted = useHashId();
  const linked = wanted !== null && holds.includes(wanted.id);
  useEffect(() => {
    if (touched || linked) setExpanded(true);
  }, [touched, linked]);
  return (
    <details
      open={expanded}
      onToggle={(e) => {
        setExpanded(e.currentTarget.open);
      }}
      className={`${adminCard} !py-2`}
    >
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 py-2 text-sm font-extrabold text-ink">
        <h4 id={id}>{heading}</h4>
        <span className="text-xs font-bold text-muted">{label}</span>
      </summary>
      {children}
    </details>
  );
}
