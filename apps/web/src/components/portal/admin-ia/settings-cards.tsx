'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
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
  return (
    <>
      {[...groups.entries()].flatMap(([g, rows]) => {
        const parts = Math.ceil(rows.length / CARD_SIZE);
        const advanced = ADVANCED_PREFIXES.includes(g);
        return Array.from({ length: parts }, (_, p) => {
          const chunk = rows.slice(p * CARD_SIZE, (p + 1) * CARD_SIZE);
          const heading = title(g, p + 1, parts);
          const list = <ul className="divide-y divide-line">{chunk.map((r) => renderRow(r))}</ul>;
          if (!advanced)
            return (
              <section key={`${g}-${String(p)}`} aria-label={heading} className={`${adminCard} !py-2`}>
                <h4 className="pt-2 text-sm font-extrabold text-ink">{heading}</h4>
                {list}
              </section>
            );
          const touched = chunk.some((r) => r.value !== r.saved || r.error);
          return (
            <details
              key={`${g}-${String(p)}`}
              open={touched || undefined}
              className={`${adminCard} !py-2 [&_summary]:min-h-11`}
            >
              <summary className="flex cursor-pointer items-center justify-between gap-2 py-2 text-sm font-extrabold text-ink">
                <span>{heading}</span>
                <span className="text-xs font-bold text-muted">{s('advanced')}</span>
              </summary>
              {list}
            </details>
          );
        });
      })}
    </>
  );
}
