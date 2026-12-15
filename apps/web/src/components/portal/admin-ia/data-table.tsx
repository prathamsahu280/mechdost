'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { MoreMenu, type MenuAction } from './more-menu';

/**
 * The admin table (page anatomy part 3). Column order is a rule: status badge, identity, key numbers (right-aligned),
 * age or time, actions last. From 760 px a real table; below that each row becomes a stacked card (identity first, one
 * "label: value" line per other column, actions at the bottom). `rowActions` become the row's kebab menu; `onOpen` makes
 * the identity cell a button that opens the row's side panel. There is no bulk bar here: only a section that has bulk
 * actions today adds selection to its own rows.
 */
export interface Column<T> {
  id: string;
  header: string;
  render: (row: T) => ReactNode;
  /** Numbers and money: right-aligned and tabular. */
  numeric?: boolean;
  /** A picture with no words of its own: kept in the table, left out of the stacked cards (no empty label). */
  decorative?: boolean;
  /** A code (order, request, ticket number): never broken at its hyphens, so the open button stays one line. */
  nowrap?: boolean;
}

export function DataTable<T>({
  caption,
  rows,
  getKey,
  columns,
  identity,
  rowActions,
  rowLabel,
  rowLabelIsUserText = false,
  onOpen,
}: {
  caption: string;
  rows: readonly T[];
  getKey: (row: T) => string;
  columns: readonly Column<T>[];
  /** Id of the column that names the row (shown first on a card, becomes the open button when `onOpen` is set). */
  identity: string;
  rowActions?: (row: T) => readonly MenuAction[];
  /** Plain text naming the row, so each kebab button has its own accessible name. */
  rowLabel?: (row: T) => string;
  /** The row label is a person's own text (a name): the kebab button's name is kept as written on /hi. */
  rowLabelIsUserText?: boolean;
  onOpen?: (row: T) => void;
}) {
  const s = useTranslations('adminShell');
  const cell = (c: Column<T>, row: T) =>
    c.id === identity && onOpen ? (
      <button
        type="button"
        aria-haspopup="dialog"
        data-consistency-exempt="the open button names the row in words that may wrap (a customer or entry name), so its height follows the text"
        onClick={() => {
          onOpen(row);
        }}
        className="press min-h-11 text-left font-bold text-ink underline-offset-2 hover:underline focus-visible:outline-3 focus-visible:outline-focus"
      >
        {c.nowrap ? <span className="whitespace-nowrap">{c.render(row)}</span> : c.render(row)}
      </button>
    ) : (
      c.render(row)
    );
  const ident = columns.find((c) => c.id === identity);
  return (
    <>
      <div
        data-admin-table
        role="region"
        aria-label={caption}
        tabIndex={0}
        className="hidden max-w-full min-w-0 overflow-x-auto rounded-card border border-line-card bg-surface focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-focus tab:block"
      >
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line-card text-left text-xs font-bold text-muted">
              {columns.map((c) => (
                <th key={c.id} scope="col" className={`px-4 py-2 ${c.numeric ? 'text-right' : ''}`}>
                  {c.header}
                </th>
              ))}
              {rowActions ? (
                <th scope="col" className="px-4 py-2 text-right">
                  <span className="sr-only">{s('rowActions')}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={getKey(row)}>
                {columns.map((c) =>
                  c.id === identity ? (
                    <th key={c.id} scope="row" className="px-4 py-3 text-left font-normal text-ink">
                      {cell(c, row)}
                    </th>
                  ) : (
                    <td
                      key={c.id}
                      className={`px-4 py-3 text-ink ${c.numeric ? 'text-right tabular-nums' : ''}`}
                    >
                      {cell(c, row)}
                    </td>
                  ),
                )}
                {rowActions ? (
                  <td className="px-4 py-2 text-right">
                    <MoreMenu
                      actions={rowActions(row)}
                      label={rowLabel ? `${s('rowActions')}: ${rowLabel(row)}` : s('rowActions')}
                      labelIsUserText={rowLabelIsUserText}
                    />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul role="list" data-admin-table aria-label={caption} className="space-y-2 tab:hidden">
        {rows.map((row) => (
          <li key={getKey(row)} className="rounded-card border border-line-card bg-surface p-3">
            <div
              data-consistency-exempt="the name wraps, so the row is as high as its text"
              className="flex items-start justify-between gap-2"
            >
              <div className="min-w-0 font-bold text-ink">{ident ? cell(ident, row) : null}</div>
              {rowActions ? (
                <MoreMenu
                  actions={rowActions(row)}
                  label={rowLabel ? `${s('rowActions')}: ${rowLabel(row)}` : s('rowActions')}
                  labelIsUserText={rowLabelIsUserText}
                />
              ) : null}
            </div>
            <dl className="mt-2 grid gap-1 text-sm">
              {columns
                .filter((c) => c.id !== identity && c.decorative !== true)
                .map((c) => (
                  <div key={c.id} className="flex justify-between gap-3">
                    <dt className="text-muted">{c.header}</dt>
                    <dd
                      className={`min-w-0 text-right break-words text-ink ${c.numeric ? 'tabular-nums' : ''}`}
                    >
                      {c.render(row)}
                    </dd>
                  </div>
                ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
