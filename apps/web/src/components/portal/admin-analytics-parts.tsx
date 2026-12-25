'use client';

import type { ReactNode } from 'react';
import { rankedBars } from '@/lib/admin-analytics-glance';
import { adminCard } from './admin-ui';

/** Pieces of the Analytics pages: a titled block, a card with a table, a ranked bar list and a line of small facts. */

export function AnalyticsSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="font-heading text-lg font-extrabold text-ink">{title}</h3>
        {note ? <p className="mt-1 max-w-prose text-sm text-muted">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function TableCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className={`${adminCard} min-w-0`}>
      <h4 className="font-heading text-base font-extrabold text-ink">{title}</h4>
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
      {children}
    </div>
  );
}

/** The measure's colour, as on every admin chart (decision 2026-11-25): counts blue, visitors orange. */
const BAR = { info: 'bg-info', accent: 'bg-accent-button', muted: 'bg-input-border' } as const;

/**
 * A short ranking as bars (reasons, sources, roles): the name and the number in words, the bar only repeats the number for the
 * eye, so nothing hangs on colour. The longest first.
 */
export function RankedBars({
  title,
  note,
  rows,
  empty,
  tone = 'info',
  format,
}: {
  title: string;
  note?: string;
  rows: readonly { key: string; label: ReactNode; count: number; sub?: string }[];
  empty: string;
  tone?: keyof typeof BAR;
  format: (n: number) => string;
}) {
  return (
    <TableCard title={title} {...(note ? { note } : {})}>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{empty}</p>
      ) : (
        <ol className="mt-3 space-y-3">
          {rankedBars(rows).map((r) => (
            <li key={r.key}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 [overflow-wrap:anywhere] text-ink">{r.label}</span>
                <span className="shrink-0 font-bold text-ink tabular-nums">
                  {format(r.count)}
                  {r.sub ? <span className="ml-2 font-normal text-muted">{r.sub}</span> : null}
                </span>
              </div>
              <div aria-hidden="true" className="mt-1 h-2 rounded-pill bg-pill">
                <div className={`h-2 rounded-pill ${BAR[tone]}`} style={{ width: `${String(r.width)}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </TableCard>
  );
}

/** Numbers that belong to a section but are not its headline: one quiet card, name over number. */
export function Facts({ items }: { items: readonly { label: string; value: string; sub?: string }[] }) {
  return (
    <dl className={`${adminCard} grid min-w-0 grid-cols-2 gap-x-6 gap-y-4 tab:grid-cols-4`}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-sm [overflow-wrap:anywhere] text-muted">{i.label}</dt>
          <dd className="mt-0.5 font-heading text-lg font-extrabold [overflow-wrap:anywhere] text-ink tabular-nums">
            {i.value}
          </dd>
          {i.sub ? <dd className="text-xs text-muted">{i.sub}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
